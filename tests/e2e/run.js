// QA E2E del Electronic Press Kit (Playwright). Sin facturas reales: /api/* está simulado con page.route.
// Uso: (desde la raíz del repo)  python3 -m http.server 8123 --directory sitio &  NODE_PATH=<playwright> node tests/e2e/run.js
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8123';
const OUT = process.env.OUT || path.join(__dirname, '..', '..', 'docs', 'm3-electronic-press-kit', 'capturas');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail: detail === undefined ? '' : String(detail) }); console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (detail ? '  → ' + detail : '')); }

const PROFILES = {
  desktop: { viewport: { width: 1440, height: 900 }, isMobile: false },
  mobile: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};

async function newPage(browser, prof, opts = {}) {
  const ctx = await browser.newContext({ ...PROFILES[prof] });
  const page = await ctx.newPage();
  const errors = [];
  const apiCalls = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const TRACKERS = /googletagmanager\.com|google-analytics\.com|facebook\.net|facebook\.com/;
  const failedReqs = [];
  page.on('requestfailed', (r) => { if (!TRACKERS.test(r.url())) failedReqs.push(r.url()); });
  page.on('response', (r) => { if (r.status() >= 400 && !TRACKERS.test(r.url())) failedReqs.push(r.status() + ' ' + r.url()); });
  // net::ERR_FAILED = tráfico a terceros de medición bloqueado a propósito en el test.
  page.on('console', (m) => { if (m.type() === 'error' && !/net::ERR_FAILED/.test(m.text()) && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  // Sin tráfico real a terceros ni a APIs: todo simulado.
  await page.route(/googletagmanager\.com|google-analytics\.com|facebook\.net|facebook\.com/, (r) => r.abort());
  await page.route('**/api/press-kit-payment', async (route) => {
    const req = route.request();
    let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (_) {}
    apiCalls.push(body);
    const mode = opts.apiMode || 'ok';
    if (mode === 'ok') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, invoiceId: 'INV2-TEST-0001', env: 'sandbox', status: 'payment_pending', total: 120, recipientViewUrl: 'https://www.sandbox.paypal.com/invoice/p/#TEST' }) });
    if (mode === 'error') return route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'No pudimos generar la factura. Revisá los datos o escribinos por WhatsApp.' }) });
    if (mode === 'rate') return route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: 'Demasiados intentos. Esperá unos minutos y volvé a intentar.' }) });
    if (mode === 'abort') return route.abort();
  });
  return { ctx, page, errors, apiCalls, failedReqs };
}

async function dl(page) { return page.evaluate(() => (window.dataLayer || []).map((a) => Array.prototype.slice.call(a))); }
const events = (layer) => layer.filter((a) => a[0] === 'event').map((a) => ({ name: a[1], p: a[2] || {} }));

(async () => {
  const browser = await chromium.launch();

  for (const prof of ['desktop', 'mobile']) {
    // ---------- 1. Landing: carga, layout, imágenes, enlaces
    {
      const { ctx, page, errors, failedReqs } = await newPage(browser, prof);
      await page.goto(`${BASE}/electronic-press-kit/?utm_source=meta&utm_medium=paid&utm_campaign=prelaunch&utm_content=reel30&evil=<x>`, { waitUntil: 'load' });
      await page.waitForTimeout(600);
      const h1 = await page.textContent('h1');
      check(`[${prof}] H1 = "Electronic Press Kit"`, /Electronic\s*Press Kit/i.test(h1), h1.replace(/\s+/g, ' '));
      check(`[${prof}] subtítulo y claim presentes`, (await page.textContent('body')).includes('Tu dossier artístico digital profesional.') && (await page.textContent('body')).includes('Tu música. Tu identidad. Tu booking. Todo en un solo link.'));
      const cta = await page.evaluate(() => { const r = document.querySelector('.cta-main').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: innerHeight }; });
      check(`[${prof}] CTA principal visible sin scroll`, cta.top >= 0 && cta.bottom <= cta.h, JSON.stringify(cta));
      await page.screenshot({ path: path.join(OUT, `landing-${prof}-primer-pantallazo.png`) });
      await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 300) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 150)); } await new Promise((r) => setTimeout(r, 1200)); window.scrollTo(0, 0); });
      await page.waitForTimeout(500);
      const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`[${prof}] sin desborde horizontal`, ov <= 0, ov);
      const imgs = await page.evaluate(() => Array.from(document.images).map((i) => ({ s: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0 })));
      check(`[${prof}] imágenes cargan (${imgs.length})`, imgs.every((i) => i.ok), imgs.filter((i) => !i.ok).map((i) => i.s).join(', '));
      const sizes = await page.evaluate(() => Array.from(document.querySelectorAll('.demo-item img')).map((i) => i.getBoundingClientRect().width));
      check(`[${prof}] sin overflow en tarjetas internas`, await page.evaluate(() => Array.from(document.querySelectorAll('.card, .case-card, .epk-card, .faq-item, .benefit')).every((e) => e.scrollWidth <= e.clientWidth + 1)));
      check(`[${prof}] sin errores JS/consola`, errors.length === 0, errors.join(' | '));
      check(`[${prof}] sin recursos propios/externos rotos (4xx/5xx o fallidos)`, failedReqs.length === 0, failedReqs.join(' | '));
      const links = await page.evaluate(() => Array.from(document.querySelectorAll('a[href]')).map((a) => a.getAttribute('href')));
      const anchors = links.filter((h) => h.startsWith('#') && h.length > 1);
      check(`[${prof}] anclas internas resuelven`, await page.evaluate((as) => as.every((h) => document.querySelector(h)), anchors), anchors.join(','));
      check(`[${prof}] WhatsApp apunta a wa.me/5491176138306`, links.some((h) => h.startsWith('https://wa.me/5491176138306')));
      const video = await page.evaluate(() => { const v = document.querySelector('video[data-showreel]'); return v ? { poster: v.getAttribute('poster'), src: v.querySelector('source').getAttribute('src'), controls: v.controls, playsinline: v.hasAttribute('playsinline'), preload: v.preload } : null; });
      check(`[${prof}] showreel: controls/playsinline/preload=none/poster`, video && video.controls && video.playsinline && video.preload === 'none' && video.poster, JSON.stringify(video));
      await page.screenshot({ path: path.join(OUT, `landing-${prof}-completa.png`), fullPage: true });
      await ctx.close();
    }

    // ---------- 2. Consentimiento + medición
    {
      const { ctx, page } = await newPage(browser, prof);
      await page.goto(`${BASE}/electronic-press-kit/?utm_source=meta&utm_medium=paid&utm_campaign=prelaunch&utm_content=reel30&evil=<x>`, { waitUntil: 'load' });
      await page.waitForTimeout(500);
      let layer = await dl(page);
      const def = layer.find((a) => a[0] === 'consent' && a[1] === 'default');
      check(`[${prof}] Consent Mode: todo denegado por defecto`, def && ['ad_storage', 'ad_user_data', 'ad_personalization', 'analytics_storage'].every((k) => def[2][k] === 'denied'));
      check(`[${prof}] Meta Pixel no se carga sin consentimiento`, await page.evaluate(() => typeof window.fbq === 'undefined'));
      check(`[${prof}] aparece el aviso de cookies`, await page.isVisible('#nw-consent'));
      await page.screenshot({ path: path.join(OUT, `landing-${prof}-aviso-cookies.png`) });
      const utm = await page.evaluate(() => window.NWA.getUtm());
      check(`[${prof}] UTM capturados y sanitizados`, utm.utm_source === 'meta' && utm.utm_content === 'reel30' && !('evil' in utm), JSON.stringify(utm));
      // Rechazar
      await page.click('#nw-consent button[data-a="0"]');
      layer = await dl(page);
      const upd = layer.filter((a) => a[0] === 'consent' && a[1] === 'update').pop();
      check(`[${prof}] Rechazar mantiene todo denegado y oculta el aviso`, upd && upd[2].ad_storage === 'denied' && !(await page.isVisible('#nw-consent')));
      // Reabrir y aceptar
      await page.click('[data-open-consent]');
      await page.click('#nw-consent button[data-a="1"]');
      layer = await dl(page);
      const upd2 = layer.filter((a) => a[0] === 'consent' && a[1] === 'update').pop();
      check(`[${prof}] Aceptar concede consentimiento`, upd2 && upd2[2].ad_storage === 'granted' && upd2[2].analytics_storage === 'granted');
      check(`[${prof}] Sin ID de Meta Pixel configurado, Pixel sigue inactivo (aun con consentimiento)`, await page.evaluate(() => typeof window.fbq === 'undefined'));

      // Eventos
      await page.evaluate(() => document.querySelector('video[data-showreel]').dispatchEvent(new Event('play')));
      await page.evaluate(() => document.querySelector('video[data-showreel]').dispatchEvent(new Event('play'))); // 2º play no debe duplicar
      await page.evaluate(() => { document.querySelectorAll('a[href^="https://wa.me"],a[data-portfolio]').forEach((a) => a.addEventListener('click', (e) => e.preventDefault())); });
      await page.evaluate(() => document.querySelector('a[data-portfolio^="Tamara"]').click());
      await page.evaluate(() => document.querySelector('a[data-portfolio^="Tamara"]').click());
      await page.evaluate(() => document.querySelector('.cta-alt').click());
      layer = await dl(page);
      const ev = events(layer);
      const count = (n) => ev.filter((e) => e.name === n).length;
      check(`[${prof}] evento epk_landing_view (1 vez)`, count('epk_landing_view') === 1, count('epk_landing_view'));
      check(`[${prof}] evento showreel_play sin duplicar`, count('showreel_play') === 1, count('showreel_play'));
      check(`[${prof}] evento portfolio_open sin duplicar por ítem`, count('portfolio_open') === 1, count('portfolio_open'));
      check(`[${prof}] evento whatsapp_click`, count('whatsapp_click') >= 1, count('whatsapp_click'));
      check(`[${prof}] eventos llevan UTM`, ev.find((e) => e.name === 'whatsapp_click').p.utm_source === 'meta');
      check(`[${prof}] "purchase" NO se dispara desde el navegador`, count('purchase') === 0 && count('Purchase') === 0);
      await ctx.close();
    }

    // ---------- 3. Checkout (API simulada)
    {
      const { ctx, page, errors, apiCalls } = await newPage(browser, prof);
      await page.goto(`${BASE}/electronic-press-kit/?utm_source=meta&utm_medium=paid&utm_campaign=prelaunch`, { waitUntil: 'load' });
      await page.click('#nw-consent button[data-a="1"]');
      await page.evaluate(() => { localStorage.setItem('dj-name', 'RESIDUO'); localStorage.setItem('dj-phone', '555'); }); // dato legado
      await page.reload({ waitUntil: 'load' });
      check(`[${prof}] se purgan datos personales heredados de localStorage`, await page.evaluate(() => localStorage.getItem('dj-name') === null && localStorage.getItem('dj-phone') === null));
      await page.locator('#contratar').scrollIntoViewIfNeeded();
      check(`[${prof}] botón deshabilitado con formulario vacío`, await page.isDisabled('#btn-submit'));
      await page.screenshot({ path: path.join(OUT, `checkout-${prof}-1-vacio.png`) });
      check(`[${prof}] total base u$s 120`, (await page.textContent('#total-price')).trim() === 'u$s 120');
      // adicionales
      await page.evaluate(() => document.getElementById('addon-ext2y').click());
      await page.evaluate(() => document.getElementById('addon-imgpro').click());
      await page.evaluate(() => document.getElementById('addon-promo1').click());
      check(`[${prof}] total = 120+20+50+35 = 225`, (await page.textContent('#total-price')).trim() === 'u$s 225', await page.textContent('#total-price'));
      await page.evaluate(() => document.getElementById('addon-promo3').click());
      const ex = await page.evaluate(() => ({ p1: document.getElementById('addon-promo1').checked, p3: document.getElementById('addon-promo3').checked }));
      check(`[${prof}] promo 1 mes y 3 meses son excluyentes`, !ex.p1 && ex.p3, JSON.stringify(ex));
      check(`[${prof}] total = 120+20+50+70 = 260`, (await page.textContent('#total-price')).trim() === 'u$s 260', await page.textContent('#total-price'));
      // validación
      await page.fill('#dj-name', 'DJ Prueba'); await page.fill('#dj-email', 'no-es-email'); await page.fill('#dj-phone', '12');
      check(`[${prof}] email/teléfono inválidos mantienen el botón deshabilitado`, await page.isDisabled('#btn-submit'));
      await page.fill('#dj-email', 'prueba@example.com');
      check(`[${prof}] teléfono corto sigue bloqueando`, await page.isDisabled('#btn-submit'));
      await page.fill('#dj-phone', '+54 9 11 5555 1234');
      check(`[${prof}] formulario válido habilita el botón`, await page.isEnabled('#btn-submit'));
      const stor = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
      check(`[${prof}] sin datos personales en el navegador mientras se tipea`, !/DJ Prueba|prueba@example|5555/.test(stor));
      await page.screenshot({ path: path.join(OUT, `checkout-${prof}-2-completo.png`) });
      await page.click('#btn-submit');
      await page.waitForSelector('#success-modal.active');
      check(`[${prof}] modal: "Factura enviada" (no "compra")`, /Factura enviada/.test(await page.textContent('.modal-title')) && /ning[uú]n cobro/.test(await page.textContent('#modal-text')));
      await page.screenshot({ path: path.join(OUT, `checkout-${prof}-3-factura-enviada.png`) });
      const c = apiCalls[0];
      check(`[${prof}] payload incluye teléfono`, c && c.phone === '+54 9 11 5555 1234', c && c.phone);
      check(`[${prof}] payload: addons, requestId, UTM, consentimiento`, c && c.addons.slice().sort().join() === 'ext2y,imgpro,promo3' && /^[\w-]{16,64}$/.test(c.requestId) && c.utm.utm_source === 'meta' && c.consentAds === true, JSON.stringify({ a: c && c.addons, r: c && c.requestId, u: c && c.utm }));
      check(`[${prof}] payload NO trae precios ni totales`, c && !('price' in c) && !('total' in c));
      const ev = events(await dl(page));
      const ir = ev.filter((e) => e.name === 'invoice_request');
      check(`[${prof}] invoice_request (1) con transaction_id`, ir.length === 1 && ir[0].p.transaction_id === 'INV2-TEST-0001', JSON.stringify(ir));
      check(`[${prof}] begin_checkout una sola vez`, ev.filter((e) => e.name === 'begin_checkout').length === 1);
      check(`[${prof}] sin "purchase" tras solicitar factura`, ev.filter((e) => /purchase/i.test(e.name)).length === 0);
      const after = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
      check(`[${prof}] formulario y almacenamiento limpios tras el éxito`, !/DJ Prueba|prueba@example|5555/.test(after) && (await page.inputValue('#dj-name')) === '');
      check(`[${prof}] sin errores JS`, errors.length === 0, errors.join(' | '));
      await ctx.close();
    }

    // ---------- 4. Manejo de errores del API
    for (const mode of ['error', 'rate', 'abort']) {
      const { ctx, page } = await newPage(browser, prof, { apiMode: mode });
      await page.goto(`${BASE}/electronic-press-kit/`, { waitUntil: 'load' });
      await page.click('#nw-consent button[data-a="0"]');
      await page.fill('#dj-name', 'DJ Prueba'); await page.fill('#dj-email', 'prueba@example.com'); await page.fill('#dj-phone', '+54 9 11 5555 1234');
      await page.click('#btn-submit');
      await page.waitForFunction(() => document.getElementById('status-msg').classList.contains('error'));
      const msg = await page.textContent('#status-msg');
      check(`[${prof}] error "${mode}": mensaje visible y botón reutilizable`, /Error/.test(msg) && (await page.isEnabled('#btn-submit')) && !(await page.isVisible('#success-modal.active')), msg);
      if (mode === 'error') { await page.locator('#status-msg').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(OUT, `checkout-${prof}-4-error-api.png`) }); }
      await ctx.close();
    }
    // ---------- 5. Rechazo: sin consentimiento no se manda gaClientId ni consentAds
    {
      const { ctx, page, apiCalls } = await newPage(browser, prof);
      await page.goto(`${BASE}/electronic-press-kit/`, { waitUntil: 'load' });
      await page.click('#nw-consent button[data-a="0"]');
      await page.fill('#dj-name', 'DJ Prueba'); await page.fill('#dj-email', 'prueba@example.com'); await page.fill('#dj-phone', '+54 9 11 5555 1234');
      await page.click('#btn-submit'); await page.waitForSelector('#success-modal.active');
      check(`[${prof}] sin consentimiento: consentAds=false y sin gaClientId`, apiCalls[0].consentAds === false && !apiCalls[0].gaClientId);
      await ctx.close();
    }

    // ---------- 6. press-kit-web (noindex): mismo checkout
    {
      const { ctx, page, errors, apiCalls } = await newPage(browser, prof);
      await page.goto(`${BASE}/press-kit-web/`, { waitUntil: 'load' });
      await page.click('#nw-consent button[data-a="0"]');
      check(`[${prof}] /press-kit-web/: título con Electronic Press Kit`, /Electronic Press Kit/.test(await page.textContent('h1')));
      await page.fill('#dj-name', 'DJ Prueba'); await page.fill('#dj-email', 'prueba@example.com'); await page.fill('#dj-phone', '+54 9 11 5555 1234');
      await page.click('#btn-submit'); await page.waitForSelector('#success-modal.active');
      check(`[${prof}] /press-kit-web/: envía teléfono y muestra "Factura enviada"`, apiCalls[0].phone && /Factura enviada/.test(await page.textContent('.modal-title')));
      const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`[${prof}] /press-kit-web/: sin desborde ni errores JS`, ov <= 0 && errors.length === 0, errors.join('|'));
      await page.screenshot({ path: path.join(OUT, `press-kit-web-${prof}.png`), fullPage: true });
      await ctx.close();
    }
  }

  // ---------- 6b. El showreel reproduce de verdad (códec H.264/AAC en Chromium de Playwright puede no estar disponible: se informa)
  {
    const { ctx, page } = await newPage(browser, 'desktop');
    await page.goto(`${BASE}/electronic-press-kit/`, { waitUntil: 'load' });
    await page.click('#nw-consent button[data-a="0"]');
    const meta = await page.evaluate(async () => { const v = document.querySelector('video[data-showreel]'); v.preload = 'metadata'; v.load(); await new Promise((r) => { v.onloadedmetadata = r; v.onerror = r; setTimeout(r, 4000); }); return { dur: v.duration, w: v.videoWidth, h: v.videoHeight, err: v.error && v.error.code }; });
    check('[desktop] showreel: metadatos cargan (30 s, 720×1280)', Math.round(meta.dur) === 30 && meta.w === 720 && meta.h === 1280, JSON.stringify(meta));
    const rr = await page.request.head(`${BASE}/assets/electronic-press-kit/showreel-30s.mp4`);
    const sz = Number(rr.headers()['content-length'] || 0);
    check('[desktop] showreel pesa < 5 MB', sz > 0 && sz < 5 * 1024 * 1024, sz);
    await ctx.close();
  }

  // ---------- 7. Admin (token + XSS)
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const dialogs = []; const errors = []; const headers = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', async (d) => { dialogs.push(d.type()); if (d.type() === 'prompt') await d.accept('TOKEN-DE-PRUEBA'); else await d.dismiss(); });
    await page.route('**/api/invoice-log', async (r) => {
      headers.push(r.request().headers()['x-admin-token']);
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ invoices: [{ createdAt: '2026-12-01T10:00:00Z', clientName: '<img src=x onerror="window.__xss=1">', djName: 'DJ', clientEmail: '"><script>window.__xss=2</script>', phone: '+54 9 11 5555 1234', note: '<b onmouseover=1>nota</b>', total: 120, currency: 'USD', env: 'sandbox', status: 'payment_pending', recipientViewUrl: 'javascript:window.__xss=3' }] }) });
    });
    await page.goto(`${BASE}/admin-facturas/historial.html`, { waitUntil: 'load' });
    await page.click('#loadBtn');
    await page.waitForSelector('table');
    check('[admin] historial pide token y lo envía en X-Admin-Token', dialogs.includes('prompt') && headers[0] === 'TOKEN-DE-PRUEBA', JSON.stringify(headers));
    check('[admin] historial escapa HTML (sin XSS)', (await page.evaluate(() => window.__xss)) === undefined);
    check('[admin] historial no enlaza URLs javascript:', (await page.locator('a.view-link').count()) === 0);
    check('[admin] historial muestra estado y teléfono', /Pago pendiente/.test(await page.textContent('table')) && /5555/.test(await page.textContent('table')));
    check('[admin] token solo en sessionStorage', await page.evaluate(() => localStorage.getItem('nw_admin_token') === null && sessionStorage.getItem('nw_admin_token') === 'TOKEN-DE-PRUEBA'));
    await page.screenshot({ path: path.join(OUT, 'admin-historial.png') });
    await page.route('**/api/create-invoice', (r) => { headers.push('create:' + r.request().headers()['x-admin-token']); r.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'No autorizado' }) }); });
    await page.goto(`${BASE}/admin-facturas/index.html`, { waitUntil: 'load' });
    await page.fill('#clientEmail', 'a@b.com'); await page.fill('.it-name', 'x'); await page.fill('.it-price', '10');
    await page.click('#submitBtn'); await page.waitForSelector('#msg.error');
    check('[admin] generar factura envía token y muestra 401 sin romper', headers.some((h) => h === 'create:TOKEN-DE-PRUEBA') && /No autorizado/.test(await page.textContent('#msg')));
    check('[admin] sin errores JS', errors.length === 0, errors.join('|'));
    await ctx.close();
  }

  // ---------- Aislamiento de medición: solo el dominio de producción carga GA4/Meta ----------
  {
    const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.ico': 'image/x-icon' };
    const SITIO = path.join(__dirname, '..', '..', 'sitio');
    async function providerRequests(host) {
      const ctx = await browser.newContext({ viewport: PROFILES.desktop.viewport });
      const page = await ctx.newPage();
      const hits = [];
      await page.route('**/*', (route) => {
        const u = new URL(route.request().url());
        if (/googletagmanager\.com|google-analytics\.com|facebook\.net|facebook\.com/.test(u.hostname)) { hits.push(u.hostname); return route.abort(); }
        if (u.hostname !== host) return route.abort();
        let f = path.join(SITIO, decodeURIComponent(u.pathname)); if (u.pathname.endsWith('/')) f = path.join(f, 'index.html');
        if (!f.startsWith(SITIO) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: '' });
        return route.fulfill({ status: 200, contentType: MIME[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
      });
      await page.goto(`https://${host}/electronic-press-kit/`, { waitUntil: 'load' });
      await page.waitForTimeout(800);
      const layer = await dl(page);
      await ctx.close();
      return { hits, hasEvents: layer.length > 0 };
    }
    for (const host of ['www.nawemedia.com', 'nawemedia.com']) {
      const r = await providerRequests(host);
      check(`[medición] ${host}: SÍ carga GA4 (producción intacta)`, r.hits.some((h) => /googletagmanager/.test(h)), r.hits.join(','));
    }
    for (const host of ['nawemedia-web-git-preview-x.vercel.app', 'localhost', 'staging.example.com']) {
      const r = await providerRequests(host);
      check(`[medición] ${host}: NO envía nada a GA4/Meta (aislado)`, r.hits.length === 0 && r.hasEvents, `requests a proveedores: ${r.hits.length}; dataLayer activo: ${r.hasEvents}`);
    }
  }

  await browser.close();
  const failed = results.filter((r) => !r.ok);
  fs.writeFileSync(path.join(OUT, '..', 'resultados-e2e.json'), JSON.stringify({ base: BASE, total: results.length, failed: failed.length, results }, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} OK`);
  process.exit(failed.length ? 1 : 0);
})();
