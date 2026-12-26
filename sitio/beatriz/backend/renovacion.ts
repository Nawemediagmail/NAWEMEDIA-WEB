// Renovación automática del acceso temporal de BEATRIZ LAB (sin dependencias).
// Mantiene el MISMO token y el MISMO espacio: el enlace que Beatriz tiene en su mensaje sigue funcionando.
// Reglas:
//  - Solo se renueva un acceso vigente (no vencido ni revocado): un enlace vencido no se reactiva.
//  - Solo cuando faltan menos de UMBRAL horas, y por VENTANA horas desde ahora (vence por inactividad).
//  - Nunca más allá del tope absoluto que fija Náwel en el secreto BEATRIZ_ACCESO_TOPE (ISO 8601 con zona).
//  - Sin tope configurado, no hay renovación: el comportamiento es idéntico al actual.
export const VENTANA_MS = 48 * 60 * 60 * 1000;
export const UMBRAL_MS = 24 * 60 * 60 * 1000;
// Límite de seguridad: el tope no puede estar a más de 30 días del momento de la solicitud.
export const TOPE_MAXIMO_MS = 30 * 24 * 60 * 60 * 1000;

export function leerTope(valor: string | undefined | null, ahora: number): number | null {
  if (typeof valor !== "string") return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/.test(valor.trim())) return null;
  const t = Date.parse(valor.trim());
  if (!Number.isFinite(t) || t <= ahora || t - ahora > TOPE_MAXIMO_MS) return null;
  return t;
}

export function calcularRenovacion(
  { ahora, expiraActual, revocado, tope }: { ahora: number; expiraActual: number; revocado: boolean; tope: number | null },
): number | null {
  if (revocado || tope === null || !Number.isFinite(expiraActual)) return null;
  if (expiraActual <= ahora) return null;                 // vencido: no se reactiva
  if (expiraActual - ahora >= UMBRAL_MS) return null;     // todavía falta: no escribir en cada guardado
  const nueva = Math.min(ahora + VENTANA_MS, tope);
  return nueva > expiraActual ? nueva : null;             // nunca acorta ni repite
}
