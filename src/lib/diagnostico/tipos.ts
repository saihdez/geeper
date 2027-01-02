/**
 * «Diagnóstico»: qué le falla a una web, una tienda, un canal o un perfil, con pruebas. Lo que comparten las
 * cuatro revisiones y la nota. Puro y sin zod: lo usa también la pantalla. Los textos de cada revisión están en
 * mensajes/<idioma>/diagnostico.json («revisiones.<id>»).
 */
export const TIPOS = ["web", "tienda", "canal", "perfil"] as const;
export type TipoDiagnostico = (typeof TIPOS)[number];

/** «sinDatos»: no se pudo comprobar. No puntúa ni se estima: su peso se reparte entre lo demás. */
export type Veredicto = "bien" | "regular" | "mal" | "sinDatos";

/** Las áreas de cada tipo, en el orden en que alguien las recorre, con su peso. */
export const AREAS = {
  web: { encuentran: 15, carga: 15, entienden: 25, confian: 20, contactan: 25 },
  tienda: { encuentran: 10, carga: 15, entienden: 15, confian: 15, compran: 30, contactan: 15 },
  canal: { reparten: 25, clic: 25, quedan: 25, vuelven: 25 },
  perfil: { encuentran: 25, entienden: 25, creen: 25, contratan: 25 },
} as const satisfies Record<TipoDiagnostico, Record<string, number>>;
export type IdArea = { [T in TipoDiagnostico]: keyof (typeof AREAS)[T] }[TipoDiagnostico];

export interface Revision {
  id: string;
  area: IdArea;
  /** Cuánto pesa dentro de su área. */
  peso: number;
  veredicto: Veredicto;
  /** Para completar su texto («{n} de {total}»). */
  valores?: Record<string, string | number>;
  /** Lo que se leyó, tal cual. */
  pruebas?: string[];
}

export interface NotaArea {
  id: IdArea;
  /** 0 a 100; null si nada de esa área se pudo comprobar. */
  nota: number | null;
}

export interface Resultado {
  nota: number | null;
  areas: NotaArea[];
  /** La primera área que está floja: por ahí se empieza, porque estropea las que siguen. null si todo va bien. */
  primero: IdArea | null;
}

const PUNTOS = { bien: 1, regular: 0.5, mal: 0 } as const;
const FLOJA = 60;

/** Media con pesos; null si no hay nada que promediar. */
function media(x: { valor: number; peso: number }[]): number | null {
  const total = x.reduce((n, i) => n + i.peso, 0);
  return total ? x.reduce((n, i) => n + i.valor * i.peso, 0) / total : null;
}

export function calificar(tipo: TipoDiagnostico, revisiones: Revision[]): Resultado {
  const pesos = Object.entries(AREAS[tipo]) as [IdArea, number][];
  const areas = pesos.map(([id]) => {
    const n = media(revisiones.flatMap((r) => (r.area === id && r.veredicto !== "sinDatos" ? [{ valor: PUNTOS[r.veredicto] * 100, peso: r.peso }] : [])));
    return { id, nota: n === null ? null : Math.round(n) };
  });
  const nota = media(areas.flatMap((a, i) => (a.nota === null ? [] : [{ valor: a.nota, peso: pesos[i]![1] }])));
  return { nota: nota === null ? null : Math.round(nota), areas, primero: areas.find((a) => a.nota !== null && a.nota < FLOJA)?.id ?? null };
}

export type Banda = "critico" | "flojo" | "aceptable" | "bueno";
export const bandaDe = (nota: number): Banda => (nota < 40 ? "critico" : nota < FLOJA ? "flojo" : nota < 80 ? "aceptable" : "bueno");

/** Lo que hay que arreglar, lo más importante primero: el área floja de más arriba y, dentro, lo que más pesa. */
export function porArreglar(tipo: TipoDiagnostico, revisiones: Revision[], primero: IdArea | null): Revision[] {
  const pesos = AREAS[tipo] as Partial<Record<IdArea, number>>;
  const peso = (r: Revision) => (r.area === primero ? 1000 : 0) + (pesos[r.area] ?? 0) * r.peso * (r.veredicto === "mal" ? 2 : 1);
  return revisiones.filter((r) => r.veredicto === "mal" || r.veredicto === "regular").sort((a, b) => peso(b) - peso(a));
}

export interface VideoCanal {
  id: string;
  titulo: string;
  segundos: number;
  vistas: number;
  /** AAAA-MM-DD */
  fecha: string;
  /** Cuántas veces lo normal del canal; null si aún no se puede comparar. */
  veces: number | null;
  /** Ruta de su miniatura dentro de los datos. */
  miniatura?: string;
}

export interface Ideas {
  reescrituras: { antes: string; despues: string; porque: string }[];
  videos: { titulo: string; gancho: string; porque: string }[];
}

/** Por qué no salió (la pantalla lo explica con sus palabras). */
export type Fallo = "noAbre" | "sinVideos" | "tardo";

export interface Diagnostico {
  id: string;
  tipo: TipoDiagnostico;
  enlace: string;
  negocioId: string | null;
  creado: string;
  estado: "corriendo" | "listo" | "fallido";
  fallo?: Fallo;
  nombre: string;
  revisiones: Revision[];
  resultado: Resultado;
  /** Foto de cómo se ve en un teléfono (ruta dentro de los datos). */
  foto?: string;
  /** Con qué está hecha y qué herramientas usa. */
  hecha?: string[];
  canal?: { suscriptores: number | null; mediana: number | null; comparados: number; videos: VideoCanal[] };
  /** Los tres números de un perfil, en cadena. */
  cadena?: { alcance: number; visitas: number; clics: number };
  /** Textos suyos, para proponer mejoras. */
  textos: string[];
  ideas?: Ideas;
  /** Lo hizo la revisión semanal, no la persona. */
  solo?: boolean;
}

/** Lo que estaba bien la vez anterior y ahora está mal. */
export function empeoro(d: Diagnostico, anterior: Diagnostico | undefined): Revision[] {
  const bien = new Set(anterior?.revisiones.flatMap((r) => (r.veredicto === "bien" ? [r.id] : [])));
  return d.revisiones.filter((r) => r.veredicto === "mal" && bien.has(r.id));
}

/** El anterior de la misma página o canal, con la lista del más nuevo al más viejo. */
export const anteriorDe = (d: Diagnostico, lista: Diagnostico[]): Diagnostico | undefined =>
  lista.find((x) => x.estado === "listo" && x.tipo === d.tipo && x.creado < d.creado && claveDe(x.enlace) === claveDe(d.enlace));

export const SEMANA_MS = 7 * 86_400_000;
/** Las páginas de los negocios que toca revisar: las que llevan una semana sin que nadie las mire. Cada una, una vez. */
export function paginasQueTocan(negocios: { id: string; enlace: string }[], hechos: Pick<Diagnostico, "enlace" | "creado">[], ahora: number): { id: string; enlace: string }[] {
  const vistas = new Set(hechos.filter((d) => ahora - Date.parse(d.creado) < SEMANA_MS).map((d) => claveDe(d.enlace)));
  return negocios.filter((n) => {
    const clave = claveDe(n.enlace);
    if (tipoDeEnlace(n.enlace)?.tipo !== "web" || /^(wa\.me|api\.whatsapp\.com|linktr\.ee)\b/.test(clave) || vistas.has(clave)) return false;
    vistas.add(clave);
    return true;
  });
}

/** Quita «https://», «www.», la barra final y lo de seguimiento: la misma página siempre da la misma clave. */
export function claveDe(enlace: string): string {
  return enlace.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^(www|m)\./, "").replace(/[?#].*$/, "").replace(/\/+$/, "");
}

const REDES: Record<string, string> = { "instagram.com": "Instagram", "tiktok.com": "TikTok", "facebook.com": "Facebook", "linkedin.com": "LinkedIn", "x.com": "X", "twitter.com": "X", "threads.net": "Threads", "threads.com": "Threads" };

/** De qué es un enlace por su dirección: de un canal, de un perfil (`red`) o de una página. null mientras no parezca un enlace. */
export function tipoDeEnlace(texto: string): { tipo: "canal" | "perfil" | "web"; red?: string } | null {
  const clave = claveDe(texto);
  const host = clave.split("/")[0]!;
  if (/^@[\w.-]{2,}$/.test(clave)) return { tipo: "canal" };
  if (!/^[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+(:\d+)?$/u.test(host)) return null;
  if (host === "youtube.com" || host === "youtu.be") return { tipo: "canal" };
  const red = REDES[host];
  return red ? { tipo: "perfil", red } : { tipo: "web" };
}

/** Horas al mes y lo que cuestan las tareas que se hacen a mano (4,3 semanas por mes, hacia abajo). */
export function costoAMano(horasSemana: number, costoHora: number): { horas: number; dinero: number } {
  const horas = Math.floor(horasSemana * 4.3);
  return { horas, dinero: Math.floor(horas * costoHora) };
}

/** De cada 1000 visitas, cuántas compran y cuánto suma una más. Sólo cuentas con los números de la persona. */
export function cuentasTienda(visitas: number, pedidos: number, ticket: number): { porMil: number; ventas: number; unaMas: number } | null {
  if (!(visitas > 0) || !(ticket > 0) || pedidos < 0 || pedidos > visitas) return null;
  return { porMil: Math.round((pedidos / visitas) * 10_000) / 10, ventas: Math.round(pedidos * ticket), unaMas: Math.floor((visitas / 1000) * ticket) };
}
