/**
 * Lo que corre una vez al arrancar la web de Geeper. Por ahora, la puerta de ArtCraft: si está instalada,
 * queda atendida desde el arranque (por si la abren desde el menú del sistema y no desde Media).
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.VITEST || process.env.GEEPER_ARTCRAFT_SIN_PUERTA === "1") return;
  try {
    const { prepararArtcraft } = await import("./servicios/artcraft");
    await prepararArtcraft();
  } catch (e) {
    console.warn(`[artcraft] No se pudo abrir la puerta al arrancar: ${e instanceof Error ? e.message : String(e)}`);
  }
}
