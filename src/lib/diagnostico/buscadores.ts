/**
 * Si Google y los asistentes de IA (ChatGPT, Claude, Perplexity) pueden entrar a una página y leerla. Puro: recibe
 * lo que se bajó y decide. Sólo se miran los robots que deciden si apareces: GPTBot, ClaudeBot y Google-Extended
 * sirven para entrenar modelos, y bloquearlos no quita a nadie de las respuestas.
 */
import type { Revision, Veredicto } from "./tipos";

export interface HechosBuscadores {
  url: string;
  /** Lo que se lee con la página ya dibujada. */
  texto: string;
  /** El HTML como llega, antes de que corra nada; null si no se pudo bajar. */
  crudo: string | null;
  /** robots.txt: "" si no hay (todo permitido), null si no se pudo saber. */
  robots: string | null;
  /** Si tiene mapa del sitio; null si no se pudo saber. */
  mapa: boolean | null;
  /** «noindex» y parecidos, de la página o de su cabecera. */
  ordenes: string;
  /** La dirección que la página dice que es la suya. */
  canonica: string;
  /** Sus subtítulos (h2 y h3). */
  subtitulos: string[];
  fotos: { total: number; sinTexto: number };
  /** Cuántas páginas propias enlaza. */
  paginas: number;
}

const BUSCADORES = [["Googlebot", "Google"], ["Bingbot", "Bing"]] as const;
const ASISTENTES = [["OAI-SearchBot", "ChatGPT"], ["Claude-SearchBot", "Claude"], ["PerplexityBot", "Perplexity"]] as const;

/** ¿La regla de robots.txt cubre esta ruta? «*» vale por cualquier cosa y «$» marca el final. */
function cubre(regla: string, ruta: string): boolean {
  const cierra = regla.endsWith("$");
  const partes = (cierra ? regla.slice(0, -1) : regla).split("*");
  if (!ruta.startsWith(partes[0]!)) return false;
  let desde = partes[0]!.length;
  for (const p of partes.slice(1)) {
    const i = ruta.indexOf(p, desde);
    if (i < 0) return false;
    desde = i + p.length;
  }
  if (!cierra) return true;
  const ultima = partes.at(-1)!;
  return partes.length === 1 ? ruta === ultima : ruta.endsWith(ultima) && ruta.length - ultima.length >= desde - ultima.length;
}

/** ¿Puede entrar ese robot? Manda el grupo con su nombre (o «*») y, dentro, la regla más larga; en empate, permitir. */
export function puedeEntrar(robots: string, robot: string, ruta: string): boolean {
  const grupos = new Map<string, { permite: boolean; ruta: string }[]>();
  let nombres: string[] = [];
  let enReglas = false;
  for (const linea of robots.split(/\r\n?|\n/)) {
    const m = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*)/i.exec(linea);
    if (!m) continue;
    const valor = m[2]!.trim();
    if (m[1]!.toLowerCase() === "user-agent") {
      if (enReglas) nombres = [];
      enReglas = false;
      nombres.push(valor.toLowerCase());
      if (!grupos.has(valor.toLowerCase())) grupos.set(valor.toLowerCase(), []);
    } else {
      enReglas = true;
      if (valor) for (const n of nombres) grupos.get(n)!.push({ permite: m[1]!.toLowerCase() === "allow", ruta: valor });
    }
  }
  const reglas = (grupos.get(robot.toLowerCase()) ?? grupos.get("*") ?? []).filter((r) => cubre(r.ruta, ruta));
  const manda = reglas.sort((a, b) => b.ruta.length - a.ruta.length || Number(b.permite) - Number(a.permite))[0];
  return manda?.permite ?? true;
}

const palabras = (t: string) => new Set(t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[a-z0-9]{4,}/g) ?? []);

/** Qué parte de lo que se lee ya viene en el HTML (0 a 1); null con muy poco texto para saberlo. */
export function textoSinDibujar(crudo: string, texto: string): number | null {
  const vistas = [...palabras(texto)];
  if (vistas.length < 25) return null;
  const llegan = palabras(crudo
    .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&([a-z])(?:acute|tilde|uml|grave);/gi, "$1")
    .replace(/&#(\d{2,5});/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/&#x([\da-f]{2,4});/gi, (_, n: string) => String.fromCharCode(parseInt(n, 16))));
  return vistas.filter((p) => llegan.has(p)).length / vistas.length;
}

const host = (u: string) => new URL(u).host.replace(/^www\./, "");

export function revisarBuscadores(h: HechosBuscadores): Revision[] {
  const u = new URL(h.url);
  const ruta = u.pathname + u.search;
  const fuera = (lista: readonly (readonly [string, string])[]) => lista.filter(([robot]) => h.robots !== null && !puedeEntrar(h.robots, robot, ruta)).map(([, nombre]) => nombre);
  const oculta = /\b(noindex|none)\b/i.test(h.ordenes);
  const sinBuscador = fuera(BUSCADORES);
  const sinAsistente = fuera(ASISTENTES);
  const parte = h.crudo === null ? null : textoSinDibujar(h.crudo, h.texto);
  const escala = (x: number, bien: number, regular: number): Veredicto => (x >= bien ? "bien" : x >= regular ? "regular" : "mal");
  const otra = URL.canParse(h.canonica, h.url) ? new URL(h.canonica, h.url).href : h.url;
  const preguntas = h.subtitulos.filter((s) => /\?\s*$/.test(s));
  return [
    { id: "googleEntra", area: "encuentran", peso: 4, veredicto: oculta || sinBuscador.includes("Google") ? "mal" : h.robots === null ? "sinDatos" : sinBuscador.length ? "regular" : "bien", pruebas: oculta ? [h.ordenes] : sinBuscador },
    { id: "iaEntra", area: "encuentran", peso: 2, veredicto: h.robots === null ? "sinDatos" : !sinAsistente.length ? "bien" : sinAsistente.length < ASISTENTES.length ? "regular" : "mal", pruebas: sinAsistente },
    { id: "textoDirecto", area: "encuentran", peso: 3, veredicto: parte === null ? "sinDatos" : escala(parte, 0.6, 0.3), valores: { p: Math.round((parte ?? 0) * 100) } },
    { id: "direccionPropia", area: "encuentran", peso: 2, veredicto: host(otra) === host(h.url) ? "bien" : "mal", pruebas: host(otra) === host(h.url) ? [] : [otra] },
    { id: "mapaSitio", area: "encuentran", peso: 1, veredicto: h.mapa ? "bien" : h.mapa === null || h.paginas < 5 ? "sinDatos" : "mal" },
    { id: "respondePreguntas", area: "encuentran", peso: 1, veredicto: preguntas.length >= 2 ? "bien" : "regular", pruebas: preguntas.slice(0, 2) },
    { id: "fotosConTexto", area: "encuentran", peso: 1, veredicto: !h.fotos.total ? "sinDatos" : escala(1 - h.fotos.sinTexto / h.fotos.total, 0.8, 0.5), valores: { n: h.fotos.sinTexto, total: h.fotos.total } },
  ];
}
