/**
 * «Clientes posibles»: negocios de una zona a los que se les puede ofrecer algo, con el motivo a la vista y un
 * mensaje de partida. Los datos salen de OpenStreetMap (público y gratis) y de mirar la portada de cada web. Geeper
 * nunca escribe a nadie: la persona revisa el mensaje y lo manda ella. Puro: la red y el disco, en servicios/clientes.ts.
 */
import { z } from "zod";

/** Qué se busca en el mapa para cada tipo de negocio. Los nombres están en mensajes/<idioma>/clientes.json («giros»). */
export const GIROS = {
  belleza: ['"shop"~"^(hairdresser|beauty)$"'],
  restaurantes: ['"amenity"~"^(restaurant|fast_food)$"'],
  cafes: ['"amenity"="cafe"', '"shop"~"^(bakery|pastry)$"'],
  abarrotes: ['"shop"~"^(convenience|supermarket|greengrocer|butcher)$"'],
  ferreterias: ['"shop"~"^(hardware|doityourself|paint)$"'],
  ropa: ['"shop"~"^(clothes|shoes|jewelry|boutique)$"'],
  salud: ['"amenity"~"^(clinic|doctors|dentist)$"'],
  mascotas: ['"amenity"="veterinary"', '"shop"="pet"'],
  gimnasios: ['"leisure"~"^(fitness_centre|sports_centre)$"'],
  hoteles: ['"tourism"~"^(hotel|guest_house|hostel)$"'],
  talleres: ['"shop"~"^(car_repair|tyres|motorcycle_repair)$"'],
  profesionales: ['"office"~"^(lawyer|accountant|estate_agent|architect)$"'],
  envios: ['"office"~"^(logistics|courier)$"', '"amenity"="post_office"'],
} as const;
export type Giro = keyof typeof GIROS;
export const IDS_GIRO = Object.keys(GIROS) as [Giro, ...Giro[]];

export const MOTIVOS = ["webNoAbre", "sinWeb", "noCelular", "sinContacto", "sinCandado"] as const;
export type MotivoCliente = (typeof MOTIVOS)[number];
export const ESTADOS = ["nuevo", "escrito", "interesado", "no"] as const;
export type EstadoCliente = (typeof ESTADOS)[number];

export const ClientePosible = z.object({
  /** El de OpenStreetMap: «node/123». */
  id: z.string().regex(/^(node|way|relation)\/\d+$/),
  nombre: z.string().max(160),
  giro: z.enum(IDS_GIRO),
  zona: z.string().max(120),
  /** Dos letras; para completar el teléfono. */
  pais: z.string().max(2),
  telefono: z.string().max(40).optional(),
  web: z.string().max(500).optional(),
  direccion: z.string().max(200).optional(),
  motivos: z.array(z.enum(MOTIVOS)),
  estado: z.enum(ESTADOS),
  /** El mensaje que dejó la persona. */
  mensaje: z.string().max(2000).optional(),
  encontrado: z.string(),
});
export type ClientePosible = z.infer<typeof ClientePosible>;

export const PedidoBusqueda = z.object({ giro: z.enum(IDS_GIRO), zona: z.string().trim().min(3, "Escribe la ciudad o el barrio.").max(120) });
export const CambioCliente = ClientePosible.pick({ id: true, estado: true, mensaje: true }).partial({ estado: true, mensaje: true });

export interface ElementoMapa { type: string; id: number; tags?: Record<string, string> }
export interface Lugar { lat: number; lon: number; radio: number; pais: string }

/** Lo que se le pregunta al mapa. Ningún texto de la persona entra aquí: sólo números y las listas de arriba. */
export function preguntaMapa(giro: Giro, l: Pick<Lugar, "lat" | "lon" | "radio">): string {
  const cerca = `(around:${Math.round(l.radio)},${l.lat.toFixed(5)},${l.lon.toFixed(5)})`;
  return `[out:json][timeout:25];(${GIROS[giro].map((f) => `nwr[${f}]["name"]${cerca};`).join("")});out tags 400;`;
}

const primero = (t: Record<string, string>, ...claves: string[]) => claves.map((k) => t[k]?.split(";")[0]?.trim()).find(Boolean);

/** Un negocio del mapa; null si es una cadena (allí no decide nadie del local) o no trae cómo ubicarlo ni contactarlo. */
export function deMapa(e: ElementoMapa, de: { giro: Giro; zona: string; pais: string }, ahora: string): ClientePosible | null {
  const t = e.tags ?? {};
  if (!t.name || t.brand || t["brand:wikidata"] || t["disused:shop"]) return null;
  const crudo = primero(t, "website", "contact:website", "url");
  const web = crudo && (/^https?:\/\//i.test(crudo) ? crudo : `https://${crudo}`);
  const direccion = [[t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" "), t["addr:suburb"], t["addr:city"]].filter(Boolean).join(", ");
  const telefono = primero(t, "contact:whatsapp", "contact:mobile", "mobile", "phone", "contact:phone");
  const r = ClientePosible.safeParse({
    id: `${e.type}/${e.id}`, nombre: t.name.trim(), ...de, telefono, web: web && URL.canParse(web) ? web : undefined, direccion: direccion || undefined,
    motivos: web ? [] : ["sinWeb"], estado: "nuevo", encontrado: ahora,
  });
  return r.success ? r.data : null;
}

/** Qué le falla a su portada, sólo con lo que se puede afirmar mirando el HTML. */
export function motivosDeWeb(url: string, html: string): MotivoCliente[] {
  const texto = html.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1\s*>/gi, " ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  // Una página que se dibuja sola en el navegador llega casi vacía: ahí no se puede decir que falte un botón.
  const leida = texto.length > 600;
  const contacto = /href=["']?(tel:|mailto:|https?:\/\/(wa\.me|api\.whatsapp\.com|(www\.)?m\.me))|<form\b|<textarea\b/i.test(html);
  return [
    ...(!/<meta[^>]+name=["']?viewport/i.test(html) && leida ? ["noCelular" as const] : []),
    ...(leida && !contacto ? ["sinContacto" as const] : []),
    ...(url.startsWith("http:") ? ["sinCandado" as const] : []),
  ];
}

const PESO: Record<MotivoCliente, number> = { webNoAbre: 5, sinWeb: 4, noCelular: 3, sinContacto: 3, sinCandado: 2 };
/** Primero a quien se le puede escribir y tiene un motivo claro. */
export const ordenar = (lista: ClientePosible[]): ClientePosible[] => {
  const puntos = (c: ClientePosible) => (c.telefono ? 10 : 0) + Math.max(0, ...c.motivos.map((m) => PESO[m])) + (c.direccion ? 1 : 0);
  return [...lista].sort((a, b) => puntos(b) - puntos(a) || a.nombre.localeCompare(b.nombre));
};

/** Suma lo encontrado a lo que ya había: de quien ya se sabe algo se conserva en qué quedó, y nadie sale dos veces. */
export function sumar(antes: ClientePosible[], nuevos: ClientePosible[]): { lista: ClientePosible[]; sumados: number } {
  const clave = (c: ClientePosible) => `${c.nombre.toLowerCase()}|${c.telefono ?? c.direccion ?? c.id}`;
  const ids = new Set(antes.map((c) => c.id));
  const claves = new Set(antes.map(clave));
  const frescos = nuevos.filter((c) => !ids.has(c.id) && !claves.has(clave(c)) && !!claves.add(clave(c)));
  const porId = new Map(nuevos.map((c) => [c.id, c]));
  const alDia = antes.map((c) => { const n = porId.get(c.id); return n ? { ...n, estado: c.estado, mensaje: c.mensaje, encontrado: c.encontrado } : c; });
  return { lista: [...alDia, ...frescos], sumados: frescos.length };
}

/** Prefijo del país y cuántas cifras tiene un número local. */
export const PAISES: Record<string, [string, number]> = {
  cr: ["506", 8], do: ["1", 10], mx: ["52", 10], gt: ["502", 8], sv: ["503", 8], hn: ["504", 8], ni: ["505", 8], pa: ["507", 8], co: ["57", 10],
  pe: ["51", 9], cl: ["56", 9], uy: ["598", 8], py: ["595", 9], bo: ["591", 8], ve: ["58", 10], es: ["34", 9], us: ["1", 10], pr: ["1", 10],
};

/** El número con su prefijo, sólo cifras; null si no se puede saber cuál es. */
export function numeroCompleto(telefono: string, pais: string): string | null {
  const uno = telefono.split(/[;,/]/)[0]!.trim();
  const cifras = uno.replace(/\D/g, "").replace(/^00/, "");
  if (uno.startsWith("+") || uno.startsWith("00")) return cifras.length >= 9 && cifras.length <= 15 ? cifras : null;
  const [prefijo, largo] = PAISES[pais] ?? [];
  if (!prefijo || !largo) return null;
  if (cifras.length === largo) return prefijo + cifras;
  return cifras.length === prefijo.length + largo && cifras.startsWith(prefijo) ? cifras : null;
}

/** En Costa Rica un fijo se reconoce por cómo empieza, y casi nunca tiene WhatsApp. En los demás países no se adivina. */
export const pareceFijo = (numero: string) => /^506[24]/.test(numero);

const FRASES: Record<MotivoCliente, (c: ClientePosible) => string> = {
  webNoAbre: (c) => `Quise entrar a su página (${new URL(c.web!).host}) y no abrió.`,
  sinWeb: () => "Los vi en el mapa, pero no encontré ahí su página web.",
  noCelular: () => "Vi su página desde el teléfono y no se acomoda a la pantalla.",
  sinContacto: () => "Entré a su página y no encontré un botón para escribirles o llamarlos.",
  sinCandado: () => "Vi que el navegador marca su página como «no segura».",
};

/** Un mensaje de partida: quién escribe, qué vio, qué ofrece y una sola pregunta. Sin prometer ni inventar nada. */
export function mensajeInicial(c: ClientePosible, yo: { nombre: string; ofrece: string }): string {
  const motivo = MOTIVOS.find((m) => c.motivos.includes(m));
  const ofrece = yo.ofrece.trim().replace(/[.\s]+$/, "");
  return [
    `Hola, ${c.nombre}. ${yo.nombre ? `Les escribo de ${yo.nombre}.` : "Les escribo por su negocio."}`,
    motivo ? FRASES[motivo](c) : `Vi su negocio en ${c.zona}.`,
    ...(ofrece ? [`Lo que hacemos: ${ofrece}.`] : []),
    "¿Les interesa que les cuente cómo les serviría? Si no, díganme y no les escribo más.",
  ].join(" ");
}
