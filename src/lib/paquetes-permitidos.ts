/** Lo puro de las piezas del sistema que Geeper instala solo (sirve también en el navegador). */

/** Los únicos paquetes que Geeper instala solo (los que piden sus apps). */
export const PERMITIDOS: ReadonlySet<string> = new Set([
  "gstreamer1.0-libav", // ArtCraft: ver los videos MP4 dentro de su ventana
  "libgtk-3-bin", // abrir programas dentro de Geeper (broadwayd)
  "libgtk-3-0", // Avnac Studio
  "libwebkit2gtk-4.1-0", // Avnac Studio
]);

/** Los paquetes de un comando «sudo apt install -y a b», si todos están permitidos; si no, null (función pura). */
export function paquetesDeComando(comando: string): string[] | null {
  const m = /^(?:sudo\s+)?apt(?:-get)?\s+install\s+(.+)$/.exec(comando.trim());
  if (!m) return null;
  const paquetes = m[1]!.split(/\s+/).filter((p) => p && !p.startsWith("-"));
  return paquetes.length && paquetes.every((p) => PERMITIDOS.has(p)) ? paquetes : null;
}

export interface EstadoPaquetes {
  fase: "inactiva" | "instalando" | "lista" | "error";
  detalle: string;
}
