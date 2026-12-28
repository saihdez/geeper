/**
 * Las listas de canales en texto (M3U/M3U8): lo que sale de una app como Xuper TV al compartir su lista. Se leen
 * aquí, en el navegador, sin servidor: la web es gratis siempre y funciona igual con la lista pegada o con un
 * archivo .m3u elegido a mano. Sólo se reproduce el link del canal; nada se sube a ningún lado.
 */

export interface Canal {
  id: string;
  nombre: string;
  /** El grupo de la lista (group-title); «Sin grupo» si no trae ninguno. */
  grupo: string;
  logo: string | null;
  url: string;
}

/** Un valor de `#EXTINF:-1 tvg-logo="…" group-title="…",Nombre`. */
function atributo(linea: string, clave: string): string | null {
  const m = new RegExp(`${clave}\\s*=\\s*"([^"]*)"`, "i").exec(linea);
  return m?.[1]?.trim() || null;
}

/** El nombre del canal es lo que va después de la última coma de la línea #EXTINF. */
function nombreDe(linea: string): string {
  const corte = linea.lastIndexOf(",");
  return (corte === -1 ? linea.replace(/^#EXTINF:?[^,\s]*/i, "") : linea.slice(corte + 1)).trim();
}

/** Lee una lista completa. Se ignora lo que no sea un link de canal (comentarios, #EXTVLCOPT, lineas sueltas). */
export function leerLista(texto: string): Canal[] {
  const canales = new Map<string, Canal>();
  let pendiente: Omit<Canal, "id"> | null = null;
  for (const cruda of texto.split(/\r?\n/)) {
    const linea = cruda.trim();
    if (!linea) continue;
    if (/^#EXTINF/i.test(linea)) {
      const nombre = nombreDe(linea);
      pendiente = nombre ? { nombre, grupo: atributo(linea, "group-title") ?? "", logo: atributo(linea, "tvg-logo"), url: "" } : null;
      continue;
    }
    if (linea.startsWith("#")) continue;
    const esLink = /^https?:\/\//i.test(linea) || /^(rtmp|rtp|udp|mms):\/\//i.test(linea);
    // Sin #EXTINF antes, el link vale como canal con un nombre que no se puede inventar.
    if (!esLink) {
      pendiente = null;
      continue;
    }
    const canal: Omit<Canal, "id"> = pendiente ? { ...pendiente, url: linea } : { nombre: linea.split("/").pop() || linea, grupo: "", logo: null, url: linea };
    pendiente = null;
    // El mismo link puede repetirse en la lista: se queda el primero.
    if (!canales.has(canal.url)) canales.set(canal.url, { ...canal, id: canal.url });
  }
  return [...canales.values()];
}

/** Los canales que coinciden con todas las palabras buscadas (por nombre o grupo, sin tildes). */
export function filtrarCanales(canales: Canal[], consulta: string): Canal[] {
  const partes = normalizar(consulta).split(/\s+/).filter(Boolean);
  if (!partes.length) return canales;
  return canales.filter((c) => {
    const todo = normalizar(`${c.nombre} ${c.grupo}`);
    return partes.every((p) => todo.includes(p));
  });
}

const normalizar = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();

/** Los canales por grupo, en el orden en que aparecen; los sin grupo al final. */
export function gruposDe(canales: Canal[]): { nombre: string; canales: Canal[] }[] {
  const grupos = new Map<string, Canal[]>();
  for (const c of canales) {
    const lista = grupos.get(c.grupo);
    if (lista) lista.push(c);
    else grupos.set(c.grupo, [c]);
  }
  return [...grupos.entries()].map(([nombre, canales]) => ({ nombre: nombre || "Sin grupo", canales })).sort((a, b) => Number(a.nombre === "Sin grupo") - Number(b.nombre === "Sin grupo"));
}
