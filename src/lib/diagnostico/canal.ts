/**
 * Revisa un canal de YouTube con lo que cualquiera puede ver (yt-dlp, sin cuenta ni clave). Un video no se juzga
 * por sus vistas sino contra lo normal de su propio canal. Puro.
 */
import type { Revision, Veredicto, VideoCanal } from "./tipos";

export interface VideoCrudo {
  id: string;
  titulo: string;
  segundos: number;
  vistas: number;
  fecha: string;
  capitulos: number;
  descripcion: string;
  /** La curva pública de «lo más visto»: relativa, no es cuánta gente se queda. */
  curva: number[] | null;
  /** Lo primero que se dice, si tiene subtítulos. */
  inicio?: string;
}

export interface CanalCrudo {
  descripcion: string;
  suscriptores: number | null;
  /** null: no se pudo mirar. */
  listas: boolean | null;
  /** Del más nuevo al más viejo. */
  videos: VideoCrudo[];
}

const DIA = 86_400_000;
const MADUROS = 548;
const dias = (a: string, b: number) => (b - Date.parse(a)) / DIA;

/**
 * Lo normal del canal: la mediana de los que ya maduraron (28 días a 18 meses), sin los dos más nuevos. Con pocos,
 * cualquiera de más de una semana. Con menos de 3 no hay con qué comparar.
 */
export function normalDelCanal(videos: Pick<VideoCrudo, "fecha" | "vistas">[], ahora: number): { mediana: number | null; comparados: number } {
  const orden = [...videos].sort((a, b) => b.fecha.localeCompare(a.fecha));
  let muestra = orden.slice(2).filter((v) => dias(v.fecha, ahora) >= 28 && dias(v.fecha, ahora) <= MADUROS);
  if (muestra.length < 5) muestra = orden.filter((v) => dias(v.fecha, ahora) >= 7);
  if (muestra.length < 3) return { mediana: null, comparados: muestra.length };
  const v = muestra.map((x) => x.vistas).sort((a, b) => a - b);
  const m = v.length >> 1;
  return { mediana: v.length % 2 ? v[m]! : Math.round((v[m - 1]! + v[m]!) / 2), comparados: v.length };
}

/** Los de hace más de 18 meses llevan años sumando vistas: no se comparan con lo normal de hoy. */
export function conVeces(videos: VideoCrudo[], mediana: number | null, ahora: number): VideoCanal[] {
  return videos.map(({ id, titulo, segundos, vistas, fecha }) => ({ id, titulo, segundos, vistas, fecha, veces: mediana && dias(fecha, ahora) <= MADUROS ? Math.round((vistas / mediana) * 10) / 10 : null }));
}

const SALUDO = /^(?:\W|\[[^\]]*\]|m[uú]sica)*(hola|buen[oa]s|qu[eé] tal|bienvenid|hey|hello|hi|welcome|what'?s up)\b/i;
const CURIOSIDAD = /[?¿]|\d|\b(c[oó]mo|por ?qu[eé]|sin|nunca|error(es)?|secreto|mejor|peor|antes de|how|why|without|never|mistakes?|best|worst|before)(?!\p{L})/iu;
const REDES = /(youtube\.com|youtu\.be|instagram\.com|tiktok\.com|facebook\.com|fb\.com|twitter\.com|\bx\.com|threads\.(net|com)|discord\.(gg|com)|twitch\.tv|spotify\.com)/i;
const enlacesPropios = (t: string) => (t.match(/(?:https?:\/\/|www\.)[^\s)]+/gi) ?? []).filter((u) => !REDES.test(u));

/** bien / regular / mal según qué parte de `n` cumple. */
const parte = (cumplen: number, n: number, bien = 0.7, regular = 0.4): Veredicto => (!n ? "sinDatos" : cumplen / n >= bien ? "bien" : cumplen / n >= regular ? "regular" : "mal");

/** Cuánto baja la curva justo después del comienzo (0 a 1), y si lo más visto está al final. */
export function leerCurva(c: number[]): { caida: number; alFinal: boolean } {
  const prom = (a: number[]) => a.reduce((n, x) => n + x, 0) / (a.length || 1);
  const en = (p: number) => Math.floor(c.length * p);
  const final = Math.max(...c.slice(en(0.8)));
  return { caida: Math.max(0, c[0]! - prom(c.slice(en(0.03), Math.max(en(0.08), en(0.03) + 1)))), alFinal: final >= 0.6 && final > 1.5 * prom(c.slice(en(0.2), en(0.8))) };
}

function reparten(v: VideoCrudo[], ahora: number): Revision[] {
  const fechas = [ahora, ...v.map((x) => Date.parse(x.fecha))];
  const hueco = Math.round(Math.max(0, ...fechas.slice(1).map((f, i) => (fechas[i]! - f) / DIA)));
  const largos = v.filter((x) => x.segundos >= 480);
  const conCapitulos = largos.filter((x) => x.capitulos >= 3).length;
  const inicios = v.map((x) => x.descripcion.trim().slice(0, 100).toLowerCase()).filter(Boolean);
  const repetidas = Math.max(0, ...inicios.map((d) => inicios.filter((e) => e === d).length));
  const muchosHashtags = v.filter((x) => (x.descripcion.match(/#[\p{L}\p{N}_]+/gu) ?? []).length > 60);
  return [
    { id: "ritmo", area: "reparten", peso: 3, veredicto: !v.length ? "sinDatos" : hueco <= 10 ? "bien" : hueco <= 21 ? "regular" : "mal", valores: { n: hueco } },
    { id: "descripcionPropia", area: "reparten", peso: 2, veredicto: inicios.length < 3 ? "sinDatos" : repetidas <= 1 ? "bien" : repetidas < inicios.length / 2 ? "regular" : "mal", valores: { n: repetidas, total: inicios.length } },
    { id: "capitulos", area: "reparten", peso: 2, veredicto: parte(conCapitulos, largos.length), valores: { n: conCapitulos, total: largos.length } },
    { id: "hashtags", area: "reparten", peso: 1, veredicto: !v.length ? "sinDatos" : muchosHashtags.length ? "mal" : "bien", pruebas: muchosHashtags.slice(0, 2).map((x) => x.titulo) },
  ];
}

function clic(v: VideoCrudo[]): Revision[] {
  const cortos = v.filter((x) => x.titulo.length <= 70).length;
  const curiosos = v.filter((x) => CURIOSIDAD.test(x.titulo)).length;
  const gritan = v.filter((x) => { const l = x.titulo.replace(/[^\p{L}]/gu, ""); return l.length > 8 && l.replace(/[^\p{Lu}]/gu, "").length / l.length > 0.6; });
  return [
    { id: "titulosLargos", area: "clic", peso: 3, veredicto: parte(cortos, v.length), valores: { n: v.length - cortos, total: v.length }, pruebas: v.filter((x) => x.titulo.length > 70).slice(0, 3).map((x) => x.titulo) },
    { id: "titulosCuriosos", area: "clic", peso: 3, veredicto: parte(curiosos, v.length, 0.6, 0.3), valores: { n: curiosos, total: v.length }, pruebas: v.filter((x) => !CURIOSIDAD.test(x.titulo)).slice(0, 3).map((x) => x.titulo) },
    { id: "titulosGritan", area: "clic", peso: 1, veredicto: !v.length ? "sinDatos" : !gritan.length ? "bien" : gritan.length < v.length / 2 ? "regular" : "mal", valores: { n: gritan.length }, pruebas: gritan.slice(0, 2).map((x) => x.titulo) },
  ];
}

function quedan(v: VideoCrudo[]): Revision[] {
  const dichos = v.filter((x) => x.inicio);
  const saludan = dichos.filter((x) => SALUDO.test(x.inicio!));
  const curvas = v.filter((x) => (x.curva?.length ?? 0) >= 20).map((x) => ({ x, ...leerCurva(x.curva!) }));
  const caida = curvas.length ? curvas.reduce((n, k) => n + k.caida, 0) / curvas.length : 0;
  const alFinal = curvas.filter((k) => k.alFinal);
  return [
    { id: "saludo", area: "quedan", peso: 3, veredicto: !dichos.length ? "sinDatos" : !saludan.length ? "bien" : saludan.length < dichos.length ? "regular" : "mal", valores: { n: saludan.length, total: dichos.length }, pruebas: (saludan.length ? saludan : dichos).slice(0, 2).map((x) => x.inicio!.slice(0, 140)) },
    { id: "arranque", area: "quedan", peso: 3, veredicto: !curvas.length ? "sinDatos" : caida <= 0.4 ? "bien" : caida <= 0.65 ? "regular" : "mal", valores: { n: Math.round(caida * 100) } },
    { id: "alFinal", area: "quedan", peso: 2, veredicto: !curvas.length ? "sinDatos" : !alFinal.length ? "bien" : alFinal.length * 2 < curvas.length ? "regular" : "mal", valores: { n: alFinal.length }, pruebas: alFinal.slice(0, 2).map((k) => k.x.titulo) },
  ];
}

function vuelven(c: CanalCrudo, v: VideoCrudo[]): Revision[] {
  const propios = [c.descripcion, ...v.map((x) => x.descripcion)].flatMap(enlacesPropios);
  return [
    { id: "listas", area: "vuelven", peso: 2, veredicto: c.listas === null ? "sinDatos" : c.listas ? "bien" : "mal" },
    { id: "enlacePropio", area: "vuelven", peso: 3, veredicto: propios.length ? "bien" : "mal", pruebas: propios.slice(0, 1) },
    { id: "presentacion", area: "vuelven", peso: 2, veredicto: !c.descripcion.trim() ? "mal" : c.descripcion.trim().length >= 80 ? "bien" : "regular", pruebas: [c.descripcion.trim().slice(0, 160)].filter(Boolean) },
  ];
}

export function revisarCanal(c: CanalCrudo, ahora: number): Revision[] {
  const v = [...c.videos].sort((a, b) => b.fecha.localeCompare(a.fecha));
  return [...reparten(v, ahora), ...clic(v), ...quedan(v), ...vuelven(c, v)];
}
