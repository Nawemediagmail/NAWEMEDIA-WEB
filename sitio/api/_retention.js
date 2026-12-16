// Registro de facturas en Cloudflare KV con política de retención (prefijo "_" = no es endpoint).
// Compartido por create-invoice, generate-payment, lombardi-payment y press-kit-payment.
//
// Política aprobada (aplica solo a registros NUEVOS; los históricos no se tocan):
//  - Registro con datos personales (`inv:<ts>:<id>`: nombre, email, nota): expira a los 12 meses.
//  - Registro operativo (`invstat:<ts>:<id>`: id de factura, entorno, origen, moneda, total, fecha):
//    expira a los 24 meses. NO es anónimo: `invoiceId` identifica la factura en PayPal y, por lo
//    tanto, permite vincularlo con una persona. Se trata como dato POTENCIALMENTE SEUDONIMIZADO:
//    sin nombre/email/nota, con vencimiento, accesible solo con el token de KV y nunca expuesto
//    por la API administrativa (invoice-log solo lista el prefijo `inv:`).
//  - Minimización: NO se guarda `recipientViewUrl` (el enlace sigue devolviéndose en la
//    respuesta al navegador, que es lo que usan el checkout y el modal de pago).
//  - La documentación contable no vive en KV: se conserva por separado según plazos legales.
//
// Fallos del registro (secundario a la factura real): nunca lanzan ni alteran la respuesta del
// checkout; no se reintenta la emisión de la factura (solo se reintenta, una vez, la escritura
// idempotente al mismo key ante 429/5xx/red). Los errores se registran sin datos personales,
// sin credenciales y sin URLs: solo tipo de registro, código HTTP, códigos numéricos de Cloudflare.
// Variables: CF_ACCOUNT_ID, CF_KV_NAMESPACE_ID, CF_KV_API_TOKEN (las mismas del log histórico).

const DAY = 24 * 60 * 60;
const PERSONAL_TTL_SECONDS = 365 * DAY; // 12 meses
const OPERATIONAL_TTL_SECONDS = 730 * DAY; // 24 meses
const MAX_ATTEMPTS = 2; // 1 intento + 1 reintento
const RETRY_DELAY_MS = 250;
const MAX_RETRY_AFTER_MS = 1000;

// Campos del registro operativo: lista blanca explícita (nunca nombre, email, nota ni enlaces).
const OPERATIONAL_FIELDS = ['invoiceId', 'env', 'source', 'currency', 'total', 'createdAt'];

function buildRecords(entry, now = Date.now()) {
  // Minimización: el enlace de facturación nunca se persiste.
  const { recipientViewUrl, ...personal } = entry; // eslint-disable-line no-unused-vars
  const operational = {};
  for (const f of OPERATIONAL_FIELDS) if (entry[f] !== undefined) operational[f] = entry[f];
  const suffix = `${now}:${entry.invoiceId}`;
  return [
    { key: `inv:${suffix}`, value: personal, ttl: PERSONAL_TTL_SECONDS },
    { key: `invstat:${suffix}`, value: operational, ttl: OPERATIONAL_TTL_SECONDS },
  ];
}

const retryable = (status) => status === 429 || status >= 500;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Solo códigos numéricos de error de Cloudflare (nunca mensajes ni cuerpo completo).
async function cloudflareCodes(resp) {
  try {
    const j = await resp.json();
    return (Array.isArray(j && j.errors) ? j.errors : []).map((e) => e && e.code).filter((c) => Number.isInteger(c)).slice(0, 5);
  } catch (_) { return []; }
}

function retryDelay(resp) {
  const ra = Number(resp && resp.headers && typeof resp.headers.get === 'function' ? resp.headers.get('retry-after') : NaN);
  return Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, MAX_RETRY_AFTER_MS) : RETRY_DELAY_MS;
}

function reportFailure(rec, info) {
  // Sin key (contiene invoiceId), sin URL (contiene ids de cuenta) y sin cuerpo de respuesta.
  console.error('[retention] escritura en KV fallida', JSON.stringify({ record: rec.key.split(':')[0], ...info }));
}

async function writeRecord(base, headers, rec) {
  let status = null; let reason; let cfCodes = [];
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let delay = RETRY_DELAY_MS;
    try {
      const resp = await fetch(`${base}/values/${encodeURIComponent(rec.key)}?expiration_ttl=${rec.ttl}`, {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(rec.value),
      });
      if (resp && resp.ok) return true;
      status = resp ? resp.status : null;
      reason = undefined;
      cfCodes = resp ? await cloudflareCodes(resp) : [];
      if (!retryable(status)) { reportFailure(rec, { status, cfCodes, attempts: attempt }); return false; }
      delay = retryDelay(resp);
    } catch (e) {
      status = null; reason = (e && e.name) || 'Error'; // solo el tipo de error, nunca el mensaje
    }
    if (attempt < MAX_ATTEMPTS) await sleep(delay);
  }
  reportFailure(rec, { status, reason, cfCodes, attempts: MAX_ATTEMPTS });
  return false;
}

// Best-effort: nunca lanza ni bloquea la emisión de la factura real. Devuelve qué registros se guardaron.
async function logInvoice(entry) {
  const { CF_ACCOUNT_ID, CF_KV_NAMESPACE_ID, CF_KV_API_TOKEN } = process.env;
  if (!CF_ACCOUNT_ID || !CF_KV_NAMESPACE_ID || !CF_KV_API_TOKEN) return { personal: false, operational: false };
  try {
    const base = `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/storage/kv/namespaces/${CF_KV_NAMESPACE_ID}`;
    const headers = { Authorization: `Bearer ${CF_KV_API_TOKEN}` };
    const [personal, operational] = await Promise.all(buildRecords(entry).map((rec) => writeRecord(base, headers, rec)));
    return { personal, operational };
  } catch (_) {
    console.error('[retention] error inesperado al preparar el registro');
    return { personal: false, operational: false };
  }
}

module.exports = {
  logInvoice, buildRecords,
  PERSONAL_TTL_SECONDS, OPERATIONAL_TTL_SECONDS, OPERATIONAL_FIELDS, MAX_ATTEMPTS, RETRY_DELAY_MS,
};
