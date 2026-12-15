# Misión 003 · Electronic Press Kit — Informe de auditoría

Repo: `Nawemediagmail/NAWEMEDIA-WEB` · Base auditada: `main` @ `ecc80e6` (= producción al momento de la auditoría) · Rama de trabajo: `claude/clever-carson-ob1zjq`
Fecha: 2026‑12‑15. Método: lectura de código + pruebas **de solo lectura / no destructivas** contra producción + pruebas locales con API simulada.
Convención: **[H]** hecho verificado · **[I]** inferencia · **[P]** propuesta.

## 1. Resumen ejecutivo

| # | Severidad | Hallazgo | Estado en la rama |
|---|---|---|---|
| 1 | **CRÍTICA** | `POST /api/invoice-log` en producción responde sin autenticación con el historial completo de facturas (24 registros: nombre, email, importes, links de factura). **[H]** | Corregido en rama (token de admin). **Requiere despliegue urgente.** |
| 2 | **CRÍTICA** | `POST /api/create-invoice` en producción sin autenticación y con `PAYPAL_ENV=live` (responde 400 por validación, no 401): cualquiera puede emitir facturas reales con ítems, montos y emails arbitrarios. **[H]** (no se probó con un cuerpo válido para no emitir una factura real) | Corregido en rama. **Requiere despliegue urgente.** |
| 3 | ALTA | El teléfono es obligatorio en el formulario pero **nunca** viajaba al servidor ni se guardaba: se descartaba. **[H]** | Corregido: se valida (8–15 dígitos) y se guarda solo en el registro interno. |
| 4 | ALTA | El modal decía "¡Gracias por tu Compra!" al solicitar la factura: confunde solicitud de factura con pago. **[H]** | Corregido: "¡Factura enviada!" + aclaración de que no hubo cobro. |
| 5 | ALTA | No existía forma de saber si una factura se pagó (sin webhook de PayPal). "Pago confirmado" no era medible. **[H]** | Implementado `api/paypal-webhook.js` (verifica firma); **falta registrarlo en PayPal y cargar `PAYPAL_WEBHOOK_ID`.** |
| 6 | ALTA | `historial.html` renderizaba nombre/email/nota con `innerHTML` sin escapar → XSS almacenado posible (el campo lo controla quien llena el formulario público). **[H]** | Corregido (escape + sólo `https://`). |
| 7 | MEDIA | Nombre, email y teléfono se guardaban en `localStorage` a medida que se tipeaba y solo se borraban si el pedido terminaba bien. **[H]** | Corregido: nada personal en el navegador; se purgan claves heredadas. |
| 8 | MEDIA | GA4 se cargaba sin consentimiento ni aviso; no había política de cookies/analítica; la política de privacidad afirmaba "no recolectamos datos de navegación con fines publicitarios". **[H]** | Consent Mode v2 (todo denegado por defecto) + aviso + política actualizada. |
| 9 | MEDIA | Errores crudos de PayPal / Cloudflare se devolvían al navegador (fuga de información). **[H]** | Corregido (mensajes genéricos; detalle solo en logs del servidor). |
| 10 | MEDIA | Sin idempotencia: un reintento o doble clic podía crear dos facturas. **[H]** | `requestId` → `PayPal-Request-Id` y verificación de estado antes de enviar. |
| 11 | MEDIA | El enlace "Términos y Condiciones" del checkout apunta a `/#faq` de la home, que **no contiene términos y condiciones** (solo FAQ comercial). **[H]** | **Sin resolver — requiere texto legal del titular** (ver decisiones pendientes). |
| 12 | MEDIA | Rate limit en memoria por instancia serverless: insuficiente ante tráfico de anuncios. **[H]/[I]** | Sin cambio (decisión de infraestructura). |
| 13 | BAJA | Imagen de PayPal hotlinkeada desde Wikimedia. | Copiada a `/assets/paypal.svg`. |
| 14 | BAJA | El portal de onboarding (otro repo `nawemedia-onboarding`, fuera del alcance de esta sesión) muestra "NAWEMEDIA · EPK STUDIO" / "EPK profesional". **[H]** | Sin cambio — fuera de alcance; anotado. |
| 15 | BAJA | Elektra Mon enlaza a un dominio `*.vercel.app`; `/virginiasoledispa/` y `/naweldj/` son rewrites hacia `nawemedia-epks.vercel.app`. **[H]** | Sin cambio (decisión comercial/SEO previa). |

## 2. Alcance auditado y resultados

### 2.1 Producción (lectura, 2026‑12‑15)
- `https://www.nawemedia.com/electronic-press-kit/`: HTTP 200; 0 errores JS/consola; sin desborde horizontal en 1440×900 y 390×844; DOMContentLoaded ≈0,75 s, load ≈1,1 s; ≈700 KB / 21 requests. **[H]**
- Home: 200, 0 errores, pero ≈8,3 MB (video de fondo de 5 MB). **[H]** Fuera del embudo de anuncios, pero conviene no dirigir tráfico pago a la home.
- `press-kit-web`, onboarding, `tamaralastra.com`, `brunosantino.com`: 200, 0 errores, sin desborde. **[H]**
- Enlaces externos de la landing (14): todos 200. Imágenes: 12/12 con `naturalWidth>0` (el "blanco" inicial en capturas fullPage era lazy‑loading). **[H]**
- `/api/press-kit-payment` en producción: 400 con email inválido, 400 con `promo1+promo3` (exclusión mutua validada también en servidor). **[H]**
- Casos destacados: Tamara Lastra y DJ B‑SIDE cargan, sin errores de consola, con botón de Booking, galería con filtros, SoundCloud embebidos y material de prensa. **[H]**

### 2.2 Código
- **Precios y adicionales**: fijos en servidor (`BASE_ITEM`, `ADDONS`); el cliente solo envía claves. Base u$s 120; `ext2y` +20, `promo1` +35, `promo3` +70 (excluyentes), `imgpro` +50. El cálculo del navegador y el del servidor coinciden (tests unitarios: 120+20+70+50 = 260). **No se modificó ningún precio, plazo ni condición.**
- **Teléfono — dónde debe almacenarse**: es un dato de contacto del cliente necesario para el onboarding. PayPal no lo necesita para facturar y analítica no debe recibirlo. Ubicación legítima = registro interno del pedido (Cloudflare KV ya usado por el log), accesible solo con token de admin. **No** se envía a PayPal, GA ni Meta. Se muestra en `historial.html`.
- **Estados**: `payment_pending` (factura creada y enviada) y `paid` (solo por webhook firmado de PayPal). La UI y el historial distinguen "Factura enviada", "Pago pendiente" y "Pago confirmado".
- **Duplicación de checkout**: el JS estaba duplicado en `electronic-press-kit` y `press-kit-web`; ahora ambos usan `assets/epk-checkout.js`.
- **Admin**: `admin-facturas` sin autenticación en servidor (solo "no compartir el link"). Ahora exige `ADMIN_API_TOKEN` (falla cerrado: 503 si no está configurado, 401 si no coincide, comparación en tiempo constante).
- **No tocado**: `protect-electric-side.js`, `generate-payment.js`, `lombardi-payment.js`, sitios de clientes.

### 2.3 Medición existente
- GA4 `G-7KXMLDBHQF` en home, landing y press‑kit‑web (sin consentimiento). La home dispara `whatsapp_click`, `email_click`, `contact_view`, `view_presupuesto_section`; la landing no cargaba `script.js`, por lo que **no medía nada propio**.
- **No existe** Meta Pixel ni Conversions API propios de NAWEMEDIA (los `fbq` del repo pertenecen a páginas de clientes y no se tocaron). No hay ID de Pixel ni token CAPI. Ver `ESTADO_MEDICION_PUBLICITARIA.md`.

## 3. Cosas que NO se pudieron verificar
- **Envío real de facturas y recepción de correos de PayPal**: no se emitieron facturas ni se cobró nada (producción está en `live`). El flujo se probó con API simulada y tests unitarios con `fetch` simulado. Falta una prueba end‑to‑end en **sandbox de PayPal** con credenciales sandbox (no disponibles en esta sesión).
- **Portal de onboarding**: solo lectura de la página pública (repo ajeno a la sesión).
- **Permisos de uso publicitario** de los casos de clientes (ver `DECISIONES_PENDIENTES.md`).
- **Audio de los videos**: sintetizado originalmente en M002; no auditado de oído por este agente.
