import type { EventoShady } from "./texto";

/**
 * «Terminado» con pruebas (idea de NOCA, de NVIDIA: la IA propone y el sistema comprueba). El agente cierra con una
 * línea por cada cosa pedida y el comando que la prueba; aquí se mira, sin IA, si ese comando corrió de verdad después
 * del último cambio y sin error.
 */
export const COMPROBAR =
  "Si cambiaste archivos, termina tu respuesta con una línea «Comprobado:» y debajo una por cada cosa pedida: «- [x] lo pedido — `comando que lo prueba`», o «- [ ] lo pedido — por qué no se pudo probar». El comando tiene que haber corrido entero después de tu último cambio, sin error y sin filtrar su salida con | (el filtro esconde si falló; si es larga, usa la opción silenciosa del comando). ShadyAI lo revisa.";

export interface Prueba {
  que: string;
  estado: "comprobado" | "fallo" | "sin_comprobar";
  /** El comando que lo prueba o, si no se pudo probar, el motivo que dio el agente. */
  detalle: string;
  /** Por qué no vale lo que citó: no corrió, fue antes del último cambio o se filtró su salida. */
  motivo?: "no_corrio" | "antes" | "filtrado";
}

const plano = (s: string) => s.replace(/\s+/g, " ").trim();
/** Una tubería fuera de comillas: el resultado es el del último comando, no el de la prueba. */
const filtra = (c: string) => /(^|[^|])\|([^|]|$)/.test(c.replace(/'[^']*'|"[^"]*"/g, "")) && !c.includes("pipefail");
/** Un comando que cambia archivos: `sed -i`, un parche, un formateador que escribe o un texto volcado a un archivo. */
const ESCRIBE = /\b(?:sed|perl)\s(?:[^|;&]*\s)?-(?:\w*i\b|i\S*)|\bgit (?:apply|restore|revert)\b|\s--(?:write|fix)\b|\bcat\s*>[^|;&]*<<|<<[\s\S]*\bwrite\w*\(/;
const esCambio = (e: EventoShady) => e.tipo === "herramienta" && (/^(Cambia|Escribe) /.test(e.texto) || ESCRIBE.test(e.comando ?? ""));

function revisar(que: string, comando: string, eventos: EventoShady[], ultimoCambio: number): Prueba {
  const buscado = plano(comando);
  const i = eventos.findLastIndex((e) => !!e.comando && plano(e.comando).includes(buscado));
  const base = { que, detalle: buscado };
  if (i < 0) return { ...base, estado: "sin_comprobar", motivo: "no_corrio" };
  if (eventos[i]!.fallo) return { ...base, estado: "fallo" };
  if (i < ultimoCambio) return { ...base, estado: "sin_comprobar", motivo: "antes" };
  return filtra(eventos[i]!.comando!) ? { ...base, estado: "sin_comprobar", motivo: "filtrado" } : { ...base, estado: "comprobado" };
}

/** Las pruebas de la última vuelta. Vacío si cambió archivos y no dijo cómo lo comprobó; null si no había qué comprobar. */
export function pruebasDe(todos: EventoShady[]): Prueba[] | null {
  const eventos = todos.slice(todos.findLastIndex((e) => e.tipo === "aviso" && e.texto.startsWith("Tú: ")) + 1);
  const ultimoCambio = eventos.findLastIndex(esCambio);
  const final = eventos.findLast((e) => e.tipo === "texto" || (e.tipo === "fin" && e.texto !== "Terminado."))?.texto ?? "";
  const bloque = final.split(/^[\s#*_]*Comprobado[\s:*_]*$/im)[1] ?? "";
  const pruebas = [...bloque.matchAll(/^\s*[-*]\s*\[([ x])\]\s*(.+?)\s+[—–-]+\s+(.+)$/gim)].slice(0, 20).map(([, marca, que, resto]): Prueba => {
    const comando = /`([^`]+)`/.exec(resto!)?.[1];
    if (marca === " ") return { que: que!, estado: "sin_comprobar", detalle: resto!.trim() };
    return comando ? revisar(que!, comando, eventos, ultimoCambio) : { que: que!, estado: "sin_comprobar", detalle: resto!.trim(), motivo: "no_corrio" };
  });
  return pruebas.length || ultimoCambio >= 0 ? pruebas : null;
}

/** Lo que se le pide al agente para cerrar lo que quedó sin comprobar o falló. */
export const pedidoComprobar = (pruebas: Prueba[]): string =>
  [
    "Comprueba lo que quedó pendiente de tu último cambio. Si una prueba falla, arregla la causa, sin saltarte pruebas ni callar errores.",
    ...pruebas.filter((p) => p.estado !== "comprobado").map((p) => `- ${p.que} (${p.estado === "fallo" ? "falló" : p.motivo === "antes" ? "se probó antes del último cambio" : p.motivo === "filtrado" ? "su salida se filtró" : "no se probó"}: ${p.detalle})`),
    COMPROBAR,
  ].join("\n");

/** Los comandos que fallaron, por el id de su herramienta, en una línea de Claude Code. */
export function fallosEnLinea(linea: string): string[] {
  if (!linea.includes('"is_error":true')) return [];
  try {
    const e = JSON.parse(linea) as { type?: string; message?: { content?: unknown } };
    if (e.type !== "user" || !Array.isArray(e.message?.content)) return [];
    return (e.message.content as { type?: string; tool_use_id?: string; is_error?: boolean }[]).flatMap((b) => (b.type === "tool_result" && b.is_error && b.tool_use_id ? [b.tool_use_id] : []));
  } catch {
    return [];
  }
}
