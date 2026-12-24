/**
 * «Biblioteca»: todo lo que se hizo con Geeper en un solo lugar, por categorías. No guarda nada propio:
 * lee lo que ya guarda cada herramienta (la base, el almacén de medios, las carpetas de avatares, escenas,
 * tableros, invitaciones, webs, juegos y clips). Si una fuente falla, las demás se muestran igual.
 */
import { negocioPorEstilo } from "@/lib/estilo-negocio";
import { negocioDeMarca } from "@/lib/memoria-disco";
import { leerNegocios } from "@/lib/perfil-disco";
import { conNegocio, leerPertenencias } from "@/lib/pertenencia";
import { listarAvatares, vistaAvatar } from "@/lib/avatares";
import { existsSync } from "node:fs";
import { listarMedios, rutaMiniatura, type Medio } from "./artcraft-motor/medios";
import { listarFuentes } from "@/lib/buscar-momentos";
import { db } from "@/lib/db";
import { archivosCorrida3d, listarCorridas3d } from "./escenas3d";
import { listarInvitaciones } from "@/lib/invitaciones/construir";
import { listarJuegos } from "./juegos";
import { listarTableros } from "./tableros";
import { listarWebs } from "./webs/disco";

export const CATEGORIAS = [
  { id: "videos", titulo: "Videos", crear: { texto: "Nuevo video", ruta: "/nuevo" } },
  { id: "imagenes", titulo: "Imágenes", crear: { texto: "Crear una imagen", ruta: "/imagen" } },
  { id: "audio", titulo: "Música y voz", crear: { texto: "Crear audio", ruta: "/audio" } },
  { id: "avatares", titulo: "Avatares", crear: { texto: "Crear un avatar", ruta: "/avatares" } },
  { id: "3d", titulo: "3D", crear: { texto: "Pasar una foto a 3D", ruta: "/foto-a-3d" } },
  { id: "clips", titulo: "Clips", crear: { texto: "Sacar clips", ruta: "/clips" } },
  { id: "tableros", titulo: "Tableros de ideas", crear: { texto: "Nuevo tablero", ruta: "/tablero" } },
  { id: "invitaciones", titulo: "Invitaciones", crear: { texto: "Nueva invitación", ruta: "/invitaciones/nueva" } },
  { id: "webs", titulo: "Webs", crear: { texto: "Nueva web", ruta: "/webs/nueva" } },
  { id: "juegos", titulo: "Juegos", crear: { texto: "Crear un juego", ruta: "/juegos" } },
] as const;
export type Categoria = (typeof CATEGORIAS)[number]["id"];

export interface ElementoBiblioteca {
  /** Único en toda la biblioteca: «categoría:id». */
  clave: string;
  negocioId?: string;
  negocio?: string;
  categoria: Categoria;
  titulo: string;
  /** El título es el de relleno («Imagen», «Video largo»), no uno de la persona: se dice en el idioma de la interfaz. */
  tituloGenerico?: true;
  /** ISO: cuándo se hizo o se cambió por última vez. */
  fecha: string;
  /** Imagen para la tarjeta, o null (la tarjeta muestra el ícono de la categoría). */
  miniatura: string | null;
  /** Dónde se abre: su página, o el archivo mismo. */
  abrir: string;
  /** Un archivo que se puede reproducir ahí mismo (audio o video). */
  reproducir?: { tipo: "audio" | "video"; url: string };
  /** Una línea más: «3 momentos», «Publicada», «Hecha con foto». */
  detalle?: string;
}

/** De qué negocio es cada medio: lo que dijo la persona, el video del trabajo que lo hizo o el negocio que lo pidió. */
export async function negocioDeMedios(lista: Pick<Medio, "token" | "trabajo">[]): Promise<Map<string, string | null>> {
  const anotado = leerPertenencias();
  const ids = [...new Set(lista.flatMap((m) => m.trabajo ? [m.trabajo] : []))];
  const porTrabajo = new Map<string, string | null>();
  for (let i = 0; i < ids.length; i += 400) {
    const trabajos = await db.trabajo.findMany({
      where: { id: { in: ids.slice(i, i + 400) } },
      select: { id: true, proyecto: { select: { negocioId: true } } },
    });
    for (const t of trabajos) porTrabajo.set(t.id, t.proyecto?.negocioId ?? null);
  }
  return new Map(lista.map(({ token, trabajo }) => {
    const suyo = anotado.get(`medio:${token}`);
    return [token, suyo !== undefined ? suyo : trabajo ? (porTrabajo.get(trabajo) ?? anotado.get(`trabajo:${trabajo}`) ?? null) : null];
  }));
}

/** De qué negocio es cada video largo de «Clips»: el que pidió buscarle momentos. */
export async function negocioDeFuentes(): Promise<Map<string, string>> {
  const anotado = leerPertenencias();
  const trabajos = await db.trabajo.findMany({ where: { tipo: "clip.momentos", estado: "hecho" }, orderBy: { creado: "asc" }, select: { id: true, resultado: true } });
  return new Map(trabajos.flatMap((t) => {
    const fuente = (t.resultado as { fuente?: unknown } | null)?.fuente;
    const id = anotado.get(`trabajo:${t.id}`);
    return typeof fuente === "string" && id ? [[fuente, id] as const] : [];
  }));
}

function nombresNegocios() {
  return new Map(leerNegocios().negocios.map((n) => [n.id, n.nombre]));
}

function marca(id: string | null | undefined, nombres: Map<string, string>) {
  return id ? { negocioId: id, negocio: nombres.get(id) ?? id } : {};
}
const archivo = (relativaADatos: string) => `/api/archivos/${relativaADatos.split(/[\\/]/).map(encodeURIComponent).join("/")}`;
const medio = (token: string, miniatura = false) => `/api/biblioteca/${token}${miniatura ? "?miniatura" : ""}`;
const corto = (t: string, max = 80) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);

function paginaVideos(skip: number) {
  return db.proyecto.findMany({
    skip, take: 400,
    where: { estado: { not: "papelera" } },
    orderBy: [{ creado: "desc" }, { id: "asc" }],
    select: { id: true, negocioId: true, plantilla: true, slug: true, nombre: true, tema: true, estado: true, creado: true, renders: { orderBy: { creado: "desc" }, take: 1, select: { ruta: true, estado: true } } },
  });
}

/** Limita parámetros de SQLite por consulta sin recortar el conjunto que la persona puede buscar. */
export async function videos(): Promise<ElementoBiblioteca[]> {
  const proyectos: Awaited<ReturnType<typeof paginaVideos>> = [];
  for (;;) {
    const pagina = await paginaVideos(proyectos.length);
    proyectos.push(...pagina);
    if (pagina.length < 400) break;
  }
  const negocios = nombresNegocios();
  const porEstilo = negocios.size > 1 ? await negocioPorEstilo() : null;
  return proyectos.map((p) => {
    const render = p.renders[0];
    return {
      clave: `videos:${p.id}`,
      ...marca(p.negocioId ?? porEstilo?.get(p.plantilla), negocios),
      categoria: "videos",
      titulo: corto(p.nombre || p.tema || "Video"),
      ...(p.nombre || p.tema ? {} : { tituloGenerico: true as const }),
      fecha: p.creado.toISOString(),
      miniatura: render ? `/api/miniatura?p=${encodeURIComponent(p.slug)}&ruta=${encodeURIComponent(render.ruta)}&t=1` : null,
      abrir: `/proyectos/${p.id}`,
      ...(render ? {} : { detalle: "Todavía sin terminar" }),
    };
  });
}

/** Imágenes, audios, videos con IA y objetos 3D del almacén de medios (lo de las herramientas y ArtCraft). */
export async function medios(): Promise<ElementoBiblioteca[]> {
  const lista = (await listarMedios()).filter((m) => !m.interno && !m.quitado);
  const nombre = (m: Medio, defecto: string) => corto(m.nombre ?? m.prompt ?? defecto);
  const generico = (m: Medio) => (m.nombre ?? m.prompt ? {} : { tituloGenerico: true as const });
  const negocios = nombresNegocios();
  const suyos = await negocioDeMedios(lista);
  return lista.map((m): ElementoBiblioteca => {
    const base = { ...marca(suyos.get(m.token), negocios), clave: `medio:${m.token}`, fecha: m.creado, abrir: medio(m.token), ...(m.motor ? { detalle: m.motor } : {}) };
    if (m.clase === "image") return { ...base, ...generico(m), categoria: "imagenes", titulo: nombre(m, "Imagen"), miniatura: medio(m.token, true) };
    if (m.clase === "audio") return { ...base, ...generico(m), categoria: "audio", titulo: nombre(m, "Audio"), miniatura: null, abrir: `/api/audio/${m.token}`, reproducir: { tipo: "audio", url: `/api/audio/${m.token}` } };
    if (m.clase === "video") return { ...base, ...generico(m), categoria: "videos", titulo: nombre(m, "Video"), miniatura: medio(m.token, true), reproducir: { tipo: "video", url: medio(m.token) } };
    return { ...base, ...generico(m), categoria: "3d", titulo: nombre(m, "Objeto 3D"), miniatura: existsSync(rutaMiniatura(m.token)) ? medio(m.token, true) : null, abrir: `/modelos-3d?m=${m.token}`, detalle: "Objeto 3D" };
  });
}

async function avatares(): Promise<ElementoBiblioteca[]> {
  return (await listarAvatares()).map((a) => {
    const v = vistaAvatar(a);
    return { clave: `avatares:${a.id}`, categoria: "avatares", titulo: a.nombre, fecha: a.actualizado, miniatura: v.retrato, abrir: `/avatares#avatar-${a.id}`, detalle: v.estiloNombre };
  });
}

async function escenas(): Promise<ElementoBiblioteca[]> {
  return (await listarCorridas3d())
    .filter((c) => !c.deVideo && c.estado === "hecha")
    .map((c) => {
      const f = archivosCorrida3d(c);
      return {
        clave: `3d:${c.id}`,
        categoria: "3d",
        titulo: c.titulo,
        fecha: c.creada,
        miniatura: f.portada ? archivo(f.portada) : null,
        abrir: `/escenas-3d#escena-${c.id}`,
        ...(f.video ? { reproducir: { tipo: "video" as const, url: archivo(f.video) } } : {}),
      };
    });
}

async function clips(): Promise<ElementoBiblioteca[]> {
  const negocios = nombresNegocios();
  const suyos = await negocioDeFuentes();
  const anotado = leerPertenencias();
  return (await listarFuentes()).map((f) => {
    const vista = f.candidatos?.find((c) => c.vista)?.vista;
    const n = f.candidatos?.length ?? 0;
    return {
      clave: `clips:${f.id}`,
      ...(anotado.has(`clips:${f.id}`) ? {} : marca(suyos.get(f.id), negocios)),
      categoria: "clips",
      titulo: corto(f.info.titulo || "Video largo"),
      ...(f.info.titulo ? {} : { tituloGenerico: true as const }),
      fecha: f.creado ?? new Date(0).toISOString(),
      miniatura: vista ? archivo(vista.poster) : null,
      abrir: `/clips#fuente-${f.id}`,
      detalle: n === 1 ? "1 momento" : `${n} momentos`,
    };
  });
}

async function tableros(): Promise<ElementoBiblioteca[]> {
  return (await listarTableros()).map((t) => {
    const portada = t.piezas.find((p) => p.tipo === "imagen");
    return {
      clave: `tableros:${t.id}`,
      categoria: "tableros",
      titulo: t.nombre,
      fecha: t.actualizado,
      miniatura: portada && portada.tipo === "imagen" ? medio(portada.token, true) : null,
      abrir: `/tablero?t=${encodeURIComponent(t.id)}`,
    };
  });
}

async function invitaciones(): Promise<ElementoBiblioteca[]> {
  return (await listarInvitaciones()).map((i) => ({
    clave: `invitaciones:${i.slug}`,
    categoria: "invitaciones",
    titulo: i.nombres,
    fecha: i.actualizada,
    miniatura: null,
    abrir: `/invitaciones/${i.slug}`,
    detalle: i.publicada ? "Publicada" : i.tipo,
  }));
}

async function webs(): Promise<ElementoBiblioteca[]> {
  const negocios = nombresNegocios();
  return conNegocio(await listarWebs(), (w) => `webs:${w.id}`, (w) => negocioDeMarca(w.nombre)?.id).map((w) => ({ ...marca(w.negocioId, negocios), clave: `webs:${w.id}`, categoria: "webs", titulo: w.nombre, fecha: w.actualizada, miniatura: null, abrir: `/webs/${w.id}` }));
}

async function juegos(): Promise<ElementoBiblioteca[]> {
  return (await listarJuegos()).map((j) => ({
    clave: `juegos:${j.id}`,
    categoria: "juegos",
    titulo: j.titulo,
    fecha: j.actualizado,
    miniatura: j.portada ? `/api/juegos/${j.id}/archivo?que=portada&v=${encodeURIComponent(j.actualizado)}` : null,
    abrir: `/juegos/${j.id}`,
    ...(j.estado === "listo" ? {} : { detalle: j.estado === "nuevo" ? "Sin terminar" : "Con problemas" }),
  }));
}

const FUENTES = { videos, medios, avatares, escenas, clips, tableros, invitaciones, webs, juegos };
export type Fuentes = Partial<Record<keyof typeof FUENTES, () => Promise<ElementoBiblioteca[]>>>;

/** Todo, de lo más nuevo a lo más viejo, y qué fuentes no se pudieron leer (para avisar sin romper la página). */
export async function listarBiblioteca(fuentes: Fuentes = FUENTES): Promise<{ elementos: ElementoBiblioteca[]; fallaron: string[] }> {
  const nombres = Object.keys(fuentes) as (keyof typeof FUENTES)[];
  const resultados = await Promise.allSettled(nombres.map((n) => fuentes[n]!()));
  const elementos: ElementoBiblioteca[] = [];
  const fallaron: string[] = [];
  resultados.forEach((r, i) => {
    if (r.status === "fulfilled") elementos.push(...r.value);
    else fallaron.push(nombres[i]!);
  });
  elementos.sort((a, b) => b.fecha.localeCompare(a.fecha));
  // Los videos y los medios ya lo traen; de lo demás, lo anotado al crearlo.
  const anotado = leerPertenencias();
  const deNegocios = nombresNegocios();
  return { elementos: elementos.map((e) => (e.negocioId || !anotado.get(e.clave) ? e : { ...e, ...marca(anotado.get(e.clave), deNegocios) })), fallaron };
}
