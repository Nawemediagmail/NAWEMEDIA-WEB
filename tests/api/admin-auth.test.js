// Hotfix de seguridad: los endpoints administrativos de facturación deben fallar cerrado.
// Ejecutar: node --test tests/api/admin-auth.test.js   (sin dependencias; `fetch` simulado: nunca toca PayPal ni Cloudflare)
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const api = (f) => path.join(__dirname, '..', '..', 'sitio', 'api', f);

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
function fresh(f) { delete require.cache[require.resolve(api(f))]; delete require.cache[require.resolve(api('_admin.js'))]; return require(api(f)); }

process.env.PAYPAL_CLIENT_ID = 'id'; process.env.PAYPAL_CLIENT_SECRET = 'sec'; process.env.PAYPAL_ENV = 'sandbox';
process.env.CF_ACCOUNT_ID = 'a'; process.env.CF_KV_NAMESPACE_ID = 'n'; process.env.CF_KV_API_TOKEN = 't';

const validInvoice = { clientName: 'X', clientEmail: 'a@b.com', currency: 'USD', items: [{ name: 'x', quantity: 1, unitPrice: 10 }] };
let ip = 0;
const req = (body, headers = {}, method = 'POST') => ({ method, body, headers: { 'x-forwarded-for': `10.1.0.${++ip}`, ...headers } });

const ENDPOINTS = ['create-invoice.js', 'invoice-log.js'];

for (const f of ENDPOINTS) {
  test(`${f}: sin ADMIN_API_TOKEN configurado → 503 y cero llamadas externas`, async () => {
    delete process.env.ADMIN_API_TOKEN;
    stubFetch(() => ({ status: 200, json: {} }));
    const h = fresh(f);
    for (const headers of [{}, { 'x-admin-token': 'cualquiera' }]) {
      const r = mkRes(); await h(req(validInvoice, headers), r);
      assert.equal(r.code, 503);
    }
    assert.equal(calls.length, 0);
  });

  test(`${f}: token ausente, vacío, incorrecto o de otra longitud → 401 y cero llamadas externas`, async () => {
    process.env.ADMIN_API_TOKEN = 'token-correcto-de-prueba';
    stubFetch(() => ({ status: 200, json: {} }));
    const h = fresh(f);
    for (const headers of [{}, { 'x-admin-token': '' }, { 'x-admin-token': 'incorrecto' }, { 'x-admin-token': 'token-correcto-de-prueba-extra' }, { 'x-admin-token': 'token-correcto-de-prueb' }, { authorization: 'Bearer token-correcto-de-prueba' }]) {
      const r = mkRes(); await h(req(validInvoice, headers), r);
      assert.equal(r.code, 401, JSON.stringify(headers));
      assert.deepEqual(r.body, { error: 'No autorizado' });
    }
    assert.equal(calls.length, 0, 'una solicitud rechazada no debe generar llamadas a PayPal ni Cloudflare');
    delete process.env.ADMIN_API_TOKEN;
  });

  test(`${f}: método no POST sigue devolviendo 405 sin llamadas externas`, async () => {
    process.env.ADMIN_API_TOKEN = 'token-correcto-de-prueba';
    stubFetch(() => ({ status: 200, json: {} }));
    const h = fresh(f);
    const r = mkRes(); await h(req(null, {}, 'GET'), r);
    assert.equal(r.code, 405); assert.equal(calls.length, 0);
    delete process.env.ADMIN_API_TOKEN;
  });
}

test('invoice-log: con token correcto lista el historial (admin conserva su funcionalidad)', async () => {
  process.env.ADMIN_API_TOKEN = 'token-correcto-de-prueba';
  const store = { 'inv:2': { invoiceId: 'INV2-B', createdAt: '2026-12-02', clientName: 'B' }, 'inv:1': { invoiceId: 'INV2-A', createdAt: '2026-12-01', clientName: 'A' } };
  stubFetch((url) => {
    if (url.includes('/keys')) return { status: 200, json: { result: Object.keys(store).map((name) => ({ name })) } };
    const k = decodeURIComponent(url.split('/values/')[1]);
    return { status: 200, json: store[k] };
  });
  const h = fresh('invoice-log.js');
  const r = mkRes(); await h(req({}, { 'x-admin-token': 'token-correcto-de-prueba' }), r);
  assert.equal(r.code, 200);
  assert.equal(r.body.invoices.length, 2);
  assert.ok(calls.every((c) => c.url.includes('api.cloudflare.com')), 'solo debe consultar el log interno');
  delete process.env.ADMIN_API_TOKEN;
});

test('create-invoice: con token correcto crea y envía la factura (PayPal simulado) y no filtra errores crudos', async () => {
  process.env.ADMIN_API_TOKEN = 'token-correcto-de-prueba';
  stubFetch((url, opts) => {
    if (url.includes('/oauth2/token')) return { status: 200, json: { access_token: 'tok' } };
    if (url.endsWith('/v2/invoicing/invoices') && opts.method === 'POST') return { status: 201, json: { href: 'https://x/v2/invoicing/invoices/INV2-TEST-0001' } };
    if (url.endsWith('/send')) return { status: 202, json: {} };
    if (url.includes('/v2/invoicing/invoices/INV2-TEST-0001')) return { status: 200, json: { detail: { metadata: { recipient_view_url: 'https://paypal.test/i' } } } };
    return { status: 200, json: {} };
  });
  const h = fresh('create-invoice.js');
  const r = mkRes(); await h(req(validInvoice, { 'x-admin-token': 'token-correcto-de-prueba' }), r);
  assert.equal(r.code, 200, JSON.stringify(r.body));
  assert.ok(calls.some((c) => c.url.includes('sandbox.paypal.com')), 'usa el entorno sandbox simulado');

  stubFetch((url) => (url.includes('/oauth2/token') ? { status: 200, json: { access_token: 'tok' } } : { status: 422, json: { name: 'DETALLE_INTERNO_PAYPAL' } }));
  const r2 = mkRes(); await h(req(validInvoice, { 'x-admin-token': 'token-correcto-de-prueba' }), r2);
  assert.equal(r2.code, 502);
  assert.ok(!JSON.stringify(r2.body).includes('DETALLE_INTERNO_PAYPAL'));
  delete process.env.ADMIN_API_TOKEN;
});
