// Entorno mínimo para ejecutar el script de sitio/beatriz/index.html en Node, sin dependencias.
// Simula el DOM necesario, el servicio temporal (fetch) con respuestas que el test puede retener
// (red lenta), el dictado (SpeechRecognition) y la grabación (MediaRecorder).
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");
const { TextEncoder } = require("node:util");

const HTML_PATH = path.join(__dirname, "..", "..", "sitio", "beatriz", "index.html");
const TOKEN = "A".repeat(43);

class FakeElement {
  constructor(id = "") {
    this.id = id; this.value = ""; this.textContent = ""; this.hidden = false; this.disabled = false;
    this.readOnly = false; this.className = ""; this.style = {}; this.attrs = {}; this.children = [];
    this.listeners = {}; this.onclick = null; this._sub = null;
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  dispatchEvent(ev) { const e = ev.target ? ev : Object.assign(ev, { target: this }); for (const fn of this.listeners[ev.type] || []) fn(e); return true; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  removeAttribute(k) { delete this.attrs[k]; if (k === "src") this.src = undefined; }
  replaceChildren(...c) { this.children = c; }
  append(...c) { this.children.push(...c); }
  querySelector() { return (this._sub ||= new FakeElement()); }
}

function deferred() { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; }
const tick = () => new Promise(r => setImmediate(r));
async function flush(n = 10) { for (let i = 0; i < n; i++) await tick(); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function createApp({ dictation = true, local = {}, session = {}, initialDb = {}, offline = false, serverUpdatedAt = "2020-01-01T00:00:00Z" } = {}) {
  const html = fs.readFileSync(HTML_PATH, "utf8");
  const script = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  const els = {};
  for (const id of ids) els[id] = new FakeElement(id);
  const views = ["setup", "home", "question"].map(id => { els[id].hidden = true; return els[id]; });

  // Servidor simulado: guarda en orden de llegada al servidor.
  const server = {
    db: { ...initialDb }, uploads: [], requests: [], hold: false, queue: [], offline, forbidden: false,
    // Entrega la solicitud retenida i (o la primera): se aplica en el servidor y se responde.
    async release(i = 0, { fail = false } = {}) {
      const item = this.queue.splice(i, 1)[0];
      if (!item) throw new Error("No hay solicitudes retenidas");
      item.deliver(fail); await flush(); return item.req;
    },
    pending() { return this.queue.map(q => q.req); },
  };
  function handle(req, fail) {
    if (server.forbidden) return { status: 403, body: { ok: false, error: "Acceso denegado" } };
    if (fail) return { status: 503, body: { ok: false, error: "No se pudo guardar. Volvé a intentarlo." } };
    if (req.kind === "upload") { server.uploads.push(req.clave); return { status: 200, body: { ok: true, name: "x.webm" } }; }
    if (req.op === "load") return { status: 200, body: { ok: true, respuestas: Object.entries(server.db).map(([clave,texto]) => ({clave,texto,updated_at:serverUpdatedAt})), workspace_id:"workspace-prueba", expira: "2026-12-26T18:57:00Z" } };
    if (req.op === "save") { server.db[req.clave] = req.texto; return { status: 200, body: { ok: true } }; }
    if (req.op === "list") return { status: 200, body: { ok: true, archivos: [] } };
    return { status: 200, body: { ok: true } };
  }
  async function fetch(url, opts = {}) {
    if (server.offline) throw new Error("offline");
    let req;
    if (String(url).includes("accion=archivo")) req = { kind: "upload", clave: opts.headers["x-beatriz-clave"] };
    else { const b = JSON.parse(opts.body); req = { kind: "op", op: b.op, clave: b.clave, texto: b.texto, keepalive: opts.keepalive }; }
    server.requests.push(req);
    const d = deferred();
    const deliver = fail => { const r = handle(req, fail); d.resolve({ ok: r.status < 300, status: r.status, json: async () => r.body }); };
    const holdThis = typeof server.hold === "function" ? server.hold(req) : server.hold;
    if (holdThis) {
      server.queue.push({ req, deliver });
      opts.signal?.addEventListener?.("abort", () => d.reject(Object.assign(new Error("abort"), { name: "AbortError" })));
    } else deliver(false);
    return d.promise;
  }

  const recognizers = [];
  class FakeRecognition {
    constructor() { this.stopped = false; recognizers.push(this); }
    start() {} stop() { this.stopped = true; }
    // Envía un resultado final como lo hace Chrome.
    final(text) { this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: true })] }); }
    end() { this.onend?.(); }
  }
  const recorders = [];
  class FakeRecorder {
    constructor() { this.state = "inactive"; this.mimeType = "audio/webm"; recorders.push(this); }
    static isTypeSupported(t) { return t === "audio/webm"; }
    start() { this.state = "recording"; }
    stop() { this.state = "inactive"; this.ondataavailable?.({ data: new Blob(["audio"], { type: "audio/webm" }) }); this.onstop?.(); }
  }
  class FakeURL extends URL {}
  FakeURL.createObjectURL = () => "blob:fake"; FakeURL.revokeObjectURL = () => {};
  const beforeunload = [], windowListeners = {}, documentListeners = {};

  const ctx = {
    console, setTimeout, clearTimeout, AbortController, Blob, URLSearchParams, URL: FakeURL, fetch, crypto:webcrypto, TextEncoder,
    Event: class { constructor(type) { this.type = type; } },
    BEATRIZ_CONFIG: { url: "https://ejemplo.supabase.co" },
    location: { href: "https://www.nawemedia.com/beatriz/#acceso=" + TOKEN, pathname: "/beatriz/", search: "" },
    history: { replaceState() {} },
    sessionStorage: { getItem: k => session[k] ?? null, setItem: (k, v) => { session[k] = v; }, removeItem: k => { delete session[k]; } },
    localStorage: { getItem: k => local[k] ?? null, setItem: (k, v) => { local[k] = v; }, removeItem: k => { delete local[k]; } },
    scrollTo() {}, open() { return null; }, prompt() {}, confirm() { return false; },
    addEventListener(type, fn) { if (type === "beforeunload") beforeunload.push(fn); (windowListeners[type] ||= []).push(fn); },
    navigator: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) }, clipboard: { writeText: async () => {} } },
    MediaRecorder: FakeRecorder,
    document: {
      visibilityState: "visible",
      addEventListener(type, fn) { (documentListeners[type] ||= []).push(fn); },
      getElementById: id => els[id] || (els[id] = new FakeElement(id)),
      querySelectorAll: sel => (sel === ".view" ? views : []),
      createElement: () => new FakeElement(),
    },
  };
  if (dictation) ctx.SpeechRecognition = FakeRecognition;
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(script, ctx, { filename: "beatriz-index.js" });
  // La huella criptográfica es asíncrona; esperar la pantalla inicial en lugar de
  // asumir que una cantidad fija de vueltas del event loop alcanza en CI.
  const deadline = Date.now() + 2000;
  while (els.home.hidden && els.setup.hidden && Date.now() < deadline) await sleep(2);
  if (els.home.hidden && els.setup.hidden) throw new Error("La app no terminó de iniciar");
  await flush();

  const app = {
    els, server, recognizers, recorders,
    click: async id => { const p = els[id].onclick(); await flush(); return p; },
    // Simula teclear: si el campo está bloqueado, el navegador no acepta texto.
    type(text) { const a = els.answer; if (a.readOnly) return false; a.value += text; a.dispatchEvent(new ctx.Event("input")); return true; },
    async selectFiles(names) {
      const files = names.map(n => new Blob(["data"], { type: "image/png" })).map((b, i) => Object.assign(b, { name: names[i] }));
      const target = { files, value: "x" };
      for (const fn of els.attachment.listeners.change || []) fn({ type: "change", target });
      await flush();
    },
    current: () => els["question-text"].textContent,
    hide() { ctx.document.visibilityState = "hidden"; for (const fn of documentListeners.visibilitychange || []) fn(); },
    pagehide() { for (const fn of windowListeners.pagehide || []) fn(); },
    online() { server.offline = false; for (const fn of windowListeners.online || []) fn(); },
    confirm(value) { ctx.confirm = () => value; },
    hasUnsavedWarning() { const e = { prevented: false, preventDefault() { this.prevented = true; } }; for (const fn of beforeunload) fn(e); return e.prevented; },
  };
  return app;
}

module.exports = { createApp, flush, sleep };
