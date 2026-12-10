/**
 * Llevar el texto de una cuenta a otras y el enlace del negocio. El enlace sólo va donde se puede
 * tocar (YouTube y Facebook). Nada se recorta aquí: `revisarTexto` muestra lo que no cabe. Pura.
 */
export const REDES_CON_ENLACE = ["youtube", "facebook"];

/** El enlace del perfil, o undefined si es el «-» del perfil genérico o no hay. */
export function enlaceUsable(enlace: string | undefined | null): string | undefined {
  const e = enlace?.trim();
  return e && e !== "-" ? e : undefined;
}

/** La descripción como va en `red`: con el enlace al final donde se puede tocar; sin él donde no. */
export function descripcionPara(red: string, descripcion: string, enlace: string | undefined): string {
  if (!enlace) return descripcion;
  const parrafos = descripcion.split(/\n{2,}/);
  if (REDES_CON_ENLACE.includes(red)) {
    if (descripcion.includes(enlace)) return descripcion;
    return [descripcion.trimEnd(), enlace].filter(Boolean).join("\n\n");
  }
  // Sólo se quita el párrafo que es el enlace solo (el que puso Geeper); lo escrito a mano se respeta.
  return parrafos.filter((x) => x.trim() !== enlace).join("\n\n");
}

/** Para pegar a mano en LinkedIn, X o un estado de WhatsApp. */
export function textoParaOtrasRedes(titulo: string, descripcion: string, enlace: string | undefined): string {
  const partes = [titulo.trim(), descripcion.trim()];
  if (enlace && !descripcion.includes(enlace)) partes.push(enlace);
  return partes.filter(Boolean).join("\n\n");
}
