// E2E del hotfix: admin con token + escape de HTML, y regresión del checkout público (API simulada con page.route).
// Uso: python3 -m http.server 8123 --directory sitio &  NODE_PATH=<playwright> node tests/e2e/admin.js
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8123';
const results = [];
const check = (n, ok, d) => { results.push(!!ok); console.log((ok ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  → ' + d : '')); };

(async () => {
  const browser = await chromium.launch();

  // ---- Admin
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const dialogs = []; const errors = []; const sent = []; let externalCalls = 0;
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', async (d) => { dialogs.push(d.type()); if (d.type() === 'prompt') await d.accept('TOKEN-DE-PRUEBA'); else await d.dismiss(); });
    await page.route(/^(?!http:\/\/localhost)/, (r) => { if (!/fonts\.(googleapis|gstatic)\.com/.test(r.request().url())) externalCalls++; r.abort(); }); // tipografías de colors_and_type.css: preexistentes e inocuas
    await page.route('**/api/invoice-log', (r) => {
      sent.push(r.request().headers()['x-admin-token']);
      if (sent.length === 1 && process.env.FIRST_401) return r.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"No autorizado"}' });
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ invoices: [{ createdAt: '2026-12-01T10:00:00Z', clientName: '<img src=x onerror="window.__xss=1">', clientEmail: '"><script>window.__xss=2</script>', note: '<b onmouseover="window.__xss=4">nota</b>', total: 120, currency: 'USD', env: 'live', recipientViewUrl: 'javascript:window.__xss=3' }, { createdAt: '2026-12-02T10:00:00Z', clientName: 'Cliente OK', clientEmail: 'ok@example.com', note: 'n', total: 50, currency: 'USD', env: 'sandbox', recipientViewUrl: 'https://www.paypal.com/invoice/p/#ABC' }] }) });
    });
    await page.route('**/api/create-invoice', (r) => { sent.push('create:' + r.request().headers()['x-admin-token']); const ok = r.request().headers()['x-admin-token'] === 'TOKEN-DE-PRUEBA'; r.fulfill({ status: ok ? 200 : 401, contentType: 'application/json', body: JSON.stringify(ok ? { ok: true, env: 'sandbox', invoiceId: '<b>INV2-X</b>', recipientViewUrl: 'javascript:window.__xss=5' } : { error: 'No autorizado' }) }); });

    await page.goto(`${BASE}/admin-facturas/historial.html`, { waitUntil: 'load' });
    await page.click('#loadBtn'); await page.waitForSelector('table');
    check('historial: pide token y lo envía en X-Admin-Token', dialogs.includes('prompt') && sent[0] === 'TOKEN-DE-PRUEBA');
    check('historial: HTML malicioso no se ejecuta (XSS)', (await page.evaluate(() => window.__xss)) === undefined);
    check('historial: el HTML se muestra como texto', (await page.textContent('table')).includes('<img src=x'));
    check('historial: solo se enlazan URLs https (javascript: descartada)', (await page.locator('a.view-link').count()) === 1 && (await page.getAttribute('a.view-link', 'href')).startsWith('https://'));
    check('historial: token solo en sessionStorage (no localStorage)', await page.evaluate(() => localStorage.getItem('nw_admin_token') === null && sessionStorage.getItem('nw_admin_token') === 'TOKEN-DE-PRUEBA'));
    await page.goto(`${BASE}/admin-facturas/index.html`, { waitUntil: 'load' });
    await page.fill('#clientEmail', 'a@b.com'); await page.fill('.it-name', 'x'); await page.fill('.it-price', '10');
    await page.click('#submitBtn'); await page.waitForSelector('#msg.ok');
    check('generar factura: envía token y muestra el resultado sin ejecutar HTML', sent.includes('create:TOKEN-DE-PRUEBA') && (await page.evaluate(() => window.__xss)) === undefined && (await page.locator('#msg a').count()) === 0);
    // token incorrecto → 401 → se borra el token guardado
    await page.evaluate(() => sessionStorage.setItem('nw_admin_token', 'MAL'));
    await page.click('#submitBtn'); await page.waitForSelector('#msg.error');
    check('token incorrecto: 401 visible y el token guardado se descarta', /No autorizado/.test(await page.textContent('#msg')) && (await page.evaluate(() => sessionStorage.getItem('nw_admin_token'))) === null);
    check('admin: sin errores JS ni llamadas a dominios externos', errors.length === 0 && externalCalls === 0, errors.join('|') + ' ext=' + externalCalls);
    await ctx.close();
  }

  // ---- Service worker: nueva versión de caché
  {
    const t = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'sitio', 'admin-facturas', 'sw.js'), 'utf8');
    check('sw.js: CACHE_NAME actualizado a v2 (invalida el shell cacheado)', /nawemedia-facturas-v2/.test(t));
  }

  // ---- Regresión del checkout público (sin cambios de contrato)
  for (const [name, vp, mobile] of [['desktop', { width: 1440, height: 900 }, false], ['mobile', { width: 390, height: 844 }, true]]) {
    for (const url of ['/electronic-press-kit/', '/press-kit-web/']) {
      const ctx = await browser.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile });
      const page = await ctx.newPage();
      const errors = []; const bodies = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route(/googletagmanager\.com|google-analytics\.com/, (r) => r.abort());
      await page.route('**/api/press-kit-payment', (r) => { bodies.push(JSON.parse(r.request().postData() || '{}')); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, invoiceId: 'INV2-T', env: 'sandbox', total: 120, recipientViewUrl: 'https://www.sandbox.paypal.com/x' }) }); });
      await page.route('**/api/create-invoice', (r) => { errors.push('el checkout público NO debe llamar a create-invoice'); r.abort(); });
      await page.route('**/api/invoice-log', (r) => { errors.push('el checkout público NO debe llamar a invoice-log'); r.abort(); });
      await page.goto(BASE + url, { waitUntil: 'load' });
      await page.fill('#dj-name', 'DJ Prueba'); await page.fill('#dj-email', 'prueba@example.com'); await page.fill('#dj-phone', '+54 9 11 5555 1234');
      await page.evaluate(() => document.getElementById('addon-promo3').click());
      await page.click('#btn-submit'); await page.waitForSelector('#success-modal.active');
      const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`[${name}] ${url}: checkout público funciona (modal, payload con nombre/email/addons) sin tocar endpoints admin`, bodies.length === 1 && bodies[0].djName === 'DJ Prueba' && bodies[0].clientEmail === 'prueba@example.com' && bodies[0].addons.includes('promo3') && errors.length === 0 && ov <= 0, errors.join('|'));
      await ctx.close();
    }
  }
  await browser.close();
  const f = results.filter((x) => !x).length;
  console.log(`\n${results.length - f}/${results.length} OK`);
  process.exit(f ? 1 : 0);
})();
