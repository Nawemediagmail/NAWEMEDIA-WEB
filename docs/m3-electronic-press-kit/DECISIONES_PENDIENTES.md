# Decisiones comerciales y de negocio pendientes (autoridad: dirección NAWEMEDIA)

Ordenadas por impacto sobre el lanzamiento. Ninguna fue decidida por el agente.

## A. Bloquean el lanzamiento (GO/NO‑GO)
1. ~~Autorizar el despliegue urgente del PR de seguridad independiente~~ — **hecho y verificado en producción** (PR #66; `ADMIN_API_TOKEN` cargado).
   - Revisión de facturas y datos potencialmente afectados: ver informe privado entregado a dirección.
2. **Términos y Condiciones**: el checkout enlaza a `/#faq`, que no los contiene. Hace falta el texto (alcance, plazos, renovación de dominio/alojamiento tras el 1er año, reembolsos, propiedad del contenido, uso del material del cliente). El agente no inventa condiciones.
3. **Registro del webhook de PayPal** + `PAYPAL_WEBHOOK_ID`; sin él "pago confirmado" no existe.
4. **Prueba end‑to‑end en sandbox de PayPal** (factura sandbox enviada y pagada) antes de gastar en anuncios.
5. **ID de Meta Pixel / token CAPI / API secret de GA4** (no se contratan herramientas nuevas; son credenciales de cuentas ya existentes).
6. **Consentimiento**: se implementó opt‑in (todo denegado hasta aceptar). Confirmar esa política (más conservadora; menos datos de remarketing) o pedir otra.

## B. Permisos y reputación
7. **Autorización escrita de uso publicitario** de los casos: Tamara Lastra y DJ B‑SIDE (destacados, aparecen además en los videos y en capturas), y de Ambar Lombardi, DJ Fay, Mario Beckman, Yemix, Virginia Soledispa, Elektra Mon (portfolio). Sin evidencia en el repo. `docs/seo/EXCLUSIONES_INTENCIONALES.md` ya indica que `/bside/` y `/virginiasoledispa/` no deben indexarse sin visto bueno del cliente.
8. Elektra Mon enlaza a `nawemedia-epks.vercel.app`; Virginia/Nâwel pasan por rewrites. ¿Mantener en el portfolio público?
9. El copy dice "Casos destacados" sin afirmar autorización. No se usaron testimonios ni métricas de resultados; no se inventó ninguna garantía (la FAQ aclara que no se garantizan contrataciones).

## C. Comerciales / producto
10. **Alcance real del paquete frente a las funciones que se ven en los casos** (bio en 3 idiomas, filtros de galería, visor, menú móvil): la landing las muestra como "capturas reales" y aclara que pueden variar; confirmar cuáles incluye el paquete de u$s 120 para poder prometerlas.
11. **Texto "Desde u$s 120"**: usa el precio vigente; no se modificaron precios ni plazos (Día 1–3 / 4–7). Confirmar que pueden mantenerse durante la campaña.
12. Moneda: facturación en USD para público mayormente argentino/latinoamericano. Decidir si se ofrecen otras monedas/medios de pago (hoy solo factura PayPal).
13. **Retención de datos** — *base aprobada el 2026‑12‑16*: datos personales operativos 12 meses; datos operativos no personales 24 meses; minimización; no persistir enlaces de factura; rotación periódica del token administrativo; documentación contable conservada aparte. Pendiente: implementación (TTL en entradas nuevas y dejar de guardar el enlace de factura) y purga de históricos — requieren autorización específica y deben resolverse **antes** de desplegar este PR, que agrega teléfono y UTM al registro.
14. **Portal de onboarding** (repo `nawemedia-onboarding`): muestra "EPK STUDIO / EPK profesional". Renombrar a Electronic Press Kit requiere trabajar en ese repo (no accesible en esta sesión).
15. **Master 2160×3840** del showreel: no entregado (solo se pidió 1080×1920). ¿Se necesita?
16. **Audio de los videos**: sintético original, no auditado de oído por el agente; revisión humana recomendada antes de pautar.

## D. Infraestructura / FinOps (sin costo nuevo)
17. Rate limit en memoria insuficiente para tráfico pago. Opciones sin costo nuevo: usar Cloudflare (ya contratado) o Vercel Firewall (incluido) con reglas sobre `/api/press-kit-payment`. Requiere aprobación.
18. Home de ≈8 MB: no dirigir anuncios a la home; optimizar su video de fondo es un trabajo aparte.
