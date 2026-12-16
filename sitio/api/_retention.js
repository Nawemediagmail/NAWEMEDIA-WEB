// Registro de facturas en Cloudflare KV con política de retención (prefijo "_" = no es endpoint).
// Compartido por create-invoice, generate-payment, lombardi-payment y press-kit-payment.
//
// Política aprobada (aplica solo a registros NUEVOS; los históricos no se tocan):
//  - Registro con datos personales (`inv:<ts>:<id>`: nombre, email, nota): expira a los 12 meses.
//  - Registro operativo sin datos personales (`invstat:<ts>:<id>`: id de factura, entorno,
//    origen, moneda, total, fecha): expira a los 24 meses.
//  - Minimización: NO se guarda `recipientViewUrl` (el enlace sigue devolviéndose en la
//    respuesta al navegador, que es lo que usan el checkout y el modal de pago).
//  - La documentación contable no vive en KV: se conserva por separado según plazos legales.
// Variables: CF_ACCOUNT_ID, CF_KV_NAMESPACE_ID, CF_KV_API_TOKEN (las mismas del log histórico).

const DAY = 24 * 60 * 60;
const PERSONAL_TTL_SECONDS = 365 * DAY; // 12 meses
const OPERATIONAL_TTL_SECONDS = 730 * DAY; // 24 meses

// Campos del registro operativo: lista blanca explícita (nunca datos personales).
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

async function putWithTtl(base, headers, rec) {
  await fetch(
    `${base}/values/${encodeURIComponent(rec.key)}?expiration_ttl=${rec.ttl}`,
    {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(rec.value),
    }
  );
}

// Best-effort: nunca bloquea ni hace fallar la emisión de la factura real.
async function logInvoice(entry) {
  const { CF_ACCOUNT_ID, CF_KV_NAMESPACE_ID, CF_KV_API_TOKEN } = process.env;
  if (!CF_ACCOUNT_ID || !CF_KV_NAMESPACE_ID || !CF_KV_API_TOKEN) return;
  const base = `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/storage/kv/namespaces/${CF_KV_NAMESPACE_ID}`;
  const headers = { Authorization: `Bearer ${CF_KV_API_TOKEN}` };
  for (const rec of buildRecords(entry)) {
    try { await putWithTtl(base, headers, rec); } catch (_) { /* no crítico */ }
  }
}

module.exports = { logInvoice, buildRecords, PERSONAL_TTL_SECONDS, OPERATIONAL_TTL_SECONDS, OPERATIONAL_FIELDS };
