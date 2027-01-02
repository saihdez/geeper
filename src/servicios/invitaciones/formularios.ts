/**
 * «Pedir los datos con Google Forms»: Geeper crea en la cuenta de Google de la persona un formulario con
 * las preguntas de la invitación, ella le manda el enlace a su cliente y, cuando el cliente responde,
 * Geeper arma (o actualiza) la invitación con esas respuestas.
 *
 * Cada pedido vive en `<GEEPER_DATA>/invitaciones-formularios/<id>.json`, con el id de cada pregunta en
 * Google: así una respuesta se lee por pregunta y no por título (el cliente o la persona pueden cambiar
 * los textos del formulario en Google sin romper nada).
 */
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { escribirAtomico } from "@/lib/archivos";
import { dirDatos } from "@/lib/rutas";
import { TIPOS_INFO } from "@/lib/invitaciones/catalogo";
import { coloresDeTexto } from "@/lib/invitaciones/colores";
import { guardarInvitacion, leerInvitacion } from "@/lib/invitaciones/construir";
import { NOMBRES_EFECTO } from "@/lib/invitaciones/efecto-sobre";
import { EFECTOS_SOBRE, Entrada, TIPOS, Tipo, zonaValida, type Invitacion } from "@/lib/invitaciones/esquema";
import { forms } from "./google";
import { cronogramaDeTexto } from "@/lib/invitaciones/cronograma";
import { temaPorPalabras } from "@/lib/invitaciones/tema";
import { nombreDeZona, opcionesDeZona } from "@/lib/invitaciones/zonas";

export const dirFormularios = () => path.join(dirDatos(), "invitaciones-formularios");
const ID = /^f-[0-9a-f]{12}$/;

/** Las preguntas, en orden. `campo` es la clave estable con la que se lee la respuesta. */
type Clase = "corta" | "larga" | "fecha" | "hora" | "tipo" | "zona" | "efecto";
interface Pregunta {
  campo: string;
  titulo: string;
  ayuda?: string;
  clase: Clase;
  obligatoria?: boolean;
}

/** La pregunta con la que empieza cada página del formulario, después de la primera, y su título. */
const PAGINAS: Record<string, string> = {
  lugar: "El lugar y el itinerario",
  idea: "El diseño y la música",
  mensaje: "Los textos y la vestimenta",
  whatsapp: "La confirmación",
};

export const PREGUNTAS: Pregunta[] = [
  { campo: "tipo", titulo: "¿Qué se celebra?", clase: "tipo", obligatoria: true },
  { campo: "nombres", titulo: "¿De quién es la fiesta?", ayuda: "Como quieres que aparezca en grande. Por ejemplo: Ana & Luis, o Sofía.", clase: "corta", obligatoria: true },
  { campo: "titulo", titulo: "Título de la invitación (opcional)", ayuda: "Por ejemplo: «Nuestra boda» o «Mis XV años». Si lo dejas vacío, ponemos uno.", clase: "corta" },
  { campo: "fecha", titulo: "Fecha del evento", clase: "fecha", obligatoria: true },
  { campo: "hora", titulo: "Hora de inicio", clase: "hora", obligatoria: true },
  { campo: "zona", titulo: "País del evento", ayuda: "Para que la hora salga bien a los invitados que estén en otro país.", clase: "zona", obligatoria: true },
  { campo: "duracion", titulo: "¿Cuántas horas dura? (opcional)", ayuda: "Sólo el número, por ejemplo 5.", clase: "corta" },
  { campo: "lugar", titulo: "Nombre del lugar", ayuda: "Por ejemplo: Hacienda Los Olivos.", clase: "corta", obligatoria: true },
  { campo: "direccion", titulo: "Dirección del lugar", ayuda: "Calle, número, colonia y ciudad.", clase: "corta" },
  { campo: "mapa", titulo: "Enlace de Google Maps del lugar (opcional)", ayuda: "En Google Maps: busca el lugar → Compartir → Copiar vínculo.", clase: "corta" },
  { campo: "waze", titulo: "Enlace de Waze del lugar (opcional)", ayuda: "En Waze: busca el lugar → Compartir → Copiar.", clase: "corta" },
  { campo: "cronograma", titulo: "Itinerario del evento (opcional)", ayuda: "Un momento por línea, con su hora. Por ejemplo: 19:00 Ceremonia, 20:30 Cena, 22:00 Vals.", clase: "larga" },
  { campo: "idea", titulo: "¿Cómo te la imaginas? (opcional)", ayuda: "Temática, colores o estilo. Por ejemplo: bosque encantado, dorado y verde, elegante.", clase: "larga" },
  { campo: "efecto", titulo: "¿Qué sale volando al abrir el sobre? (opcional)", ayuda: "Si no eliges, ponemos el que va con el diseño.", clase: "efecto" },
  { campo: "musica", titulo: "Canción (opcional)", ayuda: "Pega el enlace de Spotify (Compartir → Copiar enlace) o de YouTube.", clase: "corta" },
  { campo: "mensaje", titulo: "Mensaje para tus invitados (opcional)", ayuda: "Unas líneas para invitar. Si lo dejas vacío, escribimos uno bonito.", clase: "larga" },
  { campo: "dressEstilo", titulo: "Código de vestimenta (opcional)", ayuda: "Por ejemplo: formal, casual elegante, de blanco.", clase: "corta" },
  { campo: "dressColores", titulo: "Colores sugeridos para vestir (opcional)", ayuda: "Hasta 4, separados por comas. Por ejemplo: verde olivo, dorado, beige.", clase: "corta" },
  { campo: "dressEvitar", titulo: "¿Algo que los invitados no deban usar? (opcional)", ayuda: "Por ejemplo: el blanco se reserva para la novia.", clase: "corta" },
  { campo: "regalos", titulo: "Mesa de regalos (opcional)", ayuda: "Por ejemplo: Liverpool 12345678, o «tu presencia es nuestro mejor regalo».", clase: "larga" },
  { campo: "hashtag", titulo: "Hashtag para las fotos (opcional)", ayuda: "Por ejemplo: #AnaYLuis2026", clase: "corta" },
  { campo: "whatsapp", titulo: "WhatsApp donde quieres recibir las confirmaciones", ayuda: "Con el código del país, por ejemplo 52 55 1234 5678 (México) o 1 305 123 4567 (EE. UU.).", clase: "corta", obligatoria: true },
  { campo: "confirmarAntes", titulo: "¿Hasta qué fecha pueden confirmar? (opcional)", clase: "fecha" },
  { campo: "pases", titulo: "¿Para cuántas personas es cada invitación? (opcional)", ayuda: "Sólo el número, por ejemplo 2.", clase: "corta" },
];

/** Los efectos que puede elegir el cliente: «automático» es no contestar y «propio» se dibuja en Geeper. */
const EFECTOS_CLIENTE = EFECTOS_SOBRE.filter((e) => e !== "auto" && e !== "propio");

/** Las preguntas de un formulario: con el tipo ya elegido no se pregunta, y para ajustar nada es obligatorio. */
function preguntasDe(p: { tipo?: Tipo; ajuste?: boolean }): Pregunta[] {
  if (!p.ajuste) return PREGUNTAS.filter((x) => !(p.tipo && x.campo === "tipo"));
  return PREGUNTAS.filter((x) => x.campo !== "tipo").map((x) =>
    x.campo === "idea"
      ? { ...x, titulo: "¿Algo más que quieras cambiar o quitar?", ayuda: "Colores, estilo, foto, algo que sobra… Escríbelo con tus palabras." }
      : { ...x, titulo: x.titulo.replace(" (opcional)", ""), obligatoria: false },
  );
}

export const Pedido = z.object({
  id: z.string().regex(ID),
  /** Para reconocerlo en la lista («Boda de Ana»). */
  referencia: z.string(),
  formId: z.string(),
  enlace: z.string(),
  editar: z.string(),
  zona: z.string(),
  tipo: Tipo.optional(),
  /** Se hizo desde una invitación que ya existía: el cliente contesta sólo lo que quiere cambiar. */
  ajuste: z.boolean().optional(),
  /** campo → questionId en Google. */
  preguntas: z.record(z.string(), z.string()),
  creado: z.string(),
  revisado: z.string().optional(),
  /** La última respuesta que se usó (para no rehacer la invitación si no cambió). */
  respuesta: z.object({ id: z.string(), enviada: z.string() }).optional(),
  slug: z.string().optional(),
  /** Lo que hubo que corregir de la última respuesta (vacío: se usó tal cual). */
  problemas: z.array(z.string()).default([]),
  avisos: z.array(z.string()).default([]),
  /** La respuesta pasada a datos de invitación, para completarla a mano si algo no se pudo usar. */
  borrador: z.record(z.string(), z.unknown()).optional(),
});
export type Pedido = z.infer<typeof Pedido>;

const rutaPedido = (id: string) => {
  if (!ID.test(id)) throw new Error("Formulario no encontrado");
  return path.join(dirFormularios(), `${id}.json`);
};

export async function leerPedido(id: string): Promise<Pedido> {
  const crudo = await fs.readFile(rutaPedido(id), "utf8").catch(() => {
    throw new Error("Formulario no encontrado");
  });
  return Pedido.parse(JSON.parse(crudo));
}

async function guardarPedido(p: Pedido) {
  await fs.mkdir(dirFormularios(), { recursive: true });
  await escribirAtomico(rutaPedido(p.id), JSON.stringify(p, null, 2));
}

export async function listarPedidos(): Promise<Pedido[]> {
  const nombres = await fs.readdir(dirFormularios()).catch(() => [] as string[]);
  const out: Pedido[] = [];
  for (const n of nombres) {
    if (!n.endsWith(".json")) continue;
    try {
      out.push(await leerPedido(n.slice(0, -5)));
    } catch {
      /* archivo a medias: se ignora */
    }
  }
  return out.sort((a, b) => b.creado.localeCompare(a.creado));
}

/** Sólo se borra en Geeper: el formulario sigue en el Drive de la persona (lo puede borrar allí). */
export async function borrarPedido(id: string): Promise<void> {
  await fs.rm(rutaPedido(id), { force: true });
}

/** Las preguntas que Geeper sumó después de crear este formulario. */
export const camposNuevos = (p: Pedido): string[] => preguntasDe(p).map((x) => x.campo).filter((c) => !p.preguntas[c]);

function pregunta(p: Pregunta, zona: string) {
  const base = { required: !!p.obligatoria };
  switch (p.clase) {
    case "fecha":
      return { ...base, dateQuestion: { includeYear: true, includeTime: false } };
    case "hora":
      return { ...base, timeQuestion: { duration: false } };
    case "tipo":
      return { ...base, choiceQuestion: { type: "RADIO", options: TIPOS.map((t) => ({ value: TIPOS_INFO[t].nombre })) } };
    case "zona":
      return { ...base, choiceQuestion: { type: "DROP_DOWN", options: opcionesDeZona(zona).map((z) => ({ value: z.nombre })) } };
    case "efecto":
      return { ...base, choiceQuestion: { type: "DROP_DOWN", options: EFECTOS_CLIENTE.map((e) => ({ value: NOMBRES_EFECTO[e] })) } };
    default:
      return { ...base, textQuestion: { paragraph: p.clase === "larga" } };
  }
}

const crearPregunta = (p: Pregunta, zona: string, index: number) => ({
  createItem: {
    item: { title: p.titulo, ...(p.ayuda ? { description: p.ayuda } : {}), questionItem: { question: pregunta(p, zona) } },
    location: { index },
  },
});

/** Lo que dice hoy la invitación en cada pregunta, para que el cliente vea qué está cambiando. */
function valoresActuales(inv: Invitacion): Record<string, string | undefined> {
  return {
    nombres: inv.nombres, fecha: inv.fecha.split("-").reverse().join("/"), hora: inv.hora, zona: nombreDeZona(inv.zona), duracion: String(inv.duracionHoras),
    lugar: inv.lugar.nombre, direccion: inv.lugar.direccion, mapa: inv.lugar.mapa, waze: inv.lugar.waze, whatsapp: inv.whatsapp,
    titulo: inv.titulo ?? TIPOS_INFO[inv.tipo].titulo, mensaje: inv.mensaje,
    cronograma: inv.cronograma?.map((m) => `${m.hora} ${m.titulo}`).join(", "),
    efecto: inv.efectoSobre && inv.efectoSobre !== "auto" ? NOMBRES_EFECTO[inv.efectoSobre] : undefined,
    musica: inv.musicaEnlace, dressEstilo: inv.dressCode.estilo, dressEvitar: inv.dressCode.evitar,
    confirmarAntes: inv.confirmarAntes?.split("-").reverse().join("/"), pases: inv.pases ? String(inv.pases) : undefined,
    regalos: inv.regalos, hashtag: inv.hashtag,
  };
}

const DESCRIPCION = "Con tus respuestas armamos tu invitación digital: se abre como un sobre, con música, calendario, cuenta atrás, cómo llegar y confirmación por WhatsApp. Te toma unos 3 minutos. Si quieres una foto en el sobre, mándanosla por WhatsApp.";
const DESCRIPCION_AJUSTE = "Contesta sólo lo que quieras cambiar de tu invitación: lo que dejes vacío se queda como está. Si quieres cambiar la foto, mándanosla por WhatsApp.";

/** Pedidos a la Forms API para armar el formulario (`forms.batchUpdate`). Con `actual`, el de ajustar esa invitación. */
export function pedidosFormulario(op: { tipo?: Tipo; zona: string; actual?: Invitacion }): { requests: unknown[]; campos: string[] } {
  const ahora = op.actual ? valoresActuales(op.actual) : {};
  const lista = preguntasDe({ tipo: op.tipo, ajuste: !!op.actual }).map((p) => {
    // Google no acepta saltos de línea en los textos de una pregunta.
    const valor = ahora[p.campo]?.replace(/\s+/g, " ").trim();
    return valor ? { ...p, ayuda: `Ahora: ${valor}` } : p;
  });
  const requests: unknown[] = [
    { updateFormInfo: { info: { description: op.actual ? DESCRIPCION_AJUSTE : DESCRIPCION }, updateMask: "description" } },
  ];
  let index = 0;
  for (const p of lista) {
    const pagina = PAGINAS[p.campo];
    if (pagina) requests.push({ createItem: { item: { title: pagina, pageBreakItem: {} }, location: { index: index++ } } });
    requests.push(crearPregunta(p, op.zona, index++));
  }
  return { requests, campos: lista.map((p) => p.campo) };
}

export const NuevoPedido = z.union([
  /** Para ajustar una invitación que ya existe. */
  z.object({ slug: z.string().min(1) }),
  z.object({
    referencia: z.string().trim().min(1, "Escribe para quién es (por ejemplo: Boda de Ana)").max(80),
    tipo: Tipo.optional(),
    zona: z.string().refine(zonaValida, "zona horaria desconocida"),
  }),
]);

interface FormCreado {
  formId: string;
  responderUri: string;
}
interface RespLote {
  replies?: ({ createItem?: { itemId: string; questionId?: string[] } } | Record<string, never>)[];
}

/** El id de Google de cada pregunta recién creada, en el orden de `campos` (los cambios de página no llevan). */
function idsDePreguntas(campos: string[], respuestas: RespLote["replies"] = []): Record<string, string> {
  const ids = respuestas.flatMap((r) => ("createItem" in r && r.createItem?.questionId?.[0]) || []);
  if (ids.length !== campos.length) throw new Error("Google no devolvió todas las preguntas del formulario. Bórralo en Google Forms y crea otro.");
  return Object.fromEntries(campos.map((c, i) => [c, ids[i]!]));
}

/** Crea el formulario en Google y guarda el pedido. Los formularios nuevos de la API ya aceptan respuestas. */
export async function crearPedido(datos: unknown): Promise<Pedido> {
  const n = NuevoPedido.parse(datos);
  const actual = "slug" in n ? await leerInvitacion(n.slug) : undefined;
  const { referencia, tipo, zona } = "slug" in n ? { referencia: actual!.nombres, tipo: undefined, zona: actual!.zona } : n;
  const titulo = `${actual ? "Cambios para tu invitación" : "Datos para tu invitación"} · ${referencia}`;
  const creado = await forms<FormCreado>("/forms", { method: "POST", body: { info: { title: titulo, documentTitle: titulo } } });
  const { requests, campos } = pedidosFormulario({ tipo, zona, actual });
  const lote = await forms<RespLote>(`/forms/${encodeURIComponent(creado.formId)}:batchUpdate`, { method: "POST", body: { requests } });
  const p = Pedido.parse({
    id: `f-${randomBytes(6).toString("hex")}`,
    referencia,
    formId: creado.formId,
    enlace: creado.responderUri,
    editar: `https://docs.google.com/forms/d/${encodeURIComponent(creado.formId)}/edit`,
    zona,
    tipo,
    ...(actual ? { ajuste: true, slug: actual.slug } : {}),
    preguntas: idsDePreguntas(campos, lote.replies?.slice(1)),
    creado: new Date().toISOString(),
  });
  await guardarPedido(p);
  return p;
}

interface FormGoogle {
  items?: { questionItem?: { question?: { questionId?: string } } }[];
}

/**
 * Suma a un formulario ya enviado las preguntas nuevas de Geeper, cada una después de la que le toca. Van
 * opcionales: el cliente que ya contestó no tiene que volver a hacerlo. Lo demás del formulario no se toca.
 */
export async function actualizarPedido(id: string): Promise<Pedido> {
  const p = await leerPedido(id);
  const faltan = camposNuevos(p);
  if (!faltan.length) return p;
  const ruta = `/forms/${encodeURIComponent(p.formId)}`;
  const orden = ((await forms<FormGoogle>(ruta)).items ?? []).map((i) => i.questionItem?.question?.questionId);
  const lista = preguntasDe(p);
  const requests = faltan.map((campo) => {
    const i = lista.findIndex((x) => x.campo === campo);
    // La pregunta anterior más cercana que siga en el formulario; `campo` marca las que se suman ahora.
    const antes = lista.slice(0, i).reverse().map((x) => orden.indexOf(p.preguntas[x.campo] ?? x.campo)).find((x) => x >= 0) ?? -1;
    orden.splice(antes + 1, 0, campo);
    return crearPregunta({ ...lista[i]!, obligatoria: false }, p.zona, antes + 1);
  });
  const lote = await forms<RespLote>(`${ruta}:batchUpdate`, { method: "POST", body: { requests } });
  const siguiente = { ...p, preguntas: { ...p.preguntas, ...idsDePreguntas(faltan, lote.replies) } };
  await guardarPedido(siguiente);
  return siguiente;
}

interface Respuesta {
  responseId: string;
  createTime?: string;
  lastSubmittedTime?: string;
  answers?: Record<string, { questionId?: string; textAnswers?: { answers?: { value?: string }[] } }>;
}

const nombreATipo = new Map(TIPOS.map((t) => [TIPOS_INFO[t].nombre.toLowerCase(), t]));

/** Fecha de Google («2026-12-15», o «12-15» si la pregunta no llevaba año) → «YYYY-MM-DD». */
function fechaDe(v: string, zona: string): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const c = /^(\d{2})-(\d{2})/.exec(v);
  if (!c) return undefined;
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const anio = Number(hoy.slice(0, 4));
  const f = `${anio}-${c[1]}-${c[2]}`;
  return f < hoy ? `${anio + 1}-${c[1]}-${c[2]}` : f;
}

function horaDe(v: string): string | undefined {
  const m = /(\d{1,2}):(\d{2})/.exec(v);
  return m ? `${m[1]!.padStart(2, "0")}:${m[2]}` : undefined;
}

function enlaceOpcional(valor: string | undefined, avisos: string[], aviso: string) {
  if (!valor || /^https:\/\/\S+$/.test(valor)) return valor;
  avisos.push(aviso);
  return undefined;
}

function duracionDeRespuesta(txt: string | undefined, avisos: string[]) {
  const horas = txt ? Number(/\d+(?:[.,]\d+)?/.exec(txt)?.[0].replace(",", ".")) : undefined;
  if (horas && horas >= 1 && horas <= 24) return horas;
  if (txt) avisos.push(`La duración («${txt}») no era un número de horas del 1 al 24: revísala en «Cambiar datos».`);
  return undefined;
}

function coloresDeRespuesta(txt: string | undefined, avisos: string[]) {
  const { colores, raros } = coloresDeTexto(txt ?? "");
  if (raros.length) avisos.push(`No reconocí estos colores para vestir: ${raros.join(", ")}. Elígelos en «Cambiar datos».`);
  return colores;
}

function pasesDeRespuesta(pasesTxt: string | undefined, avisos: string[]) {
  const pasesNum = pasesTxt ? Number(/\d+/.exec(pasesTxt)?.[0]) : undefined;
  const pases = pasesNum && pasesNum >= 1 && pasesNum <= 20 ? pasesNum : undefined;
  if (pasesTxt && !pases) avisos.push(`Los pases («${pasesTxt}») no eran un número del 1 al 20: no se muestran.`);
  return pases;
}

/**
 * Respuesta del formulario → datos de invitación. Lo opcional que no sirve (un enlace de mapa raro, pases
 * que no son número) se deja fuera con un aviso; lo obligatorio que no sirve queda en `problemas`.
 */
export function entradaDeRespuesta(p: Pick<Pedido, "preguntas" | "zona" | "tipo">, r: Respuesta, previa?: Invitacion): { entrada: Record<string, unknown>; avisos: string[]; idea?: string; contestados: Set<string> } {
  const valor = (campo: string) => {
    const q = p.preguntas[campo];
    const a = q ? r.answers?.[q]?.textAnswers?.answers : undefined;
    const v = a?.map((x) => x.value ?? "").join(", ").trim();
    return v ? v : undefined;
  };
  const avisos: string[] = [];
  const tipo = p.tipo ?? nombreATipo.get((valor("tipo") ?? "").toLowerCase()) ?? "otro";
  const mapa = enlaceOpcional(valor("mapa"), avisos, "El enlace del mapa no era un enlace (https://…): se usa la dirección para el botón de Google Maps.");
  const waze = enlaceOpcional(valor("waze"), avisos, "El enlace de Waze no era un enlace (https://…): Waze busca el lugar por su dirección.");
  const pases = pasesDeRespuesta(valor("pases"), avisos);
  const zona = opcionesDeZona(p.zona).find((z) => z.nombre === valor("zona"))?.zona ?? p.zona;
  const horaInicio = horaDe(valor("hora") ?? "") ?? previa?.hora ?? "18:00";
  // El reloj de Google Forms empieza en «a. m.»: una fiesta a las 4:00 casi siempre es de la tarde.
  if (valor("hora") && Number(horaInicio.slice(0, 2)) < 7) avisos.push(`La hora del evento quedó de madrugada (${horaInicio}). Si era de la tarde o la noche, corrígela en «Cambiar datos».`);
  const textoCronograma = valor("cronograma");
  const cronograma = textoCronograma ? cronogramaDeTexto(textoCronograma, horaInicio) : [];
  if (textoCronograma && !cronograma.length) avisos.push("No entendí el itinerario (cada línea necesita su hora, por ejemplo «20:30 Cena»): agrégalo en «Cambiar datos».");
  const musica = valor("musica");
  const recorta = (v: string | undefined, max: number) => (v && v.length > max ? `${v.slice(0, max - 1).trimEnd()}…` : v);
  const idea = recorta(valor("idea"), 300);
  const entrada: Record<string, unknown> = {
    tipo,
    nombres: recorta(valor("nombres"), 80),
    titulo: recorta(valor("titulo"), 60),
    fecha: fechaDe(valor("fecha") ?? "", zona),
    hora: horaInicio,
    zona,
    duracionHoras: duracionDeRespuesta(valor("duracion"), avisos),
    lugar: { nombre: recorta(valor("lugar"), 100), direccion: recorta(valor("direccion"), 200), mapa, waze },
    whatsapp: valor("whatsapp") ?? "",
    mensaje: recorta(valor("mensaje"), 600),
    musicaEnlace: musica,
    dressCode: { estilo: recorta(valor("dressEstilo"), 40), colores: coloresDeRespuesta(valor("dressColores"), avisos), evitar: recorta(valor("dressEvitar"), 120) },
    confirmarAntes: valor("confirmarAntes") ? fechaDe(valor("confirmarAntes")!, zona) : undefined,
    pases,
    regalos: recorta(valor("regalos"), 300),
    hashtag: recorta(valor("hashtag")?.replace(/\s+/g, ""), 40),
    cronograma: cronograma.length ? cronograma : undefined,
    efectoSobre: EFECTOS_CLIENTE.find((e) => NOMBRES_EFECTO[e] === valor("efecto")),
  };
  if (idea) {
    entrada.plantilla = "tema";
    entrada.tema = { ...temaPorPalabras(idea, tipo), idea };
  }
  const contestados = new Set(Object.keys(p.preguntas).filter((c) => valor(c) !== undefined));
  return { entrada, avisos, idea, contestados };
}

const vacio = (v: unknown) => v === undefined || v === null || v === "";

/**
 * Las respuestas encima de una invitación que ya existe: sólo cambia lo que el cliente contestó. El
 * diseño (estilo y tema), la foto, el fondo, la música subida y los textos corregidos a mano siguen.
 */
export function mezclarConInvitacion(previa: Invitacion, entrada: Record<string, unknown>, contestados: Set<string>, tipoFijo?: Tipo): Record<string, unknown> {
  const base: Record<string, unknown> = {
    tipo: previa.tipo,
    nombres: previa.nombres,
    titulo: previa.titulo,
    fecha: previa.fecha,
    hora: previa.hora,
    duracionHoras: previa.duracionHoras,
    zona: previa.zona,
    lugar: { ...previa.lugar },
    whatsapp: previa.whatsapp,
    plantilla: previa.plantilla,
    tema: previa.tema,
    mensaje: previa.mensaje,
    musicaEnlace: previa.musicaEnlace,
    dressCode: { ...previa.dressCode },
    confirmarAntes: previa.confirmarAntes,
    pases: previa.pases,
    regalos: previa.regalos,
    hashtag: previa.hashtag,
    efectoSobre: previa.efectoSobre,
    cronograma: previa.cronograma,
    formatoHora: previa.formatoHora,
    colorBoton: previa.colorBoton,
    textoFoto: previa.textoFoto,
  };
  for (const [k, v] of Object.entries(entrada)) {
    if (k === "plantilla" || k === "tema") continue;
    if (k === "zona" && !contestados.has("zona")) continue;
    if (k === "hora" && !contestados.has("hora")) continue;
    if (k === "tipo" && !tipoFijo && !contestados.has("tipo")) continue;
    if (k === "lugar" || k === "dressCode") {
      const sub = { ...(base[k] as Record<string, unknown>) };
      for (const [kk, vv] of Object.entries(v as Record<string, unknown>)) if (!vacio(vv) && !(Array.isArray(vv) && !vv.length)) sub[kk] = vv;
      base[k] = sub;
    } else if (!vacio(v)) base[k] = v;
  }
  return base;
}

/** Errores de la validación → frases para la persona. */
function problemasDe(e: z.ZodError): string[] {
  const nombre: Record<string, string> = { nombres: "los nombres", fecha: "la fecha", hora: "la hora", whatsapp: "el WhatsApp", lugar: "el lugar", confirmarAntes: "la fecha para confirmar" };
  return e.issues.map((i) => {
    const campo = String(i.path[0] ?? "");
    return `${nombre[campo] ? `En ${nombre[campo]}: ` : ""}${i.message}`;
  });
}

/**
 * La respuesta sobre la invitación que ya existe. Un dato que no sirve no frena los demás: se queda el que
 * tenía, con aviso. El diseño no se rehace solo: lo que el cliente pidió con sus palabras sale como aviso.
 */
function datosParaActualizar(p: Pedido, r: Respuesta, previa: Invitacion): { entrada: Record<string, unknown>; avisos: string[] } {
  const { entrada, avisos, idea, contestados } = entradaDeRespuesta(p, r, previa);
  const datos = mezclarConInvitacion(previa, entrada, contestados, p.tipo);
  const valida = Entrada.safeParse(datos);
  if (!valida.success) {
    for (const i of valida.error.issues) {
      const campo = String(i.path[0]);
      datos[campo] = previa[campo as keyof Invitacion];
    }
    avisos.push(...problemasDe(valida.error).map((x) => `${x}. Se quedó el dato que tenía.`));
  }
  if (idea && idea !== previa.tema?.idea) avisos.push(`El cliente también pidió: «${idea}». Hazlo en «Cambiar datos».`);
  return { entrada: datos, avisos };
}

export interface Revision {
  pedido: Pedido;
  /** Hubo una respuesta nueva y se hizo o actualizó la invitación. */
  nueva: boolean;
}

async function ultimaRespuesta(p: Pedido): Promise<Respuesta | undefined> {
  const lista = await forms<{ responses?: Respuesta[] }>(`/forms/${encodeURIComponent(p.formId)}/responses`);
  return (lista.responses ?? []).sort((a, b) => (b.lastSubmittedTime ?? b.createTime ?? "").localeCompare(a.lastSubmittedTime ?? a.createTime ?? ""))[0];
}

/** Guarda la invitación; una canción que no se reconoce no la frena: sale sin música y con aviso. */
function guardarConMusica(datos: Record<string, unknown>, slug: string | undefined, formulario: string, avisos: string[]) {
  const guardar = (e: Record<string, unknown>) => guardarInvitacion(e, {}, slug, { formulario });
  return guardar(datos).catch((e: unknown) => {
    if (!datos.musicaEnlace || !/enlace de música/.test(String(e))) throw e;
    avisos.push(`No reconocí el enlace de la canción («${String(datos.musicaEnlace).slice(0, 80)}»): la invitación quedó sin música. Agrégala en «Cambiar datos».`);
    return guardar({ ...datos, musicaEnlace: undefined });
  });
}

/**
 * «Pasar las respuestas a otra invitación»: la última respuesta del cliente actualiza una invitación que
 * ya tenía avance (diseño, foto, publicada…). Desde ahí, si el cliente cambia su respuesta, se actualiza esa.
 */
export async function pasarAInvitacion(id: string, slug: string): Promise<Pedido> {
  const p = await leerPedido(id);
  const previa = await leerInvitacion(slug);
  const ultima = await ultimaRespuesta(p);
  if (!ultima) throw new Error("El cliente todavía no ha respondido el formulario.");
  const { entrada: datos, avisos } = datosParaActualizar(p, ultima, previa);
  const { inv, avisos: deConstruir } = await guardarConMusica(datos, previa.slug, p.id, avisos);
  const siguiente = Pedido.parse({
    ...p,
    revisado: new Date().toISOString(),
    respuesta: { id: ultima.responseId, enviada: ultima.lastSubmittedTime ?? ultima.createTime ?? "" },
    slug: inv.slug,
    problemas: [],
    avisos: [...avisos, ...deConstruir],
    borrador: undefined,
  });
  await guardarPedido(siguiente);
  return siguiente;
}

/** Lee la última respuesta del formulario y, si es nueva, arma la invitación. */
export async function revisarPedido(id: string): Promise<Revision> {
  const p = await leerPedido(id);
  const ultima = await ultimaRespuesta(p);
  const revisado = new Date().toISOString();
  const enviada = ultima ? (ultima.lastSubmittedTime ?? ultima.createTime ?? "") : "";
  if (!ultima || (p.respuesta?.id === ultima.responseId && p.respuesta.enviada === enviada)) {
    const sigue = Pedido.parse({ ...p, revisado });
    await guardarPedido(sigue);
    return { pedido: sigue, nueva: false };
  }
  const respuesta = { id: ultima.responseId, enviada };
  // Si la invitación ya existía (se pidieron cambios o el cliente corrigió), se actualiza la misma sin perder su diseño.
  const previa = p.slug ? await leerInvitacion(p.slug).catch(() => null) : null;
  const { entrada: datos, avisos } = previa ? datosParaActualizar(p, ultima, previa) : entradaDeRespuesta(p, ultima);
  const valida = Entrada.safeParse(datos);
  let siguiente: Pedido;
  if (!valida.success) {
    siguiente = Pedido.parse({ ...p, revisado, respuesta, problemas: problemasDe(valida.error), avisos, borrador: datos });
  } else {
    try {
      const { inv, avisos: deConstruir } = await guardarConMusica(datos, previa?.slug, p.id, avisos);
      siguiente = Pedido.parse({ ...p, revisado, respuesta, slug: inv.slug, problemas: [], avisos: [...avisos, ...deConstruir], borrador: undefined });
    } catch (e) {
      siguiente = Pedido.parse({ ...p, revisado, respuesta, problemas: [e instanceof Error ? e.message : String(e)], avisos, borrador: datos });
    }
  }
  await guardarPedido(siguiente);
  return { pedido: siguiente, nueva: true };
}

/** Une un pedido con la invitación que se terminó de llenar a mano desde su borrador. */
export async function enlazarPedido(id: string, inv: Invitacion): Promise<void> {
  const p = await leerPedido(id).catch(() => null);
  if (!p) return;
  await guardarPedido(Pedido.parse({ ...p, slug: inv.slug, problemas: [], borrador: undefined }));
}
