// Anti-regresión de autenticación administrativa: cualquier endpoint nuevo en sitio/api debe
// declararse explícitamente como público o como administrativo. Si no, esta prueba falla.
// Ejecutar: node --test tests/api/admin-guard.test.js   (análisis estático, sin red)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', '..', 'sitio', 'api');
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const endpoints = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && !f.startsWith('_'));

// Administrativos: exigen X-Admin-Token (ADMIN_API_TOKEN) antes de cualquier efecto.
const ADMIN = ['create-invoice.js', 'invoice-log.js'];
// Públicos por diseño (checkout de clientes) o con su propio mecanismo de autenticación.
const PUBLIC = ['generate-payment.js', 'lombardi-payment.js', 'press-kit-payment.js'];
const OWN_AUTH = { 'protect-electric-side.js': /Basic|Authorization/i, 'paypal-webhook.js': /verify-webhook-signature/ };

test('todo endpoint de sitio/api está clasificado (un endpoint nuevo exige decisión explícita)', () => {
  const known = [...ADMIN, ...PUBLIC, ...Object.keys(OWN_AUTH)];
  const unknown = endpoints.filter((f) => !known.includes(f));
  assert.deepEqual(unknown, [], `endpoints sin clasificar: ${unknown.join(', ')}. Clasificalos en tests/api/admin-guard.test.js (¿administrativo o público?).`);
});

for (const f of ADMIN) {
  test(`${f}: exige requireAdmin antes de cualquier acceso a variables, red o almacenamiento`, () => {
    const src = read(f);
    assert.ok(/require\('\.\/_admin'\)/.test(src), 'debe importar _admin');
    const guard = src.indexOf('requireAdmin(req, res)');
    assert.ok(guard > -1, 'debe invocar requireAdmin(req, res)');
    const handler = src.slice(src.indexOf('module.exports'));
    const hGuard = handler.indexOf('requireAdmin(req, res)');
    assert.ok(hGuard > -1, 'la guardia debe estar dentro del handler');
    for (const peligro of ['fetch(', 'process.env', 'req.body']) {
      const i = handler.indexOf(peligro);
      assert.ok(i === -1 || i > hGuard, `${peligro} no puede ejecutarse antes de requireAdmin`);
    }
    assert.ok(/if \(!requireAdmin\(req, res\)\) return;/.test(handler), 'si no autoriza, debe cortar (return)');
  });
}

for (const f of PUBLIC.filter((x) => endpoints.includes(x))) {
  test(`${f}: público, pero no puede leer el historial de facturas ni listar claves de KV`, () => {
    const src = read(f);
    assert.ok(!/keys\?prefix|listKeys|\/keys\b/.test(src), 'un endpoint público no debe listar el registro interno');
    assert.ok(!/ADMIN_API_TOKEN/.test(src), 'un endpoint público no maneja el token administrativo');
  });
}

for (const [f, rx] of Object.entries(OWN_AUTH)) {
  if (!endpoints.includes(f)) continue;
  test(`${f}: mantiene su mecanismo propio de autenticación`, () => {
    assert.ok(rx.test(read(f)), `debe conservar ${rx}`);
  });
}

test('_admin.js: falla cerrado y compara con tiempo constante', () => {
  const src = read('_admin.js');
  assert.ok(src.includes('timingSafeEqual'));
  assert.ok(/503/.test(src) && /401/.test(src));
  assert.ok(src.indexOf('!expected') < src.indexOf('safeEqual(got, expected)'));
});

test('ninguna página estática embebe el token administrativo', () => {
  const root = path.join(dir, '..', 'admin-facturas');
  for (const f of fs.readdirSync(root).filter((x) => x.endsWith('.html'))) {
    const s = fs.readFileSync(path.join(root, f), 'utf8');
    assert.ok(!/ADMIN_API_TOKEN\s*[=:]\s*['"][^'"]{8,}/.test(s), `${f} no debe contener un token`);
  }
});
