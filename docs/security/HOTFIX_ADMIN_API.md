# Hotfix de seguridad — APIs administrativas de facturación

Rama: `claude/hotfix-admin-api-security` (desde `main` @ `ecc80e6`). Independiente del PR #65.

## Problema
`POST /api/invoice-log` y `POST /api/create-invoice` no autenticaban. En producción (PayPal `live`) el primero devolvía el historial de facturas y el segundo permitía emitir facturas reales. `historial.html` además renderizaba datos del historial con `innerHTML` sin escapar (XSS almacenado).

## Cambios (solo seguridad)
| Archivo | Cambio |
|---|---|
| `sitio/api/_admin.js` (nuevo) | `requireAdmin`: exige header `X-Admin-Token`; comparación en tiempo constante; **falla cerrado** (503 si `ADMIN_API_TOKEN` no existe, 401 si falta o no coincide). El prefijo `_` evita que Vercel lo publique como endpoint. |
| `sitio/api/create-invoice.js`, `invoice-log.js` | Llaman a `requireAdmin` justo después del chequeo de método y antes de cualquier llamada externa. Los errores 502 ya no devuelven el texto crudo de PayPal/Cloudflare (se registra en logs del servidor). |
| `sitio/admin-facturas/index.html`, `historial.html` | Piden el token (prompt, solo `sessionStorage`), lo envían en `X-Admin-Token`, descartan el token ante 401, escapan todo dato dinámico, enlazan solo URLs `https://`, sin `innerHTML` con datos externos. |
| `sitio/admin-facturas/sw.js` | `CACHE_NAME` v1 → v2 para invalidar el shell cacheado. |
| `ELECTRIC_SIDE_P0_SECURITY.md` | Corrige la verificación esperada de `/api/create-invoice` (antes "200 OK, NOT 401"). |
| `tests/api/admin-auth.test.js`, `tests/e2e/admin.js` | Pruebas del hotfix y regresión del checkout público. |

**No se tocan**: `press-kit-payment.js` (checkout público), `generate-payment.js`, `lombardi-payment.js`, `protect-electric-side.js`, landing, precios, ni ningún sitio de clientes. No hay dependencias nuevas ni cambios en `vercel.json`.

## Dependencias para que funcione solo
- Variable de entorno `ADMIN_API_TOKEN` (Production). Sin ella los endpoints administrativos responden 503 (seguro); el checkout público no depende de ella.
- Las variables de PayPal/Cloudflare existentes no cambian.

## Uso del administrador
1. Abrir `/admin-facturas/` (o `/historial.html`); el navegador pide el token una vez por sesión (se guarda solo en `sessionStorage`).
2. Si el token es incorrecto, el endpoint responde 401 y el token guardado se descarta.
3. Si la PWA estaba instalada, recargar dos veces para que el service worker v2 reemplace el shell anterior.

## Reversión
Revertir el commit del hotfix **reintroduce la vulnerabilidad**: no usar como rollback una versión anterior a este hotfix. Si el admin falla, la alternativa segura es dejar los endpoints en 503 (quitar `ADMIN_API_TOKEN`), no desproteger.

## Verificación (ver informe de la misión 004)
Local: tests unitarios y E2E. Producción (solo lectura, tras el despliegue autorizado): `POST` sin token a ambos endpoints ⇒ 401; checkout público 200 sin cambios.
