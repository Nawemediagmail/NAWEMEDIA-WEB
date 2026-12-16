// Política de retención de datos operativos (12 meses personales / 24 meses operativos)
// y minimización del enlace de facturación. Sin dependencias; `fetch` simulado: nunca toca PayPal ni Cloudflare.
// Ejecutar: node --test tests/api/retention.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const api = (f) => path.join(__dirname, '..', '..', 'sitio', 'api', f);

const R = require(api('_retention.js'));
const DAY = 86400;

function mkRes() {
  const r = { code: 200, body: null, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } };
  return r;
}
let calls = [];
function stubFetch(handler) {
  calls = [];
  global.fetch = async (url, opts = {}) => {
    calls.push({ url: String(url), opts });
    const out = await handler(String(url), opts);
    return { ok: out.status < 400, status: out.status, json: async () => out.json, text: async () => JSON.stringify(out.json || {}) };
  };
}
function fresh(f) { for (const m of [f, '_admin.js', '_retention.js']) delete require.cache[require.resolve(api(m))]; return require(api(f)); }

process.env.PAYPAL_CLIENT_ID = 'id'; process.env.PAYPAL_CLIENT_SECRET = 'sec'; process.env.PAYPAL_ENV = 'sandbox';
process.env.CF_ACCOUNT_ID = 'a'; process.env.CF_KV_NAMESPACE_ID = 'n'; process.env.CF_KV_API_TOKEN = 't';

const ENTRY = {
  invoiceId: 'INV2-TEST-0001', env: 'sandbox', source: 'press-kit-web',
  clientName: 'Nombre Ficticio', djName: 'DJ Ficticio', clientEmail: 'persona@example.com',
  currency: 'USD', total: 100, note: 'nota con datos', addons: ['x'], items: ['y'],
  recipientViewUrl: 'https://paypal.test/invoice/p/#TEST', createdAt: '2026-12-16T00:00:00.000Z',
};

test('constantes de retención: 12 meses (365 d) personales y 24 meses (730 d) operativos', () => {
  assert.equal(R.PERSONAL_TTL_SECONDS, 365 * DAY);
  assert.equal(R.OPERATIONAL_TTL_SECONDS, 730 * DAY);
});

test('buildRecords: registro personal con TTL 12 meses y sin recipientViewUrl', () => {
  const [personal] = R.buildRecords(ENTRY, 1000);
  assert.equal(personal.key, 'inv:1000:INV2-TEST-0001');
  assert.equal(personal.ttl, 365 * DAY);
  assert.ok(!('recipientViewUrl' in personal.value));
  assert.ok(!JSON.stringify(personal.value).includes('paypal.test'));
  assert.equal(personal.value.clientEmail, 'persona@example.com'); // el registro personal sigue sirviendo al historial
});

test('buildRecords: registro operativo con TTL 24 meses y SIN datos personales ni enlace', () => {
  const [, op] = R.buildRecords(ENTRY, 1000);
  assert.equal(op.key, 'invstat:1000:INV2-TEST-0001');
  assert.equal(op.ttl, 730 * DAY);
  assert.deepEqual(Object.keys(op.value).sort(), ['createdAt', 'currency', 'env', 'invoiceId', 'source', 'total']);
  const s = JSON.stringify(op.value);
  for (const prohibido of ['persona@example.com', 'Nombre Ficticio', 'DJ Ficticio', 'nota con datos', 'paypal.test']) {
    assert.ok(!s.includes(prohibido), `el registro operativo no debe contener: ${prohibido}`);
  }
});

test('el historial administrativo (prefijo "inv:") no mezcla los registros operativos "invstat:"', () => {
  const [personal, op] = R.buildRecords(ENTRY, 1000);
  assert.ok(personal.key.startsWith('inv:'));
  assert.ok(!op.key.startsWith('inv:'));
  assert.deepEqual(OPERATIONAL_LIST_PREFIX_CHECK(), true);
});
function OPERATIONAL_LIST_PREFIX_CHECK() {
  const src = fs.readFileSync(api('invoice-log.js'), 'utf8');
  return src.includes('prefix=inv%3A');
}

test('logInvoice: escribe ambos registros con expiration_ttl y sin datos de enlace', async () => {
  stubFetch(() => ({ status: 200, json: {} }));
  await R.logInvoice(ENTRY);
  assert.equal(calls.length, 2);
  const [p, o] = calls;
  assert.ok(p.url.includes('/values/inv%3A') && p.url.endsWith(`?expiration_ttl=${365 * DAY}`));
  assert.ok(o.url.includes('/values/invstat%3A') && o.url.endsWith(`?expiration_ttl=${730 * DAY}`));
  for (const c of calls) {
    assert.equal(c.opts.method, 'PUT');
    assert.ok(!c.opts.body.includes('recipientViewUrl') && !c.opts.body.includes('paypal.test'));
  }
});

test('logInvoice: si Cloudflare falla o no está configurado, no lanza (la factura real no se ve afectada)', async () => {
  global.fetch = async () => { throw new Error('red caída'); };
  await R.logInvoice(ENTRY);
  const saved = process.env.CF_KV_API_TOKEN; delete process.env.CF_KV_API_TOKEN;
  stubFetch(() => ({ status: 200, json: {} }));
  await R.logInvoice(ENTRY);
  assert.equal(calls.length, 0);
  process.env.CF_KV_API_TOKEN = saved;
});

test('create-invoice (extremo a extremo simulado): el enlace sigue en la respuesta pero no se persiste', async () => {
  process.env.ADMIN_API_TOKEN = 'token-correcto-de-prueba';
  stubFetch((url, opts) => {
    if (url.includes('/oauth2/token')) return { status: 200, json: { access_token: 'tok' } };
    if (url.endsWith('/v2/invoicing/invoices') && opts.method === 'POST') return { status: 201, json: { href: 'https://x/v2/invoicing/invoices/INV2-TEST-0001' } };
    if (url.endsWith('/send')) return { status: 202, json: {} };
    if (url.includes('/v2/invoicing/invoices/INV2-TEST-0001')) return { status: 200, json: { detail: { metadata: { recipient_view_url: 'https://paypal.test/i' } } } };
    return { status: 200, json: {} };
  });
  const h = fresh('create-invoice.js');
  const body = { clientName: 'X', clientEmail: 'a@example.com', currency: 'USD', items: [{ name: 'x', quantity: 1, unitPrice: 10 }] };
  const r = mkRes();
  await h({ method: 'POST', body, headers: { 'x-forwarded-for': '10.9.0.1', 'x-admin-token': 'token-correcto-de-prueba' } }, r);
  assert.equal(r.code, 200, JSON.stringify(r.body));
  assert.equal(r.body.recipientViewUrl, 'https://paypal.test/i', 'el navegador (checkout/admin) sigue recibiendo el enlace');
  const kv = calls.filter((c) => c.url.includes('api.cloudflare.com'));
  assert.equal(kv.length, 2);
  assert.ok(kv.every((c) => /expiration_ttl=\d+$/.test(c.url)));
  assert.ok(kv.every((c) => !c.opts.body.includes('paypal.test')), 'el enlace de facturación no se guarda');
  delete process.env.ADMIN_API_TOKEN;
});

test('los 4 endpoints que registran facturas usan el helper común y no escriben a KV por su cuenta', () => {
  for (const f of ['create-invoice.js', 'generate-payment.js', 'lombardi-payment.js', 'press-kit-payment.js']) {
    const src = fs.readFileSync(api(f), 'utf8');
    assert.ok(src.includes("require('./_retention')"), `${f} debe usar _retention`);
    assert.ok(!/async function logInvoice/.test(src), `${f} no debe definir su propio logInvoice`);
    assert.ok(!src.includes('kv/namespaces'), `${f} no debe escribir a KV sin TTL`);
  }
});
