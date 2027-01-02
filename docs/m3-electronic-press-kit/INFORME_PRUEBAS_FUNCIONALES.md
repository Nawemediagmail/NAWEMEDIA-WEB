# Informe de pruebas funcionales — Electronic Press Kit (rama `claude/clever-carson-ob1zjq`)

Fecha: 2026‑12‑15. **Todas las pruebas se hicieron sobre la rama, en un servidor estático local, con `/api/*` simulado. No se emitió ninguna factura, no se cobró nada y no se envió tráfico a Google/Meta.** Producción (PayPal `live`) solo se consultó en modo lectura durante la auditoría.

## 1. Resultados
| Suite | Comando | Resultado |
|---|---|---|
| API (unitarias, `fetch` simulado) | `node --test tests/api/api.test.js` | **8/8 OK** |
| E2E Playwright (desktop 1440×900 y mobile 390×844 @2x) | `python3 -m http.server 8123 --directory sitio &` + `NODE_PATH=<playwright> node tests/e2e/run.js` | **109/109 OK** (detalle en `resultados-e2e.json`) |
| Monitor SEO existente (tests + cobertura de URLs) | `node --test scripts/seo-monitor/test/*.test.mjs` · `node scripts/seo-monitor/coverage-check.mjs` | **99/99 OK** · 🟢 cobertura |
| Videos (ffprobe / ebur128) | ver `VIDEOS_ELECTRONIC_PRESS_KIT.md` | OK |

## 2. Qué cubren
**API** — método, validación de nombre/email/teléfono (vacío, corto, con letras), exclusión mutua `promo1`/`promo3`, precios fijos en servidor (se ignoran `price`/`total` del cliente; total 120+20+70+50 = 260), teléfono ausente del payload a PayPal y presente solo en el registro interno, UTM filtrados, idempotencia (`PayPal-Request-Id`), estados (`payment_pending`; sin `paidAt`), errores de PayPal no filtrados al cliente, rate limit (429), `create-invoice` e `invoice-log` fallan cerrado (503 sin token configurado, 401 con token incorrecto o ausente, sin llamadas externas), webhook (503 sin configurar, 401 firma inválida, `paid` con firma válida, duplicado idempotente, evento ajeno ignorado, sin conversiones server‑side si no hubo consentimiento).

**E2E (desktop y mobile)**
- Landing: H1 "Electronic Press Kit", subtítulo y claim, CTA visible sin scroll, sin desborde horizontal, todas las imágenes (17) cargan, sin errores JS/consola, sin recursos rotos, anclas internas válidas, WhatsApp correcto, `<video>` con `controls/playsinline/preload=none/poster`, metadatos del showreel (30 s, 720×1280, < 5 MB).
- Consentimiento y medición: Consent Mode denegado por defecto, Pixel no se carga sin consentimiento ni sin ID, aviso visible, Rechazar/Aceptar actualizan el consentimiento, UTM capturados y sanitizados, eventos `epk_landing_view` (1), `showreel_play` (sin duplicar), `portfolio_open` (sin duplicar por ítem), `whatsapp_click`, `begin_checkout` (1), `invoice_request` (con `transaction_id`), **ningún `purchase` desde el navegador**.
- Checkout: botón deshabilitado vacío, total 120 → 225 → 260 con adicionales, promo 1/3 excluyentes, validación de email y teléfono, payload con teléfono/addons/requestId/UTM/consentimiento y **sin precios**, modal "Factura enviada" con aclaración de no‑cobro, formulario y storage sin datos personales (incluye purga de claves heredadas), errores API 502 / 429 / red caída con mensaje visible y botón reutilizable, sin `gaClientId` si se rechazó.
- `/press-kit-web/`: mismo flujo, título actualizado, sin desborde.
- Admin: pide token y lo envía en `X-Admin-Token`, escapa HTML (payload `<img onerror>`, `<script>`, `javascript:` no ejecuta), muestra estado y teléfono, token solo en `sessionStorage`, manejo de 401.

## 3. Capturas (`capturas/`)
Landing completa y primer pantallazo (desktop y mobile), aviso de cookies, checkout (vacío / completo / factura enviada / error de API, en ambos formatos), `/press-kit-web/` desktop y mobile, historial de admin.

## 4. Rendimiento (local, sin caché, sin scroll; video con `preload=none`)
Mobile: 21 requests · ≈603 KB · load ≈0,22 s. Desktop: 28 requests · ≈860 KB · load ≈0,27 s. (Producción actual de la landing: ≈700 KB / load ≈1,1 s; red real será más lenta que localhost.) El showreel solo se descarga al reproducir (3,8 MB).

## 5. Regresiones
- Sin cambios de precios, plazos ni condiciones. Mismos ids de formulario y mismo endpoint público.
- SEO: canonical y ruta sin cambios, `/electronic-press-kit/` sigue indexable, `/press-kit-web/` sigue `noindex`; tests y cobertura del monitor SEO verdes; `sitemap.xml`/`robots.txt`/`vercel.json` sin tocar.
- No se tocaron sitios de clientes ni otros servicios (Electric Side, Lombardi, Fiestas OOPS).

## 6. Limitaciones (no verificado)
1. **PayPal real/sandbox**: falta una prueba con credenciales sandbox (creación, envío y pago de una factura, y recepción del webhook firmado). Se verificó lógica con `fetch` simulado, no la respuesta real de PayPal.
2. **Recepción de correos** de PayPal: no verificable sin sandbox.
3. **Cloudflare KV real** (escritura/lectura de registros): simulado.
4. **Meta Pixel / CAPI / GA4 MP**: sin ID ni credenciales; se probó que el código no los activa sin consentimiento y que no hay duplicación, no que Meta/Google los reciban.
5. **Safari/iOS y navegadores distintos de Chromium**: no probados (solo Chromium de Playwright, emulación mobile).
6. **Portal de onboarding**: solo lectura de producción; no probado el envío del formulario (repo ajeno).
7. Pruebas de carga y de límites del rate limit en múltiples instancias: no realizadas.
