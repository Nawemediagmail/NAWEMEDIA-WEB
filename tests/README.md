# Pruebas del Electronic Press Kit

- `node --test tests/api/api.test.js` — API con `fetch` simulado (nunca toca PayPal/Cloudflare reales).
- E2E (Playwright, requiere Playwright instalado y accesible por `NODE_PATH`):
  `python3 -m http.server 8123 --directory sitio &` y luego `node tests/e2e/run.js`.
  `/api/*` se simula con `page.route`; el tráfico a Google/Meta se bloquea. Escribe capturas y `resultados-e2e.json` en `docs/m3-electronic-press-kit/`.
