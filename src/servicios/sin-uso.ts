/** ¿Este error dice que la cuenta se quedó sin uso (límite de la sesión o de la semana)? (pura) */
export function esSinUso(mensaje: string): boolean {
  if (/context (window|length|limit)|token limit reached|prompt (is )?too long|límite de contexto/i.test(mensaje)) return false;
  return /l[ií]mite (de uso|semanal|de sesi[oó]n)|se agotó la cuota|cuota (agotada|excedida)|usage[_ ]limit|rate.?limit|limit reached|hit your (usage )?limit|out of (usage|credits)|quota|too many requests|\b429\b|limit (will )?reset|resets? (at|in)|weekly limit|session limit/i.test(mensaje);
}
