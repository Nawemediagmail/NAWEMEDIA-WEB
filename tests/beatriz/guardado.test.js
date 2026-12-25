// Tests del guardado de BEATRIZ LAB (sin red ni dependencias): node --test tests/beatriz/
// Cubren las observaciones de Codex en los PR #71 y #74 con respuestas del servidor retenidas (red lenta).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createApp, flush, sleep } = require("./harness.js");

const A1 = "¿Qué es la Terapia Regenerativa y cómo nació?";
const A2 = "¿Qué aprendiste durante todos estos años y qué ideas desarrollaste vos?";
const holdSaves = r => r.op === "save";

async function openFirst(opts) {
  const app = await createApp(opts);
  await app.click("begin");
  assert.equal(app.current(), A1);
  return app;
}

test("cambio de pregunta con red lenta: el texto queda bloqueado hasta guardar y no se pierde", async () => {
  const app = await openFirst();
  app.server.hold = holdSaves;
  app.type("Mi primera respuesta");
  const nav = app.els["save-next"].onclick();
  await flush();
  assert.equal(app.server.pending().length, 1, "se envió un guardado");
  assert.equal(app.els.answer.readOnly, true, "el texto queda bloqueado mientras guarda");
  assert.equal(app.els["save-next"].disabled, true);
  assert.equal(app.type(" y algo más"), false, "no se puede escribir algo que quedaría afuera del guardado");
  await app.server.release();
  await nav; await flush();
  assert.equal(app.server.db.A1, "Mi primera respuesta");
  assert.equal(app.current(), A2);
  assert.equal(app.els.answer.readOnly, false, "la nueva pregunta queda editable");
  assert.equal(app.hasUnsavedWarning(), false);
});

test("doble toque en «Guardar y seguir» durante un guardado lento no salta dos preguntas", async () => {
  const app = await openFirst();
  app.server.hold = holdSaves;
  app.type("Texto");
  const nav = app.els["save-next"].onclick();
  await flush();
  app.els["save-next"].onclick(); await flush();
  assert.equal(app.server.pending().length, 1);
  await app.server.release(); await nav; await flush();
  assert.equal(app.current(), A2);
});

test("si el guardado falla, Beatriz sigue en la misma pregunta con su texto y puede reintentar", async () => {
  const app = await openFirst();
  app.server.hold = holdSaves;
  app.type("Respuesta importante");
  const nav = app.els["save-next"].onclick();
  await flush();
  await app.server.release(0, { fail: true });
  await nav; await flush();
  assert.equal(app.current(), A1);
  assert.equal(app.els.answer.value, "Respuesta importante");
  assert.equal(app.els.answer.readOnly, false);
  assert.equal(app.hasUnsavedWarning(), true, "avisa si intenta cerrar con texto sin guardar");
  app.server.hold = false;
  await app.click("save-next"); await flush();
  assert.equal(app.server.db.A1, "Respuesta importante");
  assert.equal(app.current(), A2);
});

test("dictado: el texto final que llega al detener se guarda en la pregunta dictada antes de avanzar", async () => {
  const app = await openFirst();
  await app.click("mic");
  const rec = app.recognizers[0];
  rec.final("primera frase");
  const nav = app.els["save-next"].onclick();
  await flush();
  assert.equal(rec.stopped, true);
  rec.final("frase final tardía");
  rec.end();
  await nav; await flush();
  assert.equal(app.server.db.A1, "primera frase frase final tardía");
  assert.equal(app.current(), A2);
  assert.equal(app.els.answer.value, "", "la pregunta nueva no recibe texto ajeno");
});

test("dictado: un resultado que llega después de cambiar de pregunta va a la pregunta original", async () => {
  const app = await openFirst();
  await app.click("mic");
  const rec = app.recognizers[0];
  const nav = app.els["save-next"].onclick();
  await sleep(2700); // el reconocedor no avisa el final; se avanza tras la espera máxima
  await nav; await flush();
  assert.equal(app.current(), A2);
  rec.final("texto que llegó tarde");
  await flush();
  assert.equal(app.els.answer.value, "");
  assert.equal(app.server.db.A1, "texto que llegó tarde");
  assert.ok(!app.server.requests.some(r => r.op === "save" && r.clave === "A2"), "nada se guarda en A2");
  assert.equal(app.hasUnsavedWarning(), false);
});

async function recordAudio(app) {
  await app.click("mic"); await flush();
  assert.equal(app.recorders.length, 1, "se inició la grabación");
  await app.click("mic"); await flush(); // detener → subir audio
}

test("audio: lo escrito mientras se guarda el marcador no se reemplaza (red lenta)", async () => {
  const app = await openFirst({ dictation: false });
  app.server.hold = holdSaves;
  await recordAudio(app);
  assert.deepEqual(app.server.uploads, ["A1"]);
  assert.equal(app.server.pending().length, 1, "marcador en espera");
  app.type("Mi explicación escrita");
  app.server.hold = false;
  await app.server.release(); // llega el marcador
  assert.equal(app.els.answer.value, "Mi explicación escrita");
  await sleep(1500); await flush(); // autoguardado
  assert.equal(app.server.db.A1, "Mi explicación escrita");
  assert.equal(app.hasUnsavedWarning(), false);
});

test("audio: si el autoguardado del texto sale antes de que responda el marcador, gana el texto", async () => {
  const app = await openFirst({ dictation: false });
  app.server.hold = holdSaves;
  await recordAudio(app);
  app.type("Escribí rápido");
  await sleep(1500); await flush(); // el autoguardado queda en cola detrás del marcador
  assert.equal(app.server.pending().length, 1, "las escrituras salen de a una, en orden");
  await app.server.release(); // marcador
  await app.server.release(); // texto
  assert.equal(app.server.db.A1, "Escribí rápido");
  assert.equal(app.els.answer.value, "Escribí rápido");
});

test("audio sin texto: se registra el marcador para contar la pregunta como respondida", async () => {
  const app = await openFirst({ dictation: false });
  await recordAudio(app); await flush();
  assert.equal(app.server.db.A1, "Respuesta grabada en audio adjunto (sin transcribir).");
  assert.equal(app.els.answer.value, "Respuesta grabada en audio adjunto (sin transcribir).");
});

test("audio: una subida fallida se conserva y se reintenta en la pregunta original", async () => {
  const app = await openFirst({ dictation: false });
  app.server.hold = r => r.kind === "upload";
  await recordAudio(app);
  await app.server.release(0, { fail: true });
  assert.equal(app.els["retry-voice"].hidden, false);
  assert.equal(app.hasUnsavedWarning(), true);
  await app.click("save-next");
  assert.equal(app.current(), A1);
  app.server.hold = false;
  await app.click("retry-voice"); await flush();
  assert.deepEqual(app.server.uploads, ["A1"]);
  assert.equal(app.server.db.A1, "Respuesta grabada en audio adjunto (sin transcribir).");
  await app.click("save-next");
  assert.equal(app.current(), A2);
});

test("al ocultar la aplicación se inicia el guardado inmediato con keepalive", async () => {
  const app = await openFirst();
  app.server.hold = holdSaves;
  app.type("Texto reciente");
  app.hide(); await flush();
  assert.equal(app.server.pending().length, 1);
  assert.equal(app.server.pending()[0].keepalive, true);
  await app.server.release();
  assert.equal(app.server.db.A1, "Texto reciente");
});

test("un borrador sobrevive a la recarga sin red y se envía al recuperar conexión", async () => {
  const local = {}, session = {};
  const first = await openFirst({ local, session });
  first.server.offline = true;
  first.type("Mi borrador sin conexión");
  const again = await createApp({ local, session, offline: true });
  await again.click("begin");
  await again.click("back");
  assert.equal(again.els.answer.value, "Mi borrador sin conexión");
  assert.ok(Object.keys(local).some(k => k.includes("workspace-prueba:A1")));
  again.online(); await flush(30);
  assert.equal(again.server.db.A1, "Mi borrador sin conexión");
  assert.ok(!Object.keys(local).some(k => k.includes("workspace-prueba:A1")));
});

test("una confirmación anterior no borra un borrador editado durante el envío", async () => {
  const local = {};
  const app = await openFirst({local});
  app.server.hold = holdSaves;
  app.type("Primero"); app.hide(); await flush();
  app.type(" y después");
  await app.server.release();
  const key = Object.keys(local).find(k => k.endsWith(":A1"));
  assert.equal(JSON.parse(local[key]).texto, "Primero y después");
  app.server.hold = false; app.pagehide(); await flush();
  assert.equal(app.server.db.A1, "Primero y después");
});

test("el enlace vencido se comunica y mantiene el borrador local", async () => {
  const local = {};
  const app = await openFirst({local});
  app.server.forbidden = true;
  app.type("Texto protegido localmente");
  await app.click("save-next");
  assert.match(app.els["save-status"].textContent, /venció o fue revocado/);
  assert.ok(Object.keys(local).some(k => k.endsWith(":A1")));
  assert.equal(app.current(), A1);
});

test("un borrador anterior no pisa una respuesta más reciente del servidor", async () => {
  const local = {"beatriz_draft_v1:workspace-prueba:A1":JSON.stringify({texto:"Versión local",at:1})};
  const app = await createApp({local, initialDb:{A1:"Versión servidor"}, serverUpdatedAt:"2025-01-01T00:00:00Z"});
  await app.click("begin"); await app.click("back");
  assert.equal(app.els.answer.value,"Versión servidor");
  assert.equal(app.els.answer.readOnly,true);
  assert.equal(JSON.parse(local["beatriz_draft_v1:workspace-prueba:A1"]).texto,"Versión local");
  assert.equal(app.server.db.A1,"Versión servidor");
});

test("si se confirma salir con audio pendiente, se puede avanzar", async () => {
  const app = await openFirst({dictation:false});
  app.server.hold = r => r.kind === "upload";
  await recordAudio(app);
  await app.server.release(0, {fail:true});
  app.confirm(true);
  await app.click("save-next");
  assert.equal(app.current(), A2);
});

test("adjuntos: si cambia de pregunta durante la subida, todos los archivos quedan en la pregunta original", async () => {
  const app = await openFirst();
  app.server.hold = r => r.kind === "upload";
  await app.selectFiles(["foto1.png", "foto2.png"]);
  assert.equal(app.server.pending().length, 1);
  await app.click("save-next"); await flush();
  assert.equal(app.current(), A2);
  await app.server.release(); await flush();
  await app.server.release(); await flush();
  assert.deepEqual(app.server.uploads, ["A1", "A1"]);
});
