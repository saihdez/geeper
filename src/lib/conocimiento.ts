/**
 * «¿Qué uso para esto?» sobre toda la plataforma, sin IA: compara a la vez las secciones de Geeper, lo que se
 * hace dentro de un video, y las apps de Media (craft.wiki). Y el contexto que reciben las IAs que hablan con la
 * persona (chat del asistente, «Abrir con asistente», Programas, ShadyAI) para que recomienden con el mapa entero.
 *
 * Sólo en el servidor (usa el índice de craft.wiki). El mapa en sí está en plataforma-mapa.ts.
 */
import es from "../../mensajes/es.json";
import { tokens } from "./chat-asistente";
import { APPS_CRAFT } from "./craft-web";
import { guiaDe, programasPara, raiz } from "./craft-wiki";
import { DESTINOS, type IdDestino } from "./destinos";
import { MANOS } from "./manos";
import { DENTRO_DEL_VIDEO, MAPA, textoMapa, type ParteGeeper, type UsoTarjeta } from "./plataforma-mapa";

export type TipoOpcion = "seccion" | "video" | "app";

export interface Opcion {
  tipo: TipoOpcion;
  id: string;
  nombre: string;
  que: string;
  /** Adónde ir. Null en lo que se hace dentro de un video: hay que abrir uno. */
  href: string | null;
  tarjeta: UsoTarjeta;
  puntos: number;
}

/** Palabras que casi todo comparte: no deciden. */
const COMUNES = new Set(
  ["crear", "hacer", "video", "videos", "geeper", "nuevo", "nueva", "quiero", "usar", "abrir", "cambiar", "poner", "agregar", "mi", "tu", "con", "ia"].map(raiz),
);

const bolsa = (texto: string) => new Set(tokens(texto).map(raiz).filter((p) => !COMUNES.has(p)));

interface Candidata {
  tipo: TipoOpcion;
  id: string;
  nombre: string;
  que: string;
  href: string | null;
  tarjeta: UsoTarjeta;
  /** Las palabras del nombre: si el pedido las usa, es casi seguro esto. */
  titulo: Set<string>;
  fuerte: Set<string>;
  debil: Set<string>;
}

let candidatas: Candidata[] | null = null;

function armar(): Candidata[] {
  const palabras = es.destinos as Record<string, { titulo: string; palabras?: string }>;
  const secciones = DESTINOS.filter((d) => !["inicio", "configuracion"].includes(d.id)).map((d): Candidata => {
    const m = MAPA[d.id];
    return { tipo: "seccion", id: d.id, nombre: m.nombre, que: m.que, href: d.ruta, tarjeta: m.tarjeta, titulo: bolsa(m.nombre), fuerte: bolsa(`${m.nombre} ${palabras[d.id]?.palabras ?? ""} ${m.cuando}`), debil: bolsa(m.que) };
  });
  const video = DENTRO_DEL_VIDEO.map((h): Candidata => ({ tipo: "video", id: h.id, nombre: h.nombre, que: h.que, href: null, tarjeta: h.tarjeta, titulo: bolsa(h.nombre), fuerte: bolsa(`${h.nombre} ${h.palabras} ${h.cuando}`), debil: bolsa(h.que) }));
  return [...secciones, ...video];
}

/** Las apps de Media que ya tienen su propia sección en el menú (PhotoCraft → «Editar una foto»). */
const APP_CON_SECCION = new Map<string, IdDestino>([["photocraft", "editarFoto"], ["filmcraft", "editarVideo"], ["avnac", "portada"], ["effectcraft", "animarTextos"]]);

/**
 * Lo que mejor sirve para el pedido, de lo más a lo menos indicado, mezclando secciones, herramientas del video y
 * apps de Media. Hace falta una coincidencia clara (una palabra con la que alguien lo pediría).
 */
export function opcionesPara(pedido: string, max = 3): Opcion[] {
  candidatas ??= armar();
  // «No funciona» pide arreglar algo, no la sección «Qué funciona».
  const pedidas = [...bolsa(pedido.replace(/\bno (?:me )?(?:funciona|sirve|anda)n?\b/gi, "problemas"))];
  if (!pedidas.length) return [];
  const out: Opcion[] = [];
  for (const c of candidatas) {
    let puntos = 0;
    let fuertes = 0;
    for (const p of pedidas) {
      if (c.fuerte.has(p)) {
        puntos += c.titulo.has(p) ? 5 : 3;
        fuertes++;
      } else if (c.debil.has(p)) puntos += 1;
    }
    if (fuertes) out.push({ tipo: c.tipo, id: c.id, nombre: c.nombre, que: c.que, href: c.href, tarjeta: c.tarjeta, puntos });
  }
  for (const p of programasPara(pedido, 3)) {
    const seccion = APP_CON_SECCION.get(p.app);
    const ya = seccion && out.find((o) => o.id === seccion);
    // La app ya está como sección del menú: suma ahí en vez de repetirse.
    if (ya) {
      ya.puntos = Math.max(ya.puntos, p.puntos);
      continue;
    }
    const a = APPS_CRAFT.find((x) => x.app === p.app);
    // Lo que la app dice que hace en Media («Dibujar un logo») pesa como el nombre de una sección.
    const accion = a ? bolsa(a.accion) : new Set<string>();
    const extra = pedidas.some((x) => accion.has(x)) ? 2 : 0;
    out.push({ tipo: "app", id: p.app, nombre: p.nombre, que: a ? `${a.que} Se parece a ${a.comoA}.` : "", href: `/media/${p.app}`, tarjeta: p.app === "artcraft" ? "sí" : "no", puntos: p.puntos + extra });
  }
  // En empate, primero lo de Geeper (sección, después dentro del video) y luego las apps.
  const orden: Record<TipoOpcion, number> = { seccion: 0, video: 1, app: 2 };
  out.sort((a, b) => b.puntos - a.puntos || orden[a.tipo] - orden[b.tipo]);
  const mejor = out[0]?.puntos ?? 0;
  return out.filter((o) => o.puntos >= Math.max(3, mejor * 0.6)).slice(0, max);
}

/** Una línea por app de Media (las de Craft y ArtCraft), para el mapa que recibe una IA. */
export function textoApps(): string {
  return [
    "Apps de Media (programas completos que se abren desde «Apps»; guía oficial en craft.wiki):",
    ...APPS_CRAFT.map((a) => `- ${a.nombre}: ${a.accion}. ${a.que} Se parece a ${a.comoA}.${a.paraGeeper ? ` En Geeper: ${a.paraGeeper}` : ""}`),
    "- ArtCraft: crear imágenes, video, música o voces con IA desde un lienzo o una escena 3D (usa la tarjeta).",
  ].join("\n");
}

const RUTAS = Object.fromEntries(DESTINOS.map((d) => [d.id, d.ruta])) as Record<IdDestino, string>;

/**
 * El conocimiento de la plataforma para una IA: primero lo que más encaja con `pedido` (con la guía de la app
 * de Media si es una), después el mapa entero (secciones, herramientas del video y apps). `max` corta lo último.
 */
export function contextoPlataforma(o: { pedido?: string; max?: number; conGuia?: boolean } = {}): string {
  const max = o.max ?? 9000;
  const partes: string[] = [];
  const ops = o.pedido ? opcionesPara(o.pedido, 3) : [];
  if (ops.length) {
    partes.push("Lo que más encaja con el pedido (según el mapa de Geeper):");
    for (const op of ops) {
      const donde = op.tipo === "video" ? "dentro de un video abierto" : op.tipo === "app" ? `app de Media, ${op.href}` : op.href!;
      partes.push(`- ${op.nombre} (${donde}): ${op.que}`);
    }
    const app = ops.find((x) => x.tipo === "app");
    if (app && o.conGuia !== false) {
      const guia = guiaDe(app.id, { pedido: o.pedido, max: 1500 });
      if (guia) partes.push("", `Guía de ${app.nombre} (craft.wiki, en inglés):`, guia);
    }
    partes.push("");
  }
  partes.push(textoMapa(RUTAS), "", textoApps());
  const texto = partes.join("\n");
  return texto.length > max ? `${texto.slice(0, max - 1).trimEnd()}…` : texto;
}

/**
 * Para una IA que ya está en un lugar (un programa de Media, un programa conectado): las otras opciones de Geeper
 * que encajan con el pedido, una por línea, sin la de `excepto`. Null si no hay ninguna.
 */
export function otrasOpciones(pedido: string, excepto?: string): string | null {
  const ops = opcionesPara(pedido, 4).filter((o) => o.id !== excepto && o.href !== `/media/${excepto}`);
  if (!ops.length) return null;
  return ops
    .slice(0, 3)
    .map((o) => `- ${o.nombre} (${o.tipo === "video" ? "dentro de un video" : o.tipo === "app" ? "app de Media" : `sección ${o.href}`}): ${o.que}`)
    .join("\n");
}

const celda = (t: string) => t.replace(/\|/g, "/").replace(/\s+/g, " ").trim();
const fila = (p: ParteGeeper, donde: string) => `| ${p.nombre} | ${donde} | ${celda(p.que)} | ${celda(p.cuando)} | ${p.tarjeta}${p.tarda ? ` (${celda(p.tarda)})` : ""} |`;

/**
 * docs/PLATAFORMA.md: el mapa de Geeper para los agentes (Claude Code, Codex). Sale de aquí con
 * `pnpm plataforma:mapa`; una prueba avisa si quedó viejo.
 */
export function documentoPlataforma(): string {
  return [
    "# Geeper de un vistazo: qué usar para cada cosa",
    "",
    "<!-- Generado por `pnpm plataforma:mapa` desde src/lib/plataforma-mapa.ts y src/lib/craft-web.ts. No editar a mano. -->",
    "",
    "Es lo mismo que saben el chat del asistente, sus IAs y ShadyAI (`src/lib/conocimiento.ts`). Para elegir:",
    "1. ¿Se hace en una **sección**? 2. ¿O **dentro de un video** abierto? 3. ¿O con una **app de Media** (Craft)? 4. ¿O con",
    "un **programa conectado** (Programas, CLI-Anything)? Si hay opciones, prefiere lo que no usa la tarjeta de video y",
    "lo que reutiliza algo ya hecho (Biblioteca). Para cómo se usa cada app de Media: `docs/craft-wiki/README.md`;",
    "para hacer bien los flujos de ArtCraft (2D, 3D, imagen → objeto 3D): `docs/artcraft-tutoriales.md`.",
    "",
    "Tarjeta: «no» no la usa; «al crear», sólo al crear algo con IA; «sí», la usa (un trabajo a la vez, por la cola).",
    "",
    "## Secciones del menú",
    "",
    "| Sección | Ruta | Qué hace | Cuándo conviene | Tarjeta |",
    "| --- | --- | --- | --- | --- |",
    ...DESTINOS.map((d) => fila(MAPA[d.id], `\`${d.ruta}\``)),
    "",
    "## Dentro de un video (editor del proyecto)",
    "",
    "| Herramienta | Dónde | Qué hace | Cuándo conviene | Tarjeta |",
    "| --- | --- | --- | --- | --- |",
    ...DENTRO_DEL_VIDEO.map((h) => fila(h, "en el video")),
    "",
    "## Apps de Media",
    "",
    "| App | Para qué | Se parece a | Cómo se instala |",
    "| --- | --- | --- | --- |",
    ...APPS_CRAFT.map((a) => `| ${a.nombre} | ${celda(a.accion)}. ${celda(a.que)} | ${celda(a.comoA)} | ${a.compilar ? "se compila (Linux con Rust)" : a.nocturna ? "programa (compilación nocturna)" : a.soloEscritorio ? "programa de escritorio" : "versión web"} |`),
    "| ArtCraft | Crear imágenes, video, música o voces con IA | Adobe Firefly | programa (usa la tarjeta) |",
    "",
    "## Lo que el asistente hace por ti (manos)",
    "",
    "El chat del asistente no sólo dice dónde ir: estas acciones las hace él, desde cualquier página, después del «sí»",
    "de la persona (`src/lib/manos.ts`; las ejecuta `src/app/api/asistente/manos-servidor.ts` con las mismas rutas de la API que los",
    "botones). Se pueden encadenar: «crea un video sobre X, tradúcelo al inglés y publícalo en YouTube».",
    "",
    "| Acción | Id | Dónde vive | Qué hace | Tarjeta |",
    "| --- | --- | --- | --- | --- |",
    ...MANOS.map((m) => `| ${m.titulo} | \`${m.id}\` | ${m.destino === "video" ? "en el video" : MAPA[m.destino].nombre} | ${celda(m.que)} | ${m.tarjeta ? "sí" : "no"} |`),
    "",
  ].join("\n");
}
