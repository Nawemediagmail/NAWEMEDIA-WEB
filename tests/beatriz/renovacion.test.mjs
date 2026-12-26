// Tests de la renovación automática del enlace (node --test, sin dependencias; Node 22 quita los tipos de TS).
import test from "node:test";
import assert from "node:assert/strict";
import { calcularRenovacion, leerTope, VENTANA_MS, UMBRAL_MS } from "../../sitio/beatriz/backend/renovacion.ts";

const H = 60 * 60 * 1000;
const ahora = Date.parse("2026-12-26T15:00:00Z");
const tope = Date.parse("2027-01-09T18:57:00Z");

test("sin tope configurado no se renueva (comportamiento actual)", () => {
  assert.equal(leerTope(undefined, ahora), null);
  assert.equal(calcularRenovacion({ ahora, expiraActual: ahora + 2 * H, revocado: false, tope: null }), null);
});

test("en uso y por vencer: se extiende 48 h desde ahora", () => {
  assert.equal(calcularRenovacion({ ahora, expiraActual: ahora + 3 * H, revocado: false, tope }), ahora + VENTANA_MS);
});

test("con más de 24 h por delante no escribe en cada guardado", () => {
  assert.equal(calcularRenovacion({ ahora, expiraActual: ahora + UMBRAL_MS + 1, revocado: false, tope }), null);
});

test("un enlace vencido no se reactiva", () => {
  assert.equal(calcularRenovacion({ ahora, expiraActual: ahora - 1, revocado: false, tope }), null);
  assert.equal(calcularRenovacion({ ahora, expiraActual: ahora, revocado: false, tope }), null);
});

test("un enlace revocado no se renueva", () => {
  assert.equal(calcularRenovacion({ ahora, expiraActual: ahora + H, revocado: true, tope }), null);
});

test("nunca pasa el tope absoluto ni acorta el vencimiento", () => {
  const cerca = ahora + 10 * H;
  assert.equal(calcularRenovacion({ ahora, expiraActual: ahora + H, revocado: false, tope: cerca }), cerca);
  assert.equal(calcularRenovacion({ ahora, expiraActual: cerca, revocado: false, tope: cerca }), null);
  assert.equal(calcularRenovacion({ ahora, expiraActual: ahora + 12 * H, revocado: false, tope: ahora + 5 * H }), null);
});

test("el tope se valida: formato con zona, futuro y a no más de 30 días", () => {
  assert.equal(leerTope("2027-01-09T18:57:00Z", ahora), tope);
  assert.equal(leerTope("2027-01-09T15:57:00-03:00", ahora), tope);
  assert.equal(leerTope("2027-01-09", ahora), null, "sin hora ni zona");
  assert.equal(leerTope("2026-12-01T00:00:00Z", ahora), null, "pasado");
  assert.equal(leerTope("2027-03-01T00:00:00Z", ahora), null, "más de 30 días");
  assert.equal(leerTope("mañana", ahora), null);
});
