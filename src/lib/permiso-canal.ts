/** El permiso que la persona declaró para un canal, recordado en este navegador (sólo para precargar el formulario). */
export interface PermisoCanal { tipo: string; detalle: string }

/** El texto de cada permiso: «media.clips.permisos.<id>». */
export const PERMISOS = ["campania", "escrito", "propio"] as const;
/** El nombre y para quién es cada estilo de clip: «media.clips.estilos.<id>». */
export const ESTILOS_CLIP = ["react", "cara", "contener"] as const;

const clave = (canal: string) => `geeper.permiso.${canal.trim().toLocaleLowerCase("es")}`;

export function leerPermiso(canal: string | null | undefined): PermisoCanal | null {
  if (!canal) return null;
  try {
    const d = JSON.parse(window.localStorage.getItem(clave(canal)) ?? "null") as Partial<PermisoCanal> | null;
    return d && typeof d.tipo === "string" ? { tipo: d.tipo, detalle: typeof d.detalle === "string" ? d.detalle : "" } : null;
  } catch {
    return null;
  }
}

/** Con `null` se olvida: la persona desmarcó el permiso. */
export function guardarPermiso(canal: string | null | undefined, permiso: PermisoCanal | null): void {
  if (!canal) return;
  try {
    if (permiso) window.localStorage.setItem(clave(canal), JSON.stringify(permiso));
    else window.localStorage.removeItem(clave(canal));
  } catch {
    // Sin almacenamiento: se vuelve a preguntar la próxima vez.
  }
}
