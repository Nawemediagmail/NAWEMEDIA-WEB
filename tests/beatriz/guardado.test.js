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

test("borrar el texto mientras su autoguardado sigue pendiente: no se avanza hasta que el servidor quede vacío", async () => {
  const app = await openFirst();
  app.server.hold = holdSaves;
  app.type("texto que después borra");
  await sleep(1500); await flush(); // sale el autoguardado y queda retenido (red lenta)
  assert.equal(app.server.pending().length, 1);
  app.els.answer.value = ""; app.els.answer.dispatchEvent({ type: "input" });
  const nav = app.els["save-next"].onclick();
  await flush();
  assert.equal(app.current(), A1, "no avanza mientras hay una escritura en curso");
  assert.equal(app.hasUnsavedWarning(), true, "avisa si se cierra con una escritura en curso");
  app.server.hold = false;
  await app.server.release(); // llega el texto viejo
  await nav; await flush();
  assert.equal(app.server.db.A1, "", "el servidor termina con la respuesta vacía, como la dejó Beatriz");
  assert.equal(app.current(), A2);
  assert.equal(app.hasUnsavedWarning(), false);
});

test("volver al texto ya guardado mientras otra versión se está enviando: gana lo que se ve en pantalla", async () => {
  const app = await openFirst();
  app.type("versión uno");
  await sleep(1500); await flush();
  assert.equal(app.server.db.A1, "versión uno");
  app.server.hold = holdSaves;
  app.type(" y dos");
  await sleep(1500); await flush(); // "versión uno y dos" en vuelo
  app.els.answer.value = "versión uno"; app.els.answer.dispatchEvent({ type: "input" });
  const nav = app.els["save-next"].onclick();
  await flush();
  assert.equal(app.current(), A1, "no avanza mientras la otra versión sigue en vuelo");
  assert.equal(app.hasUnsavedWarning(), true);
  app.server.hold = false;
  await app.server.release();
  await nav; await flush();
  assert.equal(app.server.db.A1, "versión uno");
  assert.equal(app.current(), A2);
});
