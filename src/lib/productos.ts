/**
 * Los productos de la persona: uno por cada repo que tiene en uso (la lista de ShadyAI,
 * src/servicios/repos-usuario.ts). Aquí lo puro: leer lo que el repo dice de sí mismo (README, package.json
 * y, si lo trae, `geeper-producto.json`) y nombrar un producto. Sin disco, sin red y sin IA: también corre
 * en el navegador. El disco está en src/servicios/productos.ts.
 *
 * Nada se inventa: las funciones salen tal cual del README y nacen sin aprobar; la persona confirma que el
 * producto las hace hoy antes de que un video las diga.
 */
import { z } from "zod";
import { BOTONES_CTA, IDS_UBICACION } from "./anuncios/catalogo";
import { llano } from "./memoria";

/** El id de un producto: el nombre de su repo, como lo acepta la consola (slug de 32). */
export const IdProducto = z.string().regex(/^[a-z][a-z0-9-]{0,31}$/);
export type IdProducto = z.infer<typeof IdProducto>;

/** Lo que un repo puede decir de sí mismo para sus campañas, en `geeper-producto.json` (todo opcional). */
const TemaEscrito = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,30}$/),
  nombre: z.string().min(1).max(60),
  marco: z.enum(["pas", "aida", "bab", "fab", "4p", "historia"]).default("pas"),
  gancho: z.string().min(1).max(200),
  dolor: z.string().max(600).default(""),
  promesa: z.string().min(1).max(300),
  prueba: z.string().max(300).default(""),
  cta: z.string().min(1).max(120),
  hipotesis: z.string().max(400).default(""),
  afirmaciones: z.array(z.object({ id: z.string().regex(/^[a-z0-9-]{1,40}$/), texto: z.string().min(1).max(300) })).max(6).default([]),
});
const ClienteEscrito = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  nombre: z.string().min(1).max(80),
  que: z.string().min(1).max(200),
  audiencia: z.string().min(1).max(600),
  botonCta: z.enum(BOTONES_CTA).default("Más información"),
  etiquetas: z.array(z.string().max(40)).max(8).default([]),
  temas: z.array(TemaEscrito).min(1).max(8),
  recomendadas: z.array(z.enum(IDS_UBICACION)).max(4).default([]),
  calendario: z.string().max(40).default("constancia-8"),
});
export const ProductoEscrito = z.object({
  nombre: z.string().trim().min(1).max(40).optional(),
  que: z.string().trim().min(1).max(200).optional(),
  audiencia: z.string().trim().max(600).optional(),
  botonCta: z.enum(BOTONES_CTA).optional(),
  etiquetas: z.array(z.string().max(40)).max(8).optional(),
  destino: z.string().url().max(500).optional(),
  recomendadas: z.array(z.enum(IDS_UBICACION)).max(4).optional(),
  calendario: z.string().max(40).optional(),
  funciones: z.array(z.string().trim().min(1).max(200)).max(12).optional(),
  temas: z.array(TemaEscrito).min(1).max(8).optional(),
  clientes: z.array(ClienteEscrito).max(6).optional(),
});
export type ProductoEscrito = z.infer<typeof ProductoEscrito>;

/** Lo que Geeper sabe de un producto, ya leído de su repo. */
export interface FichaRepo {
  id: IdProducto;
  nombre: string;
  /** Una línea, en palabras simples. Vacía si el repo no lo dice. */
  que: string;
  /** Lo que hace, tal como lo dice el repo (sin aprobar). */
  funciones: string[];
  /** Su página, si el repo la dice (https). */
  web: string;
  etiquetas: string[];
  /** Lo que el repo trae ya escrito para sus campañas, si lo trae. */
  escrito: ProductoEscrito | null;
}

/** «mi-app» → «Mi app». */
export function nombreBonito(id: string): string {
  const s = id.replace(/[-_]+/g, " ").trim();
  return s ? s[0]!.toUpperCase() + s.slice(1) : id;
}

/** El nombre de un producto: el de la lista si está; si no, el id en bonito (campañas de repos que ya no están). */
export function nombreDeProducto(id: string, lista?: readonly { id: string; nombre: string }[]): string {
  return lista?.find((p) => p.id === id)?.nombre ?? nombreBonito(id);
}

/** El producto de esta marca, por su nombre («Mis negocios» y los repos se llaman igual). */
export function productoPorNombre<T extends { id: string; nombre: string }>(lista: readonly T[], nombre: string | undefined): T | undefined {
  const n = llano(nombre ?? "");
  return n ? lista.find((p) => llano(p.nombre) === n || llano(p.id) === n) : undefined;
}

/** El id de un repo como id de producto (los repos admiten nombres más largos que la consola). */
export function idDeRepo(nombre: string): IdProducto | null {
  const id = nombre.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^[^a-z]+/, "").slice(0, 32).replace(/-+$/, "");
  return IdProducto.safeParse(id).success ? id : null;
}

/** Markdown en línea → texto: sin enlaces, imágenes, énfasis, código ni HTML. */
export function textoLlano(md: string): string {
  return md
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\[[^\]]*\]/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/(\*\*|__|\*|_|~~)(\S(?:.*?\S)?)\1/g, "$2")
    .replace(/^[\s\p{Extended_Pictographic}\uFE0F\u200D✓✔•·-]+/u, "")
    .replace(/\s+/g, " ")
    .trim();
}

const corta = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/\s+\S*$/, "")}…`);

/** Lo que no sirve como frase para un anuncio: comandos, rutas, enlaces sueltos o casi nada. */
function esFrase(s: string): boolean {
  if (s.length < 12 || s.length > 220) return false;
  if (/^(?:\$|>|npm |pnpm |yarn |git |cd |docker |python |pip |make )/i.test(s)) return false;
  if (/^https?:\/\/\S+$/.test(s) || /^[\w./-]+\.(?:ts|tsx|js|py|json|md|sh|yml|yaml)\b/.test(s)) return false;
  if (!/\p{L}{3,}.*\s.*\p{L}{3,}/u.test(s)) return false;
  return true;
}

const ENCABEZADO_FUNCIONES = /funcion|caracter[ií]stic|qu[eé] hace|qu[eé] incluye|incluye|m[oó]dulos|features|what it does|highlights|capabilit/i;

/** Las funciones del README: la lista bajo «Funciones» (o parecido) o, si no hay, la primera lista con frases. */
export function funcionesDeReadme(readme: string, max = 8): string[] {
  const lineas = readme.replace(/```[\s\S]*?```/g, "").split(/\r?\n/);
  const listas: { titulo: string; items: string[] }[] = [];
  let titulo = "";
  let actual: { titulo: string; items: string[] } | null = null;
  for (const l of lineas) {
    const h = /^#{1,6}\s+(.*)$/.exec(l);
    if (h) { titulo = textoLlano(h[1]!); actual = null; continue; }
    const item = /^\s{0,3}(?:[-*+]|\d+[.)])\s+(.*)$/.exec(l);
    if (item) {
      if (!actual) { actual = { titulo, items: [] }; listas.push(actual); }
      const t = textoLlano(item[1]!).replace(/\s*[:;,.]$/, "");
      if (esFrase(t)) actual.items.push(corta(t, 160));
      continue;
    }
    if (l.trim() && !/^\s{2,}/.test(l)) actual = null;
  }
  const elegida = listas.find((x) => ENCABEZADO_FUNCIONES.test(x.titulo) && x.items.length) ?? listas.find((x) => x.items.length >= 2);
  return [...new Set(elegida?.items ?? [])].slice(0, max);
}

/** El título y la primera frase del README (sin insignias, imágenes ni HTML). */
export function portadaDeReadme(readme: string): { titulo: string; que: string } {
  const sinCodigo = readme.replace(/```[\s\S]*?```/g, "").replace(/<!--[\s\S]*?-->/g, "");
  const titulo = textoLlano(/^#\s+(.+)$/m.exec(sinCodigo)?.[1] ?? "");
  let que = "";
  for (const bloque of sinCodigo.split(/\r?\n\s*\r?\n/)) {
    const b = bloque.trim();
    if (!b || /^(?:#|[-*+]\s|\d+[.)]\s|\||>?\s*\[!\[|!\[|<)/.test(b)) continue;
    const t = textoLlano(b);
    if (esFrase(t)) { que = t; break; }
  }
  const primera = /^(.{20,200}?[.!?])(?:\s|$)/.exec(que)?.[1] ?? que;
  return { titulo, que: corta(primera, 200) };
}

interface Paquete { name?: unknown; displayName?: unknown; productName?: unknown; description?: unknown; homepage?: unknown; keywords?: unknown }

const etiqueta = (s: string) => `#${s.normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(/\s+/).map((p) => p[0]!.toUpperCase() + p.slice(1)).join("")}`;

/** La ficha de un repo a partir de sus archivos (los que falten, vacíos). */
export function fichaDeRepo(id: IdProducto, archivos: { readme?: string; paquete?: string; escrito?: string }): FichaRepo {
  let paquete: Paquete = {};
  try { paquete = (JSON.parse(archivos.paquete ?? "{}") as Paquete) ?? {}; } catch { /* sin package.json legible */ }
  let escrito: ProductoEscrito | null = null;
  try {
    const r = ProductoEscrito.safeParse(JSON.parse(archivos.escrito ?? "null"));
    escrito = r.success ? r.data : null;
  } catch { /* sin geeper-producto.json legible */ }
  const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const portada = portadaDeReadme(archivos.readme ?? "");
  // Un título de README que es una ruta o un comando no es un nombre.
  const tituloUtil = portada.titulo && portada.titulo.length <= 40 && !/[/\\@]/.test(portada.titulo) ? portada.titulo : "";
  const nombre = corta(escrito?.nombre || texto(paquete.displayName) || texto(paquete.productName) || tituloUtil || nombreBonito(id), 40);
  const que = escrito?.que || corta(textoLlano(texto(paquete.description)), 200) || portada.que;
  const web = escrito?.destino || (/^https:\/\/\S+$/.test(texto(paquete.homepage)) && !/github\.com/.test(texto(paquete.homepage)) ? texto(paquete.homepage) : "");
  const claves = Array.isArray(paquete.keywords) ? paquete.keywords.filter((k): k is string => typeof k === "string" && /\p{L}/u.test(k)).slice(0, 4) : [];
  const etiquetas = escrito?.etiquetas ?? [...new Set([etiqueta(nombre), ...claves.map(etiqueta)])].filter((e) => e.length > 1);
  return { id, nombre, que, funciones: escrito?.funciones ?? funcionesDeReadme(archivos.readme ?? ""), web, etiquetas, escrito };
}

/** Lo que la persona ya contó de su producto en «Mi negocio». */
export interface NegocioDelProducto { nombre: string; enlace: string; hago: string[] }

/**
 * Lo que la persona escribió en «Mi negocio» manda sobre el README: un repo puede llevar todavía el nombre viejo o el
 * de un cliente, y su frase suele estar escrita para programadores. Sólo se respeta la que el repo trae para campañas.
 */
export function conNegocio(f: FichaRepo, n: NegocioDelProducto | undefined): FichaRepo {
  if (!n) return f;
  const funciones = n.hago.length ? n.hago.map((h) => h.replace(/[.\s]+$/, "")).slice(0, 12) : f.funciones;
  const otroNombre = llano(f.nombre) !== llano(n.nombre) && llano(f.que).includes(llano(f.nombre));
  return {
    ...f, nombre: corta(n.nombre, 40), funciones,
    que: f.escrito?.que && !otroNombre ? f.que : n.hago.length ? funciones[0]! : otroNombre ? "" : f.que,
    web: /^https:\/\/\S+$/.test(n.enlace) ? n.enlace : f.web,
    etiquetas: f.escrito?.etiquetas ?? [...new Set([etiqueta(n.nombre), ...f.etiquetas.filter((e) => e !== etiqueta(f.nombre))])],
  };
}
