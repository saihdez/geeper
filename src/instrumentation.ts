/**
 * Lo que corre una vez al arrancar la web de Geeper: en la app recién instalada, preparar el estudio; y la puerta de
 * ArtCraft: si está instalada, queda atendida desde el arranque (por si la abren desde el menú del sistema y no desde Media).
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.VITEST) return;
  // Sin esperarlo: son minutos, y la web tiene que abrir ya.
  void import("./lib/estudio").then((m) => m.prepararSolo()).catch((e: unknown) => console.warn("[estudio] No se pudo preparar solo:", e));
  if (process.env.GEEPER_ARTCRAFT_SIN_PUERTA === "1") return;
  try {
    const { prepararArtcraft } = await import("./servicios/artcraft");
    await prepararArtcraft();
  } catch (e) {
    console.warn(`[artcraft] No se pudo abrir la puerta al arrancar: ${e instanceof Error ? e.message : String(e)}`);
  }
}
