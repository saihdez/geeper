/**
 * Lo que Geeper sabe de cada app Craft, sacado de craft.wiki (`pnpm craft-wiki` baja la wiki y rehace
 * `craft-wiki-indice.json`). Sirve para dos cosas, sin IA:
 *  - elegir el programa que conviene para lo que pide la persona (`programasPara`), y
 *  - dar la guía corta de un programa a una IA que lo va a explicar o manejar (`guiaDe`).
 *
 * Sólo en el servidor: el índice pesa ~340 KB. El texto completo está en docs/craft-wiki/ para los agentes.
 */
import { textoTutorialesArtcraft } from "./artcraft-tutoriales";
import indice from "./craft-wiki-indice.json";
import { normalizar, tokens } from "./chat-asistente";
import { APPS_CRAFT } from "./craft-web";

interface Seccion { titulo: string; resumen: string }
interface Pagina { ruta: string; archivo: string; titulo: string; resumen: string; secciones: Seccion[] }
export interface AppIndice { slug: string; nombre: string; categoria: string; lema: string; terceros: boolean; paginas: Pagina[] }

export const WIKI = indice as { fuente: string; licencia: string; bajado: string; apps: AppIndice[] };

/** En Geeper, ArtCraft Studio se llama `artcraft` (artcraft.ts); el resto usa el mismo id que la wiki. */
const ID_GEEPER: Record<string, string> = { "artcraft-studio": "artcraft" };
export const idGeeper = (slug: string) => ID_GEEPER[slug] ?? slug;

/**
 * Cómo lo pide alguien que no conoce los programas (en español y en inglés). La wiki está en inglés y habla
 * de funciones; esto une lo que la persona escribe con la app que lo hace.
 */
const PALABRAS: Record<string, string> = {
  "artcraft-studio": "imagen ia generar foto video ia inteligencia artificial crear imagen generar video 3d ia generate image ai video",
  photocraft: "foto fotos retocar retoque editar imagen capas mascara recortar fondo quitar fondo psd photoshop portada miniatura thumbnail photo retouch",
  vectorcraft: "logo marca logotipo icono iconos ilustracion vector vectorial svg dibujo trazar illustrator ai eps calcar logo icon vector",
  lightcraft: "color fotos revelar raw lightroom exposicion brillo luz biblioteca fotos catalogo ajustar color raw develop",
  designcraft: "folleto afiche poster revista maquetar maquetacion pagina libro catalogo imprimir indesign brochure flyer layout",
  figcraft: "pantalla pantallas app interfaz prototipo boceto web diseño figma mockup wireframe ui ux",
  texturecraft: "textura texturas pintar objeto 3d modelo pintar 3d substance painter texture paint",
  materialcraft: "material materiales nodos procedural 3d madera metal piedra substance designer material",
  stencilcraft: "cortar corte vinilo esténcil estencil laser plotter cricut silhouette pegatina calcomania sticker cut vinyl stencil",
  fontcraft: "fuente fuentes tipografia letra letras tipo de letra instalar fuente font fonts typeface",
  filmcraft: "editar video montaje cortar video linea de tiempo premiere davinci clips edicion a mano color video edit timeline",
  effectcraft: "animar texto animacion grafica efectos motion graphics after effects composicion titulos animados vfx efecto",
  anicraft: "dibujos animados animacion 2d caricatura cuadro a cuadro personaje animado flash animate cartoon",
  soundcraft: "audio grabar voz mezclar mezcla podcast sonido pistas limpiar audio audition reaper record mix daw",
  loopcraft: "musica beat ritmo bucle loop cancion base musical componer tambores bateria sintetizador fl studio beat song music",
  cadcraft: "plano planos cad dibujo tecnico autocad casa medidas arquitectura dwg dxf floor plan drafting",
  wordcraft: "documento escribir texto carta word informe redactar docx document letter",
  gridcraft: "hoja de calculo excel tabla cuentas numeros formulas grafico presupuesto spreadsheet",
  deckcraft: "presentacion diapositivas powerpoint keynote slides exponer deck",
  pdfcraft: "pdf firmar formulario unir pdf separar pdf acrobat anotar sign form",
  "craft-anything": "copiar web clonar sitio app juego codigo programa crear app pagina web reverse",
  solidcraft: "pieza 3d cad 3d imprimir 3d solidworks fusion parametrico mecanica 3d print part",
  mailcraft: "correo email agenda calendario contactos tareas outlook mail calendar",
  notecraft: "notas apuntes cuaderno libreta ideas onenote notes notebook",
};

/**
 * Raíz corta: «fotos» → «foto», «animación» y «animados» → «anima». Una letra más que en el chat: con cuatro,
 * «presentación» y «presupuesto» caen juntas y eso aquí cambia el programa.
 */
export const raiz = (p: string) => {
  const sin = p.replace(/s$/, "");
  return sin.length >= 6 ? sin.slice(0, 5) : sin.length === 5 ? sin.slice(0, 4) : sin;
};

interface Bolsa { fuerte: Set<string>; debil: Set<string> }
let bolsas: Map<string, Bolsa> | null = null;

function bolsaDe(a: AppIndice): Bolsa {
  const geeper = APPS_CRAFT.find((x) => x.app === idGeeper(a.slug));
  const fuerte = [a.nombre, a.lema, PALABRAS[a.slug] ?? "", geeper ? `${geeper.accion} ${geeper.que} ${geeper.comoA} ${geeper.paraGeeper ?? ""}` : ""].join(" ");
  // Los títulos de la wiki dicen qué se puede hacer en cada app («Trace an image», «Record audio»…).
  const debil = a.paginas.flatMap((p) => [p.titulo, ...p.secciones.map((s) => s.titulo)]).join(" ");
  return { fuerte: new Set(tokens(fuerte).map(raiz)), debil: new Set(tokens(debil).map(raiz)) };
}

export interface ProgramaSugerido {
  /** Id en Geeper (Media, `/media/<id>`). */
  app: string;
  slug: string;
  nombre: string;
  puntos: number;
}

/** Palabras que aparecen en casi todas las apps: no deciden cuál conviene. */
const COMUNES = new Set(
  ["app", "crear", "abrir", "guardar", "archivo", "exportar", "importar", "file", "open", "save", "proyecto", "project", "tool", "instalar",
    "install", "usar", "nuevo", "nueva", "new", "mismo"].map(raiz),
);

/**
 * Las apps que mejor sirven para lo que pide la persona, de la más a la menos indicada. Hace falta al menos
 * una coincidencia clara con lo que la app hace (no basta con una palabra suelta de un título de la wiki).
 */
export function programasPara(mensaje: string, max = 2): ProgramaSugerido[] {
  bolsas ??= new Map(WIKI.apps.map((a) => [a.slug, bolsaDe(a)]));
  const pedidas = [...new Set(tokens(mensaje).map(raiz))].filter((p) => !COMUNES.has(p));
  if (!pedidas.length) return [];
  const nombres = new Map(WIKI.apps.map((a) => [normalizar(a.nombre).replace(/\s+/g, ""), a.slug]));
  const nombrada = tokens(mensaje).map((p) => nombres.get(p)).find(Boolean);
  const out: ProgramaSugerido[] = [];
  for (const a of WIKI.apps) {
    if (a.categoria === "Guides") continue;
    const b = bolsas.get(a.slug)!;
    let puntos = 0;
    let fuertes = 0;
    for (const p of pedidas) {
      if (b.fuerte.has(p)) {
        puntos += 3;
        fuertes++;
      }
      else if (b.debil.has(p)) puntos += 1;
    }
    if (a.slug === nombrada) puntos += 10;
    if (fuertes > 0 || a.slug === nombrada) out.push({ app: idGeeper(a.slug), slug: a.slug, nombre: a.nombre, puntos });
  }
  out.sort((x, y) => y.puntos - x.puntos);
  // Sólo las que están cerca de la mejor: si una gana claro, se sugiere sola.
  const mejor = out[0]?.puntos ?? 0;
  return out.filter((x) => x.puntos >= Math.max(3, mejor * 0.6)).slice(0, max);
}

/**
 * La guía de una app para una IA: qué es, y de cada página (o de las que tienen que ver con `pedido`) sus
 * secciones con la primera frase. En inglés, como la wiki; la IA responde en el idioma de la persona.
 */
export function guiaDe(slugOId: string, o: { pedido?: string; max?: number } = {}): string | null {
  const a = WIKI.apps.find((x) => x.slug === slugOId || idGeeper(x.slug) === slugOId);
  if (!a) return null;
  const pedidas = new Set(tokens(o.pedido ?? "").map(raiz));
  const relevancia = (t: string) => tokens(t).map(raiz).filter((p) => pedidas.has(p)).length;
  // ArtCraft Studio suma sus tutoriales oficiales (artcraft-tutoriales.ts): hasta la mitad del espacio.
  const total = o.max ?? 6000;
  const tutoriales = a.slug === "artcraft-studio" ? textoTutorialesArtcraft(relevancia).slice(0, Math.floor(total / 2)) : "";
  const max = total - (tutoriales ? tutoriales.length + 2 : 0);
  const ov = a.paginas.find((p) => p.archivo === "overview.md");
  const lineas = [`${a.nombre} (${a.lema || a.categoria}). ${ov?.resumen ?? ""}`.trim()];
  if (ov?.secciones.length) lineas.push(...ov.secciones.map((s) => `- ${s.titulo}: ${s.resumen}`));
  const resto = a.paginas
    .filter((p) => p !== ov && !/^(install-update|troubleshooting)/.test(p.archivo))
    .map((p, i) => ({ p, r: relevancia(`${p.titulo} ${p.secciones.map((s) => s.titulo).join(" ")}`), i }))
    .sort((x, y) => y.r - x.r || x.i - y.i);
  for (const { p } of resto) {
    const bloque = [`\n## ${p.titulo}${p.resumen ? `: ${p.resumen}` : ""}`];
    const secciones = pedidas.size ? [...p.secciones].sort((x, y) => relevancia(`${y.titulo} ${y.resumen}`) - relevancia(`${x.titulo} ${x.resumen}`)) : p.secciones;
    for (const s of secciones) bloque.push(`- ${s.titulo}${s.resumen ? `: ${s.resumen}` : ""}`);
    if (lineas.join("\n").length + bloque.join("\n").length > max) {
      // Al menos el título de la página, para que la IA sepa que existe.
      if (lineas.join("\n").length + p.titulo.length + 10 < max) lineas.push(`\n## ${p.titulo}`);
      continue;
    }
    lineas.push(...bloque);
  }
  const guia = lineas.join("\n").slice(0, max);
  return tutoriales ? `${guia}\n\n${tutoriales}` : guia;
}
