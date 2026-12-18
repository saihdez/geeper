/**
 * ¿La página está casi al final? (para seguir bajando sola con lo nuevo sin mover a quien está leyendo arriba)
 */
export const cercaDelFinal = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 240;

/**
 * Grupos de modelos para cambiar un repo (se usa en la UI de cambio)
 */
export function gruposCambio(
  _estado: unknown,
  _modelo: string,
  _t: (k: "grupoClaude" | "grupoCodex" | "grupoNemotron" | "grupoPc") => string,
  _nombreMotor: unknown,
  _idioma: "es" | "en"
): [string, { id: string; nombre: string }[]][] {
  // This is a placeholder - the actual implementation is in components/shady.tsx
  // We keep the type signature here for type checking
  return [];
}
