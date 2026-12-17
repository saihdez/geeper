/**
 * El contrato de un mensaje (versión 1), escrito a mano para que el relevo no tenga dependencias. Es el
 * mismo que `Opinion` de src/lib/opiniones.ts; tests/buzon.test.ts comprueba que los dos aceptan y
 * rechazan lo mismo. Un campo desconocido, en cualquier nivel, se rechaza.
 */
export const TIPOS = ["error", "idea", "duda", "gusto", "voto", "uso"] as const;
export type Tipo = (typeof TIPOS)[number];
export const FORMATOS_ADJUNTO = ["md", "txt", "json", "csv", "yaml", "toml", "xml", "html", "log"] as const;
export const MAX_ADJUNTO = 20_000;

export interface OpinionRecibida {
  v: 1;
  tipo: Tipo;
  texto: string;
  contacto?: string;
  instalacion: string;
  ref?: number;
  adjunto?: { formato: (typeof FORMATOS_ADJUNTO)[number]; texto: string };
  contexto: Record<string, unknown>;
}

type Objeto = Record<string, unknown>;
const esObjeto = (x: unknown): x is Objeto => typeof x === "object" && x !== null && !Array.isArray(x);
const texto = (x: unknown, max: number, min = 0): x is string => typeof x === "string" && x.length >= min && x.length <= max;
const entero = (x: unknown, min: number): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= min;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Las claves de `o` que no están en `permitidas`, o la primera obligatoria que falta. */
function claves(o: Objeto, obligatorias: readonly string[], opcionales: readonly string[] = []): string | null {
  for (const k of Object.keys(o)) if (!obligatorias.includes(k) && !opcionales.includes(k)) return `campo desconocido: ${k.slice(0, 40)}`;
  for (const k of obligatorias) if (!(k in o)) return `falta ${k}`;
  return null;
}

function validarTrabajo(t: unknown): string | null {
  if (!esObjeto(t)) return "contexto.trabajo";
  const malT = claves(t, ["tipo", "motor", "etapa", "error"]);
  if (malT) return `contexto.trabajo: ${malT}`;
  if (!texto(t.tipo, 80) || !texto(t.motor, 80) || !texto(t.etapa, 200) || !texto(t.error, 600)) return "contexto.trabajo";
  return null;
}

function validarUso(uso: unknown): string | null {
  if (!esObjeto(uso)) return "contexto.uso";
  for (const [k, u] of Object.entries(uso)) {
    if (k.length > 80 || !esObjeto(u)) return "contexto.uso";
    const malU = claves(u, ["hechos", "fallidos"], ["etapa"]);
    if (malU) return `contexto.uso: ${malU}`;
    if (!entero(u.hechos, 0) || !entero(u.fallidos, 0)) return "contexto.uso";
    if (u.etapa !== undefined && !texto(u.etapa, 200)) return "contexto.uso";
  }
  return null;
}

function validarContexto(c: unknown, tipo: Tipo): string | null {
  if (!esObjeto(c)) return "contexto no es un objeto";
  const mal = claves(c, ["version", "plataforma", "modo"], ["pantalla", "tarjeta", "trabajo", "valoracion", "uso"]);
  if (mal) return `contexto: ${mal}`;
  if (!texto(c.version, 40, 1)) return "contexto.version";
  if (!["windows", "mac", "linux", "wsl"].includes(c.plataforma as string)) return "contexto.plataforma";
  if (!["escritorio", "web", "dev"].includes(c.modo as string)) return "contexto.modo";
  if (c.pantalla !== undefined && !texto(c.pantalla, 200)) return "contexto.pantalla";
  if (c.tarjeta !== undefined && !texto(c.tarjeta, 80)) return "contexto.tarjeta";
  if (c.valoracion !== undefined && c.valoracion !== "bien" && c.valoracion !== "mal") return "contexto.valoracion";
  if (c.trabajo !== undefined) {
    const malT = validarTrabajo(c.trabajo);
    if (malT) return malT;
  }
  if (c.uso === undefined) return tipo === "uso" ? "faltan los conteos" : null;
  if (tipo !== "uso") return "contexto.uso sólo va en los conteos";
  return validarUso(c.uso);
}

/** El mensaje ya validado, o por qué no vale (el nombre del campo, nunca su contenido). */
export function validar(x: unknown): { ok: true; opinion: OpinionRecibida } | { ok: false; motivo: string } {
  const no = (motivo: string) => ({ ok: false as const, motivo });
  if (!esObjeto(x)) return no("no es un objeto");
  const mal = claves(x, ["v", "tipo", "texto", "instalacion", "contexto"], ["contacto", "ref", "adjunto"]);
  if (mal) return no(mal);
  if (x.v !== 1) return no("v");
  if (!TIPOS.includes(x.tipo as Tipo)) return no("tipo");
  const tipo = x.tipo as Tipo;
  if (!texto(x.texto, 4000)) return no("texto");
  if ((tipo === "voto" || tipo === "uso") && x.texto !== "") return no("texto va vacío en un voto y en los conteos");
  if (x.contacto !== undefined && !texto(x.contacto, 200)) return no("contacto");
  if (typeof x.instalacion !== "string" || !UUID.test(x.instalacion)) return no("instalacion");
  if (tipo === "voto" ? !entero(x.ref, 1) : x.ref !== undefined) return no("ref");
  if (x.adjunto !== undefined) {
    if (tipo !== "error" && tipo !== "idea" && tipo !== "duda") return no("adjunto sólo va con un fallo, una idea o una duda");
    const a = x.adjunto;
    if (!esObjeto(a)) return no("adjunto");
    const malA = claves(a, ["formato", "texto"]);
    if (malA) return no(`adjunto: ${malA}`);
    if (!FORMATOS_ADJUNTO.includes(a.formato as (typeof FORMATOS_ADJUNTO)[number]) || !texto(a.texto, MAX_ADJUNTO, 1)) return no("adjunto");
  }
  const malC = validarContexto(x.contexto, tipo);
  if (malC) return no(malC);
  return { ok: true, opinion: x as unknown as OpinionRecibida };
}
