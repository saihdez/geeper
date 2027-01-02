/** Ejecutores por tipo de trabajo. Cada uno devuelve su resultado y, si toca, el siguiente de la cadena. */
import { randomUUID } from "node:crypto";
import { escribirGuion } from "@/servicios/guion";
import { ContextoNegocio } from "@/lib/memoria";
import { modeloElegido } from "@/servicios/modelos-ia";
import { rehacerEscenaDesdeBlend } from "@/lib/blender-editar";
import fs from "node:fs/promises";
import path from "node:path";
import { crearCarpetas, guardarProyecto, registrarAssetsEnDb } from "@/lib/almacen";
import { generarPropuesta, mejorarAvatar, mejoraDePayload, retocarAvatar } from "@/lib/avatares";
import { CambiarDeFila, guardarPayload, type Payload, type TipoTrabajo } from "@/lib/cola";
import { db } from "@/lib/db";
import { Formato } from "@/lib/esquema";
import { tomarGpu } from "@/lib/gpu";
import { importarMpt } from "@/lib/importador";
import { importarDemo } from "@/lib/importador-demo";
import { buscarHuecos, espiar, marcarFallo, sacarPlantillas } from "@/servicios/anuncios/espia-trabajo";
import { buscarMomentos } from "@/lib/buscar-momentos";
import { Campania } from "@/lib/clips";
import { PedidoGrabacion } from "@/lib/grabacion-pedido";
import { editarGrabacion } from "@/servicios/grabacion";
import { ENCUADRES, importarClip, type EncuadreClip } from "@/lib/importador-clip";
import { asegurarApi, crearVideo, cuerpoVideo, estadoTarea, materialesListos, modeloImagen, PROGRESO_MATERIALES, soltarCuandoTermine } from "@/lib/mpt";
import type { Contexto } from "@/lib/pasos";
import { obtenerPlantilla } from "@/lib/plantillas";
import { generarPlanoEscena, type OpcionesPlano } from "@/servicios/plano";
import { generarPresentador, type OpcionesPresentador } from "@/lib/presentador";
import { PedidoRehacer, rehacerEscena } from "@/servicios/rehacer";
import { PedidoAccion } from "@/lib/accion";
import { crearAccion } from "@/servicios/accion";
import { crearOneShot, PedidoOneShot, PersonaOneShot } from "@/servicios/one-shot";
import { crearVideoModelo, MUSICA_MODELO, PedidoModelo } from "@/servicios/video-modelo";
import { animarEscenasDelVideo } from "@/servicios/animar-escenas";
import { escenasEnLinea } from "@/lib/linea";
import { actuarEscena, leerAvatarDelVideo, PedidoActuar, PedidoStreamer, streamerAvatar } from "@/servicios/actuar";
import { protagonizarVideo } from "@/servicios/protagonista";
import { correrWorkflow, PedidoWorkflow } from "@/lib/workflows";
import { pedidoEnIngles } from "@/servicios/workflows-idioma";
import { generarEfectoInvitacion, generarFondosInvitacion, generarFotosInvitacion, generarQrInvitacion } from "@/lib/invitaciones/trabajos";
import { crearEscena3d, usarEscena3d } from "@/servicios/escenas3d";
import { generarCamara3dEscena, type OpcionesCamara3d } from "@/servicios/camara3d";
import { regenerarVoz, textoADecir } from "@/lib/regenerar";
import { IdiomaTraduccion, traducirProyecto } from "@/servicios/traducir";
import { adelantarVoxcpm, disenarVoz } from "@/lib/voces";
import { adelantarEstudio, crearMuestrasEstudio } from "@/lib/voces-estudio";
import { bajarModelos } from "@/servicios/bajar-modelos";
import { aprenderVozPropia } from "@/lib/voz-propia";
import { agregarEfecto, describirEnIngles, generarEfecto, generarEfectos, presetsQueFaltan } from "@/servicios/efectos-sonido";
import { crearMusica, PedidoMusica } from "@/servicios/musica-ia";
import { fotosEnTodo } from "@/servicios/medios-libres";
import { generarImagenEscena, PedidoImagenEscena } from "@/servicios/imagen-escena";
import { arreglarFotos } from "@/servicios/fotos-lote";
import { PedidoFotoVideo } from "@/lib/foto-video";
import { dibujarEscenas } from "@/servicios/dibujos";
import { GrupoZ } from "@/servicios/elementos";
import { crearFotoVideo } from "@/servicios/foto-video";
import { generarParaArtcraft, quitarFondoParaArtcraft } from "@/servicios/artcraft-motor/generar";
import { crearFoto3d } from "@/servicios/foto3d";
import { crearLiviano } from "@/servicios/liviano3d";
import { encolarLiviano } from "@/servicios/artcraft-motor/trabajos";
import type { DatosPlantilla } from "@/lib/plantillas";
import { generarMateriales, hayGeneradorPropio, MODELO_PROPIO } from "@/servicios/generador-propio";
import type { PedidoFoto3d } from "@/lib/foto3d-catalogo";
import type { Avance } from "@/lib/wan2gp";
import { crearAvatar3d } from "@/servicios/avatar3d";
import { reencuadrarEscena } from "@/lib/reencuadre";
import { renderEntregar, versionDeProyecto } from "@/lib/render";
import { avisarCambioDeCampanas } from "@/servicios/consola-dimerso/enviar";
import { publicarSubir } from "@/servicios/redes/publicar";
import { dirDatos, dirProyecto } from "@/lib/rutas";
import { correrOrden, instalarPrograma, prepararHub } from "@/servicios/programas";
import { abrirJuegoConsola } from "@/lib/consola";
import { trabajarJuego } from "@/servicios/juegos";
import { instalarJuegos } from "@/servicios/juegos-instalar";
import { dirBrag, PedidoBrag } from "@/lib/brag";
import { guardarEnMisVideos } from "@/servicios/brag-proyecto";
import { crearBrag } from "@/servicios/brag-trabajo";
import { IdJuego } from "@/lib/juegos-texto";

export interface Trabajo {
  id: string;
  tipo: string;
  /** Fila en la que corre (cola.ts MOTORES); sin él, la de su tipo. */
  motor?: string;
  proyectoId: string | null;
  payload: Payload;
}

export interface Herramientas extends Contexto {
  etapa: (e: string, progreso: number) => Promise<void>;
  signal: AbortSignal;
}

export interface Salida {
  resultado: unknown;
  siguiente?: { tipo: TipoTrabajo; payload: Payload };
}

const dormir = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((ok, mal) => {
    const t = setTimeout(ok, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      mal(new Error("Cancelado"));
    });
  });

function siguienteDe(payload: Payload, extra: Payload = {}): Salida["siguiente"] {
  const [tipo, ...resto] = payload.cadena ?? [];
  if (!tipo) return undefined;
  return { tipo, payload: { ...extra, cadena: resto } };
}

/** Lo mismo que MPT, hecho por Geeper en esta computadora (generador-propio.ts). El número se guarda antes: al relanzar retoma. */
async function propioGenerar(t: Trabajo, h: Herramientas, proyecto: { id: string; tema: string; formato: string }, mpt: DatosPlantilla["mpt"]): Promise<Salida> {
  await db.proyecto.update({ where: { id: proyecto.id }, data: { estado: "generando" } });
  const taskId = typeof t.payload.propioId === "string" ? t.payload.propioId : randomUUID();
  if (t.payload.propioId !== taskId) await guardarPayload(t.id, { ...t.payload, propioId: taskId });
  await generarMateriales(h, {
    id: taskId, tema: proyecto.tema, formato: Formato.parse(proyecto.formato), mpt,
    guion: typeof t.payload.guion === "string" ? t.payload.guion : undefined,
    negocio: ContextoNegocio.safeParse(t.payload.datosNegocio).data,
  });
  return { resultado: { taskId }, siguiente: siguienteDe(t.payload, { taskId, propio: true, ...(Array.isArray(t.payload.anuncio) ? { anuncio: t.payload.anuncio } : {}) }) };
}

async function mptGenerar(t: Trabajo, h: Herramientas): Promise<Salida> {
  const proyecto = await db.proyecto.findUniqueOrThrow({ where: { id: t.proyectoId! } });
  await crearCarpetas(proyecto.slug);
  const plantilla = await obtenerPlantilla(proyecto.plantilla);
  if (hayGeneradorPropio()) return propioGenerar(t, h, proyecto, plantilla.datos.mpt);
  // Si la API de MPT se cayó (un reinicio de WSL), en la app de escritorio se levanta sola antes del error.
  if (!(await asegurarApi(h.log))) throw new Error("El generador de videos está apagado. Abre Docker Desktop, espera un minuto y pulsa «Volver a intentar».");
  await db.proyecto.update({ where: { id: proyecto.id }, data: { estado: "generando" } });

  let taskId = typeof t.payload.mptTaskId === "string" ? t.payload.mptTaskId : undefined;
  if (taskId) {
    const e = await estadoTarea(taskId);
    if (e.estado === "completa") {
      h.log(`La tarea MPT ${taskId} ya había terminado: no se vuelve a generar`);
      return { resultado: { taskId, retomada: true }, siguiente: siguienteDe(t.payload, { taskId, ...(Array.isArray(t.payload.anuncio) ? { anuncio: t.payload.anuncio } : {}) }) };
    }
    if (e.estado === "fallida" || e.estado === "perdida") {
      h.log(`La tarea MPT anterior ${taskId} quedó ${e.estado}: se pide una nueva`);
      taskId = undefined;
    } else h.log(`Retomo la espera de la tarea MPT ${taskId} (${e.progreso} %)`);
  }

  // El guion con el modelo elegido va antes de tomar la tarjeta para MPT: el modelo pide su propio turno.
  // Con datos del negocio lo escribe Geeper aunque esté en «Automático»: el generador no los conoce.
  const negocio = ContextoNegocio.safeParse(t.payload.datosNegocio).data;
  const elegido = !taskId && typeof t.payload.guion !== "string" ? (await modeloElegido("guion")) !== "auto" : false;
  if (!taskId && typeof t.payload.guion !== "string" && (elegido || negocio)) {
    await h.etapa("Escribiendo el guion", 0.01);
    try {
      const r = await escribirGuion(proyecto.tema, plantilla.datos.mpt, { signal: h.signal, avisar: h.log }, negocio);
      h.log(`Guion escrito con ${r.modelo}`);
      // Se guarda: al relanzar no se vuelve a escribir.
      t.payload = { ...t.payload, guion: r.guion };
      await guardarPayload(t.id, t.payload);
    } catch (e) {
      if (elegido || h.signal.aborted) throw e;
      h.log(`Aviso: no se pudo escribir el guion con los datos de tu negocio (${(e as Error).message}). Lo escribe el generador sin ellos.`);
    }
  }

  await h.etapa("Esperando la GPU", 0.01);
  const candado = await tomarGpu(`mpt ${proyecto.slug}`, {
    esperar: true,
    signal: h.signal,
    // Cancelar no suelta la tarjeta: MPT sigue con la tarea 3–7 min más (GPU-03). La suelta el finally.
    soltarAlCancelar: false,
    alEsperar: (quien) => {
      h.log(`GPU ocupada por: ${quien}. Esperando...`);
      void h.etapa(`Esperando la GPU (la tiene: ${quien.slice(0, 80)})`, 0.01);
    },
  });
  // La telemetría de la tarjeta (CSV y pico en el resultado) la lleva el worker para todo trabajo de GPU (GPU-10).
  let terminada = false;
  // Los materiales ya están y MPT sigue armando su video final (TER-06): Geeper importa sin esperarlo.
  let soloFalta = false;

  function liberarTarjeta() {
    if (candado && taskId && soloFalta) {
      // MPT codifica su video final con la tarjeta (NVENC): el candado sigue tomado hasta que termine,
      // pero la importación (CPU) ya no lo espera.
      void soltarCuandoTermine(taskId, candado, { log: h.log });
    } else if (candado && taskId && !terminada && h.signal.aborted) {
      // Cancelado con la tarea en marcha: la tarjeta sigue tomada hasta que MPT la suelte (tope 10 min).
      // El trabajo siguiente lo muestra como «Esperando la GPU (la tiene: mpt …)».
      h.log(`Cancelado: MPT sigue con la tarea ${taskId}; la tarjeta se suelta cuando la termine (como mucho 10 min)`);
      void soltarCuandoTermine(taskId, candado, { log: h.log });
    } else candado?.liberar();
  }

  async function esperarMateriales(taskId: string, t0: number) {
    for (;;) {
      const e = await estadoTarea(taskId);
      if (e.estado === "completa") break;
      if (e.estado === "fallida" || e.estado === "perdida") {
        terminada = true;
        throw new Error(`MPT: tarea ${taskId} ${e.estado}. ${e.detalle ?? ""}`);
      }
      // Geeper no usa el video final de MPT: con el guion, la voz y los clips en disco se importa ya.
      if (e.progreso > PROGRESO_MATERIALES && (await materialesListos(taskId))) {
        soloFalta = true;
        break;
      }
      await h.etapa(`MPT generando (${e.progreso} %, ${Math.round((Date.now() - t0) / 1000)} s)`, 0.02 + (e.progreso / 100) * 0.95);
      await dormir(5000, h.signal);
    }
  }

  try {
    if (!taskId) {
      const guion = typeof t.payload.guion === "string" ? t.payload.guion : undefined;
      const cuerpo = cuerpoVideo(proyecto.tema, Formato.parse(proyecto.formato), plantilla.datos.mpt, guion);
      taskId = await crearVideo(cuerpo, h.log);
      // Se guarda ANTES de esperar: si el worker muere, al relanzar se retoma esta misma tarea.
      await guardarPayload(t.id, { ...t.payload, mptTaskId: taskId });
      h.log(`MPT aceptó la tarea ${taskId}: ${JSON.stringify(cuerpo)}`);
    }
    const t0 = Date.now();
    await esperarMateriales(taskId, t0);
    terminada = true;
    h.log(
      soloFalta
        ? `MPT dejó listos el guion, la voz y los clips de ${taskId} en ${((Date.now() - t0) / 1000).toFixed(0)} s: se importan sin esperar su video final`
        : `MPT terminó la tarea ${taskId} en ${((Date.now() - t0) / 1000).toFixed(0)} s`,
    );
  } finally {
    liberarTarjeta();
  }
  return { resultado: { taskId }, siguiente: siguienteDe(t.payload, { taskId, ...(Array.isArray(t.payload.anuncio) ? { anuncio: t.payload.anuncio } : {}) }) };
}

async function proyectoImportar(t: Trabajo, h: Herramientas): Promise<Salida> {
  const proyecto = await db.proyecto.findUniqueOrThrow({ where: { id: t.proyectoId! } });
  const taskId = String(t.payload.taskId ?? "");
  const plantilla = await obtenerPlantilla(proyecto.plantilla);
  await h.etapa(t.payload.propio ? "Armando las escenas y los subtítulos" : "Copiando la tarea de MPT y alineando la voz (whisper, CPU)", 0.1);
  const r = await importarMpt(h, {
    anuncio: Array.isArray(t.payload.anuncio) ? t.payload.anuncio : undefined,
    proyectoId: proyecto.id,
    slug: proyecto.slug,
    nombre: proyecto.nombre,
    tema: proyecto.tema,
    formato: Formato.parse(proyecto.formato),
    plantilla,
    taskId,
    modeloImagen: t.payload.propio ? MODELO_PROPIO : await modeloImagen(),
  });
  await db.proyecto.update({ where: { id: proyecto.id }, data: { estado: "ensamblado" } });
  return { resultado: r, siguiente: siguienteDe(t.payload, { version: r.version }) };
}

async function clipMomentos(t: Trabajo, h: Herramientas): Promise<Salida> {
  const pl = t.payload;
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : undefined);
  // UX-34: buscarMomentos avisa cada paso («Bajando el video…» o «Abriendo tu video…», «Midiendo…»…).
  const r = await buscarMomentos(
    {
      src: String(pl.src ?? ""),
      top: n(pl.top), min: n(pl.min), max: n(pl.max), maxMinutos: n(pl.maxMinutos),
      idioma: typeof pl.idioma === "string" ? pl.idioma : undefined,
    },
    h.log,
    h.signal,
    (e, p) => void h.etapa(e, p).catch(() => undefined),
  );
  return { resultado: { fuente: r.fuente, candidatos: r.candidatos.length } };
}

async function clipImportar(t: Trabajo, h: Herramientas): Promise<Salida> {
  const proyecto = await db.proyecto.findUniqueOrThrow({ where: { id: t.proyectoId! } });
  const pl = t.payload;
  const encuadre = String(pl.encuadre ?? "cubrir");
  if (!(ENCUADRES as readonly string[]).includes(encuadre)) throw new Error(`Encuadre desconocido: ${encuadre}`);
  const texto = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim() : undefined);
  await h.etapa("Cortando el tramo, reencuadrando y transcribiendo (CPU)", 0.1);
  const r = await importarClip(h, {
    proyectoId: proyecto.id,
    slug: proyecto.slug,
    nombre: proyecto.nombre,
    tema: proyecto.tema,
    formato: Formato.parse(proyecto.formato),
    plantilla: await obtenerPlantilla(proyecto.plantilla),
    fuenteId: String(pl.fuenteId ?? ""),
    inicio: Number(pl.inicio),
    fin: Number(pl.fin),
    encuadre: encuadre as EncuadreClip,
    idioma: texto(pl.idioma) ?? "es",
    titulo: texto(pl.titulo),
    gancho: texto(pl.gancho),
    permiso: texto(pl.permiso),
    glosario: texto(pl.glosario),
    campania: pl.campania ? Campania.parse(pl.campania) : undefined,
    mejorarVoz: pl.mejorarVoz !== false,
  });
  await db.proyecto.update({ where: { id: proyecto.id }, data: { estado: "ensamblado" } });
  return { resultado: r, siguiente: siguienteDe(t.payload, { version: r.version }) };
}

/** La grabación de una demo, sólo si está en `_subidos/` (donde la deja /api/demos/grabacion). */
function grabacionSubida(v: unknown): string | undefined {
  if (typeof v !== "string" || !v) return undefined;
  const base = path.resolve(dirDatos(), "_subidos");
  const ruta = path.resolve(v);
  return ruta.startsWith(base + path.sep) ? ruta : undefined;
}

async function grabacionEditar(t: Trabajo, h: Herramientas): Promise<Salida> {
  const archivo = grabacionSubida(t.payload.grabacion);
  if (!archivo) throw new Error("No encuentro la grabación. Súbela otra vez.");
  const proyecto = await db.proyecto.findUniqueOrThrow({ where: { id: t.proyectoId! } });
  const r = await editarGrabacion(h, proyecto, archivo, PedidoGrabacion.parse({ ...t.payload, formato: proyecto.formato, plantilla: proyecto.plantilla }));
  await db.proyecto.update({ where: { id: proyecto.id }, data: { estado: "ensamblado" } });
  return { resultado: r, siguiente: siguienteDe(t.payload, { version: r.version }) };
}

/** Cambia las escenas hechas con IA por fotos libres de internet (procesador y red, sin tarjeta). */
async function fotosLibres(t: Trabajo, h: Herramientas): Promise<Salida> {
  const { p } = await versionDeProyecto(t.proyectoId!);
  const r = await fotosEnTodo(h, { id: t.proyectoId!, dir: h.dir, p });
  h.log(`${r.puestas} fotos puestas${r.sin.length ? `; sin foto buena: escenas ${r.sin.join(", ")}` : ""} → versión ${r.version}`);
  return { resultado: r, siguiente: siguienteDe(t.payload, { version: r.version }) };
}

/** Anuncios → «Mira qué le funciona a otros» (paso 1, CPU): perfiles, videos que se dispararon y su comienzo. */
async function anunciosEspiar(t: Trabajo, h: Herramientas): Promise<Salida> {
  const campanaId = String(t.payload.campanaId ?? "");
  const busqueda = String(t.payload.busqueda ?? "");
  try {
    const r = await espiar(campanaId, busqueda, h);
    return { resultado: r, siguiente: siguienteDe(t.payload, { campanaId, busqueda }) };
  } catch (e) {
    await marcarFallo(campanaId, busqueda, h.signal.aborted ? "Se canceló la búsqueda." : e instanceof Error ? e.message : String(e));
    throw e;
  }
}

/** Paso 2 (fila de la tarjeta): el modelo local lee el texto en pantalla y arma las plantillas. */
async function anunciosPlantillas(t: Trabajo, h: Herramientas): Promise<Salida> {
  const campanaId = String(t.payload.campanaId ?? "");
  const busqueda = String(t.payload.busqueda ?? "");
  try {
    return { resultado: await sacarPlantillas(campanaId, busqueda, h) };
  } catch (e) {
    await marcarFallo(campanaId, busqueda, h.signal.aborted ? "Se canceló la búsqueda." : e instanceof Error ? e.message : String(e));
    throw e;
  }
}

/** «Lo que nadie está contando» (fila de la tarjeta). */
async function anunciosHuecos(t: Trabajo, h: Herramientas): Promise<Salida> {
  return { resultado: await buscarHuecos(String(t.payload.campanaId ?? ""), String(t.payload.busqueda ?? ""), h) };
}

async function demoCrear(t: Trabajo, h: Herramientas): Promise<Salida> {
  const proyecto = await db.proyecto.findUniqueOrThrow({ where: { id: t.proyectoId! } });
  const pl = t.payload;
  const formato = proyecto.formato === "16:9" ? "16:9" : "9:16";
  const r = await importarDemo(h, {
    proyectoId: proyecto.id,
    slug: proyecto.slug,
    nombre: proyecto.nombre,
    tema: proyecto.tema,
    formato,
    plantilla: await obtenerPlantilla(proyecto.plantilla),
    url: String(pl.url ?? ""),
    estilo: pl.estilo === "plano" ? "plano" : "3d",
    texto: String(pl.texto ?? ""),
    historia: pl.historia === "clic" || pl.historia === "scroll" ? pl.historia : undefined,
    propio: pl.propio === true,
    grabacion: grabacionSubida(pl.grabacion),
  });
  await db.proyecto.update({ where: { id: proyecto.id }, data: { estado: "ensamblado" } });
  return { resultado: r, siguiente: siguienteDe(t.payload, { version: r.version }) };
}

async function visualReencuadrar(t: Trabajo, h: Herramientas): Promise<Salida> {
  const escena = String(t.payload.escena ?? "");
  const layout = t.payload.layout === "cara" ? "cara" : "react";
  await h.etapa(`Buscando la cara (${layout}, CPU)`, 0.1);
  const { p } = await versionDeProyecto(t.proyectoId!);
  const r = await reencuadrarEscena(h, t.proyectoId!, p, escena, layout);
  return { resultado: r, siguiente: siguienteDe(t.payload, { version: r.version }) };
}

/** Las escenas de `payload.escenas` (rehacer varias en un solo trabajo, GPU-07), sin repetir; null si no hay. */
export function escenasDelPedido(payload: Payload): string[] | null {
  const l = Array.isArray(payload.escenas) ? payload.escenas.filter((x): x is string => typeof x === "string" && x.length > 0) : [];
  return l.length ? [...new Set(l)] : null;
}

const palabrasDe = (s: string) => s.split(/\s+/).filter(Boolean).join(" ");

async function vozRegenerar(t: Trabajo, herramientas: Herramientas): Promise<Salida> {
  const h = conEspera(herramientas);
  const escena = typeof t.payload.escena === "string" ? t.payload.escena : null;
  const { p } = await versionDeProyecto(t.proyectoId!);
  // Una voz diseñada (VoxCPM2) espera la tarjeta: en la fila «voz» frenaría importar, clips y demos (GPU-06).
  if (p.voz.motor === "voxcpm" && (t.motor ?? "voz") === "voz") throw new CambiarDeFila("tarjeta", "En cola: espera la tarjeta de video (voz diseñada)");
  // Una voz de estudio usa toda la tarjeta (Wan2GP): espera en la fila de MPT y Wan.
  if (p.voz.motor === "wan2gp" && (t.motor ?? "voz") !== "mpt") throw new CambiarDeFila("mpt", "En cola: espera la tarjeta de video (voz de estudio)");
  // Una voz de estudio dice escena por escena (cada modelo tiene un tope de segundos por toma), todas en
  // una sola carga del modelo.
  const varias = escenasDelPedido(t.payload) ?? (!escena && p.voz.motor === "wan2gp" ? escenasEnLinea(p).map((e) => e.escena.id) : null);
  if (varias) return vozRegenerarVarias(t, h, varias);
  await h.etapa(escena ? `Voz nueva para ${escena} y subtítulos realineados` : "Voz nueva del guion completo y subtítulos realineados", 0.1);
  const r = await regenerarVoz(h, t.proyectoId!, p, escena);
  return { resultado: r, siguiente: siguienteDe(t.payload, { version: r.version }) };
}

/**
 * Voz nueva de varias escenas en un solo trabajo (GPU-07): con una voz diseñada, VoxCPM2 carga una sola
 * vez para todas (antes, 60–95 s de carga por escena) y el video se renderiza una sola vez, al final.
 * Cada escena se guarda sobre la versión de ese momento, como al rehacer una sola; si la persona quitó
 * una escena mientras tanto, se salta.
 */
async function vozRegenerarVarias(t: Trabajo, h: Herramientas, escenas: string[]): Promise<Salida> {
  const { p } = await versionDeProyecto(t.proyectoId!);
  if (p.voz.motor === "voxcpm") {
    await h.etapa(`Voz nueva de ${escenas.length} escenas (una sola carga de la voz diseñada)`, 0.05);
    const textos = escenas.flatMap((id) => (p.escenas[id] ? [palabrasDe(textoADecir(p.escenas[id]))] : []));
    await adelantarVoxcpm(h, textos, p.voz.voz);
  }
  if (p.voz.motor === "wan2gp") {
    await h.etapa(`Voz nueva de ${escenas.length} escenas (una sola carga del modelo de voz)`, 0.05);
    const textos = escenas.flatMap((id) => (p.escenas[id] ? [palabrasDe(textoADecir(p.escenas[id]))] : []));
    await adelantarEstudio(h, textos, p.voz.voz, p.voz.idioma);
  }
  let ultima: { version: number; asset: string } | null = null;
  const hechas: string[] = [];
  for (const [i, id] of escenas.entries()) {
    const { p: ahora } = await versionDeProyecto(t.proyectoId!);
    if (!ahora.escenas[id]) {
      h.log(`La escena ${id} ya no está en el video: se salta.`);
      continue;
    }
    await h.etapa(`Voz nueva de la escena ${i + 1} de ${escenas.length} y subtítulos realineados`, 0.1 + (0.85 * i) / escenas.length);
    ultima = await regenerarVoz(h, t.proyectoId!, ahora, id);
    hechas.push(id);
  }
  if (!ultima) throw new Error("Esas escenas ya no están en el video: no hubo voz que rehacer.");
  return { resultado: { ...ultima, escenas: hechas }, siguiente: siguienteDe(t.payload, { version: ultima.version }) };
}

async function efectoGenerar(t: Trabajo, h: Herramientas): Promise<Salida> {
  const pl = t.payload;
  let prompt = String(pl.prompt ?? "");
  if (!prompt) {
    await h.etapa("Entendiendo qué sonido quieres (IA local)", 0.05);
    prompt = await describirEnIngles(String(pl.descripcion ?? ""), h);
    h.log(`Descripción para el modelo: ${prompt}`);
  }
  await h.etapa("Creando el sonido (tarjeta de video; la primera carga tarda 1.5 min aprox.)", 0.2);
  const e = await generarEfecto(h, { nombre: String(pl.nombre ?? "Efecto"), prompt, segundos: Number(pl.segundos ?? 3) });
  await h.etapa("Agregándolo al video", 0.95);
  const inicio = Number(pl.inicio ?? 0);
  const { p } = await versionDeProyecto(t.proyectoId!);
  const nuevo = await agregarEfecto(h.dir, p, e, inicio);
  const version = await guardarProyecto(t.proyectoId!, nuevo, `Efecto de sonido «${e.nombre}» en ${inicio.toFixed(1)} s`);
  await registrarAssetsEnDb(t.proyectoId!, nuevo);
  return { resultado: { version, efecto: e.id } };
}

/** Música a la medida (ACE-Step en Wan2GP): la crea y la pone en lugar de la que hubiera. */
async function musicaGenerar(t: Trabajo, h: Herramientas): Promise<Salida> {
  const pedido = PedidoMusica.parse(t.payload.pedido);
  await h.etapa(pedido.descripcion ? "Entendiendo cómo quieres la música (IA local)" : "Esperando la tarjeta de video", 0.02);
  const { p } = await versionDeProyecto(t.proyectoId!);
  const r = await crearMusica(conAvance(h, "Componiendo"), p, pedido);
  await h.etapa("Poniéndola en el video", 0.97);
  const version = await guardarProyecto(t.proyectoId!, r.p, `Música creada: «${r.nombre}»`);
  await registrarAssetsEnDb(t.proyectoId!, r.p);
  return { resultado: { version, nombre: r.nombre }, siguiente: siguienteDe(t.payload, { version }) };
}

/** Imagen de una escena con IA: crear una nueva o retocar la que se ve, y ponerla en la escena. */
async function escenaImagen(t: Trabajo, h: Herramientas): Promise<Salida> {
  const pedido = PedidoImagenEscena.parse(t.payload.pedido);
  await h.etapa("Esperando la tarjeta de video", 0.01);
  const { p } = await versionDeProyecto(t.proyectoId!);
  const r = await generarImagenEscena(conAvance(h, pedido.modo === "crear" ? "Dibujando" : "Retocando"), t.proyectoId!, p, String(t.payload.escena ?? ""), pedido);
  h.log(`Imagen de la escena lista → versión ${r.version}`);
  return { resultado: r, siguiente: siguienteDe(t.payload, { version: r.version }) };
}

/** Un pedido de ArtCraft (Media): imagen o video con los modelos de esta PC; ArtCraft lo recoge de la puerta. */
async function artcraftGenerar(t: Trabajo, h: Herramientas): Promise<Salida> {
  await h.etapa("Esperando la tarjeta de video", 0.01);
  return { resultado: await generarParaArtcraft(conAvance(h, "Generando"), t.id, t.payload) };
}

/** Una voz de Kokoro (ArtCraft o «Música y voz»): con el procesador, sin esperar a la tarjeta. */
async function artcraftVoz(t: Trabajo, h: Herramientas): Promise<Salida> {
  await h.etapa((t.payload.plan as { modo?: string } | undefined)?.modo === "mejorar" ? "Mejorando el audio (con el procesador)" : "Leyendo el texto en voz alta (con el procesador)", 0.05);
  return { resultado: await generarParaArtcraft(conAvance(h, "Leyendo"), t.id, t.payload) };
}

/** Varias fotos a la vez (fotos-lote.ts), con el procesador. */
async function fotosLote(t: Trabajo, h: Herramientas): Promise<Salida> {
  return { resultado: await arreglarFotos({ ...h, etapa: (texto, avance) => h.etapa(texto, avance) }, t.id, t.payload) };
}

/** Quitar el fondo de una imagen que pidió ArtCraft: con el procesador, sin esperar a la tarjeta. */
async function artcraftFondo(t: Trabajo, h: Herramientas): Promise<Salida> {
  await h.etapa("Quitando el fondo (con el procesador)", 0.05);
  return { resultado: await quitarFondoParaArtcraft(conAvance(h, "Quitando el fondo"), t.id, t.payload) };
}

/** De foto a 3D: un modelo 3D (GLB) de una foto, con ComfyUI (foto3d.ts). */
async function foto3dCrear(t: Trabajo, h: Herramientas): Promise<Salida> {
  await h.etapa("Esperando la tarjeta de video", 0.01);
  let ultima = "";
  const resultado = await crearFoto3d({ ...h, avanzar: (a) => { if (a.etapa !== ultima) void h.etapa((ultima = a.etapa), a.avance); } }, t.id, t.payload);
  const { liviano } = t.payload.foto3d as PedidoFoto3d;
  if (liviano && resultado.medios[0]) await encolarLiviano(resultado.medios[0], liviano, `${t.id}-liviano`, "foto3d").catch((e: Error) => h.log(`No se pudo pedir la versión liviana: ${e.message}`)); // el modelo ya está guardado
  return { resultado };
}

/** La versión liviana de un modelo 3D: Blender con el procesador (liviano3d.ts). */
async function modelo3dLiviano(t: Trabajo, h: Herramientas): Promise<Salida> {
  return { resultado: await crearLiviano({ ...h, avanzar: (etapa, avance) => void h.etapa(etapa, avance) }, t.id, t.payload) };
}

/** Bajar los modelos de IA que faltan (o los pedidos en `ids`), sin la tarjeta (bajar-modelos.ts). */
async function modelosBajar(t: Trabajo, h: Herramientas): Promise<Salida> {
  const ids = Array.isArray(t.payload.ids) ? t.payload.ids.map(String) : undefined;
  const r = await bajarModelos({
    ...h,
    avance: (n, total, nombre) => h.etapa(nombre ? `Bajando ${nombre} (${n + 1} de ${total})` : "Revisando lo bajado", total ? Math.min(0.99, 0.02 + (0.97 * n) / total) : 0.99),
  }, ids);
  if (r.fallidos.length && !r.bajados.length) throw new Error(`No se pudo bajar: ${r.fallidos.map((f) => `${f.nombre} (${f.motivo})`).join("; ")}`);
  return { resultado: r };
}

/** Las muestras de las voces de estudio de un idioma, para elegir escuchándolas (voces-estudio.ts). */
async function vozMuestras(t: Trabajo, h: Herramientas): Promise<Salida> {
  await h.etapa("Creando las muestras de las voces de estudio (tarjeta de video)", 0.02);
  let ultima = "";
  const decir = (e: string, avance: number) => { if (e !== ultima) void h.etapa((ultima = e), avance); };
  const avisos = {
    // El modelo de voz pesa unos 2 GB; sólo se baja la primera vez.
    alAvanzar: (a: Avance) => {
      if (a.fase === "descargando") decir(etapaDePlano(a), 0.02 + 0.13 * Math.min(1, (a.bytes ?? 0) / 2.2e9));
      else if (a.fase === "esperando") decir(etapaDePlano(a), 0.02);
      else if (a.fase === "cargando") decir(etapaDePlano(a), 0.15);
    },
    alContar: (hechas: number, total: number) => decir(`Listas ${hechas} de ${total} muestras`, 0.15 + (0.84 * hechas) / total),
  };
  return { resultado: await crearMuestrasEstudio({ ...h, ...avisos }, String(t.payload.idioma ?? "es"), t.payload.voz ? String(t.payload.voz) : undefined) };
}

/** Los sonidos listos que faltan en la biblioteca, en un solo proceso de MOSS (una carga del modelo, GPU-05). */
async function efectosPreparar(_t: Trabajo, h: Herramientas): Promise<Salida> {
  const faltan = await presetsQueFaltan();
  if (!faltan.length) {
    h.log("Los sonidos listos ya están todos en la biblioteca: no se usa la tarjeta de video.");
    return { resultado: { generados: 0, fallidos: [] } };
  }
  await h.etapa(`Creando ${faltan.length} sonidos listos (tarjeta de video; unos ${Math.ceil(1.5 + faltan.length / 6)} min)`, 0.1);
  const r = await generarEfectos(h, faltan);
  return { resultado: { generados: r.generados, fallidos: r.fallidos, medidas: r.medidas } };
}

async function vozDisenar(t: Trabajo, h: Herramientas): Promise<Salida> {
  await h.etapa("Creando 3 voces que cumplan la descripción (VoxCPM2, tarjeta de video)", 0.1);
  const r = await disenarVoz(h, String(t.payload.propuesta ?? ""), String(t.payload.descripcion ?? ""));
  return { resultado: r };
}

async function vozClonar(t: Trabajo, h: Herramientas): Promise<Salida> {
  await h.etapa("Aprendiendo tu voz de la grabación", 0.1);
  const c = t.payload.consentimiento as { texto: string; fecha: string } | undefined;
  if (!c?.fecha) throw new Error("Falta la confirmación de que la voz es tuya o tienes permiso.");
  const voz = await aprenderVozPropia({
    carpeta: String(t.payload.carpeta ?? ""), nombre: String(t.payload.nombre ?? "Mi voz"),
    idioma: String(t.payload.idioma ?? "es"), consentimiento: c, log: h.log, signal: h.signal,
  });
  return { resultado: { voz: { id: voz.id, nombre: voz.nombre } } };
}

async function proyectoTraducir(t: Trabajo, h: Herramientas): Promise<Salida> {
  const idioma = IdiomaTraduccion.parse(t.payload.idioma);
  try {
    const r = await traducirProyecto(h, t.proyectoId!, String(t.payload.origen ?? ""), idioma);
    await db.proyecto.update({ where: { id: t.proyectoId! }, data: { estado: "ensamblado" } });
    return { resultado: r, siguiente: siguienteDe(t.payload, { version: r.version }) };
  } catch (e) {
    await db.proyecto.update({ where: { id: t.proyectoId! }, data: { estado: "fallido" } });
    throw e;
  }
}

/** Lo que ve la persona en Trabajos mientras se anima una escena. */
export function etapaDePlano(a: Avance): string {
  switch (a.fase) {
    case "esperando":
      return `Esperando la tarjeta de video (la usa ${a.quien})`;
    case "descargando":
      return `Bajando el modelo (sólo la primera vez): ${(a.bytes! / 1024 ** 3).toFixed(1)} GB`;
    case "cargando":
      return "Cargando el modelo en la GPU";
    case "codificando":
      return "Preparando la imagen";
    case "generando":
      if (a.ventanas && a.ventanas > 1) return `Generando: parte ${a.ventana} de ${a.ventanas}${a.pasos ? `, paso ${a.paso} de ${a.pasos}` : ""}`;
      return a.pasos ? `Animando: paso ${a.paso} de ${a.pasos}` : "Animando";
    case "decodificando":
      return "Armando el video";
    default:
      return "Guardando el plano";
  }
}

async function planoGenerar(t: Trabajo, h: Herramientas): Promise<Salida> {
  const escena = String(t.payload.escena ?? "");
  const opciones = (t.payload.opciones ?? {}) as OpcionesPlano;
  await h.etapa("Esperando la GPU (pausa la IA de MPT mientras anima)", 0.01);
  const { p } = await versionDeProyecto(t.proyectoId!);
  let ultima = "";
  const r = await generarPlanoEscena(
    { ...h, alAvanzar: (a) => {
      const e = etapaDePlano(a);
      if (e !== ultima) void h.etapa((ultima = e), a.avance);
    } },
    t.proyectoId!, p, escena, opciones,
  );
  h.log(`Escena animada en ${r.segundos} s → versión ${r.version}`);
  return { resultado: r, siguiente: siguienteDe(t.payload, { version: r.version }) };
}

/** Para la voz, que dice sus propias etapas: sólo avisa la espera de la tarjeta y, al tocarle, vuelve a la etapa que había. */
export function conEspera(h: Herramientas) {
  let etapa = "";
  let progreso = 0;
  let esperando = false;
  return {
    ...h,
    etapa: (e: string, p: number) => h.etapa((etapa = e), (progreso = p)),
    alAvanzar: (a: Avance) => {
      if (a.fase !== "esperando" && !esperando) return;
      esperando = a.fase === "esperando";
      void h.etapa(esperando ? etapaDePlano(a) : etapa, progreso);
    },
  };
}

/** El avance de Wan2GP en palabras, para los trabajos de avatar. */
function conAvance(h: Herramientas, verbo: string) {
  let ultima = "";
  return {
    ...h,
    alAvanzar: (a: Avance) => {
      const e = a.fase === "generando"
        ? a.ventanas && a.ventanas > 1 ? `${verbo}: parte ${a.ventana} de ${a.ventanas}` : a.pasos ? `${verbo}: paso ${a.paso} de ${a.pasos}` : verbo
        : etapaDePlano(a).replace("Guardando el plano", "Guardando");
      if (e !== ultima) void h.etapa((ultima = e), a.avance);
    },
  };
}

/**
 * Para los trabajos de varias etapas: Wan2GP cuenta cada corrida desde cero, así que su avance se reparte en el
 * tramo de la etapa (`avance` → `hasta`). Así el porcentaje es del trabajo entero, nunca baja y se puede estimar cuánto falta.
 */
export function porTramos(h: Herramientas) {
  let [verbo, desde, fin] = ["Trabajando", 0, 0];
  let tope = 0;
  const etapa = (texto: string, avance = 0) => h.etapa(texto, (tope = Math.max(tope, avance)));
  return {
    ctx: conAvance({ ...h, etapa: (texto, avance) => etapa(texto.replace(/^Trabajando/, verbo), desde + (fin - desde) * (avance ?? 0)) }, "Trabajando"),
    empezar: async (texto: string, avance: number, hasta = avance) => {
      [verbo, desde, fin] = [texto, avance, hasta];
      await etapa(texto, avance);
    },
  };
}

async function avatarProponer(t: Trabajo, h: Herramientas): Promise<Salida> {
  await h.etapa("Esperando la GPU (pausa la IA de MPT mientras dibuja)", 0.01);
  return { resultado: await generarPropuesta(conAvance(h, "Dibujando"), String(t.payload.propuesta ?? "")) };
}

async function avatarRetocar(t: Trabajo, h: Herramientas): Promise<Salida> {
  await h.etapa("Esperando la GPU (pausa la IA de MPT mientras retoca)", 0.01);
  const semilla = typeof t.payload.semilla === "number" ? t.payload.semilla : undefined;
  const a = await retocarAvatar(conAvance(h, "Retocando"), String(t.payload.avatar ?? ""), String(t.payload.instruccion ?? ""), semilla);
  return { resultado: { avatar: a.id, versiones: a.versiones.length } };
}

/** Su cuerpo en 3D, con esqueleto y movimientos (avatar3d.ts). */
async function avatarEn3d(t: Trabajo, h: Herramientas): Promise<Salida> {
  const { ctx, empezar } = porTramos(h);
  let ultima = "";
  const avanzar = (a: { etapa: string; avance: number }) => { if (a.etapa !== ultima) void ctx.etapa((ultima = a.etapa), a.avance); };
  return { resultado: await crearAvatar3d({ ...ctx, avanzar }, t.id, t.payload, empezar) };
}

/** Mejorar el retrato: es una pasada de post-proceso (ampliar en CPU), no espera la tarjeta. */
async function avatarMejorar(t: Trabajo, h: Herramientas): Promise<Salida> {
  const a = await mejorarAvatar(h, String(t.payload.avatar ?? ""), mejoraDePayload(t.payload));
  return { resultado: { avatar: a.id, versiones: a.versiones.length } };
}

async function presentadorGenerar(t: Trabajo, h: Herramientas): Promise<Salida> {
  await h.etapa("Esperando la GPU (pausa la IA de MPT mientras el avatar habla)", 0.01);
  const { p } = await versionDeProyecto(t.proyectoId!);
  const r = await generarPresentador(conAvance(h, "Haciendo hablar al avatar"), t.proyectoId!, p, t.payload.opciones as OpcionesPresentador);
  h.log(`Presentador listo en ${r.segundos} s → versión ${r.version}`);
  return { resultado: r, siguiente: siguienteDe(t.payload, { version: r.version }) };
}

async function avatarActuar(t: Trabajo, h: Herramientas): Promise<Salida> {
  const pedido = PedidoActuar.parse(t.payload.pedido);
  await h.etapa("Poniendo a tu avatar en la escena", 0.01);
  const { p } = await versionDeProyecto(t.proyectoId!);
  const r = await actuarEscena(conAvance(h, pedido.tipo === "habla" ? "Haciendo hablar al avatar" : "Animando al avatar"), t.proyectoId!, p, String(t.payload.escena ?? ""), pedido);
  h.log(`Avatar en la escena → versión ${r.version}`);
  return { resultado: r, siguiente: siguienteDe(t.payload, { version: r.version }) };
}

async function avatarStreamer(t: Trabajo, h: Herramientas): Promise<Salida> {
  const pedido = PedidoStreamer.parse(t.payload.pedido);
  await h.etapa("Preparando a tu avatar sobre fondo verde", 0.01);
  const { p } = await versionDeProyecto(t.proyectoId!);
  const r = await streamerAvatar(conAvance(h, "Haciendo hablar al avatar"), t.proyectoId!, p, pedido);
  h.log(`Avatar streamer → versión ${r.version}`);
  return { resultado: r, siguiente: siguienteDe(t.payload, { version: r.version }) };
}

/** «Tu avatar en el video»: protagoniza todo el video en un solo set, de corrido (protagonista.ts). */
async function avatarEscenas(t: Trabajo, h: Herramientas): Promise<Salida> {
  const fila = await db.proyecto.findUniqueOrThrow({ where: { id: t.proyectoId! } });
  const elegido = await leerAvatarDelVideo(fila.slug);
  if (!elegido) return { resultado: { escenas: [] }, siguiente: siguienteDe(t.payload) };
  const r = await protagonizarVideo(conAvance(h, "Tu avatar"), t.proyectoId!, elegido, (a) => h.etapa(a.etapa, a.avance));
  h.log(r.escenas.length ? `Tu avatar protagoniza las escenas ${r.escenas.join(", ")} (${r.tomas === 1 ? "una toma" : `${r.tomas} tomas`})` : "Tu avatar no pudo entrar en el video: queda con las imágenes");
  return { resultado: r, siguiente: siguienteDe(t.payload) };
}

/** Las imágenes de cada escena. Si la persona quiso verlas antes, los pasos que faltan esperan su sí (dibujos.ts). */
async function escenasDibujar(t: Trabajo, h: Herramientas): Promise<Salida> {
  const fila = await db.proyecto.findUniqueOrThrow({ where: { id: t.proyectoId! } });
  await h.etapa("Dibujando las escenas", 0.01);
  const r = await dibujarEscenas(conAvance(h, "Dibujando"), fila.id, fila.slug, t.payload.cadena ?? []);
  return { resultado: r, siguiente: r.espera ? undefined : siguienteDe(t.payload) };
}

/** Video nuevo «Equilibrado» o «Lo más real posible»: cada escena de MPT pasa a video (animar-escenas.ts). */
async function escenasAnimar(t: Trabajo, h: Herramientas): Promise<Salida> {
  const fila = await db.proyecto.findUniqueOrThrow({ where: { id: t.proyectoId! } });
  const r = await animarEscenasDelVideo(conAvance(h, "Animando"), t.proyectoId!, fila.slug, async (a) => {
    if (a.paso === "imagenes") return void (await h.etapa(`Dibujando las imágenes de las ${a.total} escenas con el modelo elegido`, 0.01));
    await h.etapa(`${a.paso === "segunda-pasada" ? "Segunda pasada de" : "Animando"} la escena ${a.numero} (${a.indice + 1} de ${a.total})`, a.indice / Math.max(1, a.total));
  });
  h.log(r.hechas.length ? `Escenas animadas: ${r.hechas.join(", ")}` : "No había escenas para animar");
  return { resultado: r, siguiente: siguienteDe(t.payload) };
}

async function accionCrear(t: Trabajo, h: Herramientas): Promise<Salida> {
  const { ctx, empezar } = porTramos(h);
  return { resultado: await crearAccion(ctx, t.proyectoId!, PedidoAccion.parse(t.payload.pedido), empezar) };
}

async function modeloCrear(t: Trabajo, h: Herramientas): Promise<Salida> {
  const { ctx, empezar } = porTramos(h);
  const resultado = await crearVideoModelo(ctx, t.proyectoId!, PedidoModelo.parse(t.payload.pedido), empezar);
  return { resultado, siguiente: siguienteDe(t.payload, MUSICA_MODELO) };
}

async function oneShotCrear(t: Trabajo, h: Herramientas): Promise<Salida> {
  const pedido = PedidoOneShot.parse(t.payload.pedido);
  const { ctx, empezar } = porTramos(h);
  const resultado = await crearOneShot(ctx, t.proyectoId!, pedido, String(t.payload.modelo), empezar, PersonaOneShot.optional().parse(t.payload.persona), GrupoZ.array().default([]).parse(t.payload.elementos));
  return { resultado, siguiente: siguienteDe(t.payload, { pedido: { animo: pedido.animo } }) };
}

async function fotoVideo(t: Trabajo, h: Herramientas): Promise<Salida> {
  const pedido = PedidoFotoVideo.parse(t.payload.pedido);
  const { ctx, empezar } = porTramos(h);
  const resultado = await crearFotoVideo(ctx, t.proyectoId!, pedido, empezar);
  return { resultado, siguiente: siguienteDe(t.payload, { pedido: { animo: pedido.animo } }) };
}

async function escenaRehacer(t: Trabajo, h: Herramientas): Promise<Salida> {
  const pedido = PedidoRehacer.parse(t.payload.pedido);
  await h.etapa(pedido.tipo === "persona" ? "Buscando a la persona en cada cuadro" : "Preparando la toma", 0.01);
  const { p } = await versionDeProyecto(t.proyectoId!);
  const r = await rehacerEscena(conAvance(h, pedido.tipo === "persona" ? "Cambiando la persona" : pedido.tipo === "camara" ? "Moviendo la cámara" : "Haciéndola más real"), t.proyectoId!, p, String(t.payload.escena ?? ""), pedido);
  h.log(`Toma rehecha en ${r.segundos} s → versión ${r.version}`);
  return { resultado: r, siguiente: siguienteDe(t.payload, { version: r.version }) };
}

async function workflowCorrer(t: Trabajo, h: Herramientas): Promise<Salida> {
  await h.etapa("Esperando la GPU", 0.01);
  let ultima = "";
  const c = await correrWorkflow(
    { ...h, avanzar: (a) => { if (a.etapa !== ultima) void h.etapa((ultima = a.etapa), a.avance); } },
    String(t.payload.corrida ?? ""),
    await pedidoEnIngles(PedidoWorkflow.parse(t.payload.pedido), h),
  );
  h.log(`Workflow listo en ${c.segundos} s: ${c.salidas.map((s) => s.archivo).join(", ")}`);
  return { resultado: { corrida: c.id, salidas: c.salidas.length } };
}

async function invitacionFoto(t: Trabajo, h: Herramientas): Promise<Salida> {
  await h.etapa("Esperando la GPU (pausa la IA de MPT mientras dibuja)", 0.01);
  return { resultado: await generarFotosInvitacion(conAvance(h, "Dibujando la foto"), t.payload) };
}

async function invitacionFondo(t: Trabajo, h: Herramientas): Promise<Salida> {
  await h.etapa("Esperando la GPU (pausa la IA de MPT mientras dibuja)", 0.01);
  return { resultado: await generarFondosInvitacion(conAvance(h, "Dibujando el fondo"), t.payload) };
}

async function invitacionEfecto(t: Trabajo, h: Herramientas): Promise<Salida> {
  await h.etapa("Esperando la GPU (pausa la IA de MPT mientras dibuja)", 0.01);
  return { resultado: await generarEfectoInvitacion(conAvance(h, "Dibujando las figuras"), t.payload) };
}

async function invitacionQr(t: Trabajo, h: Herramientas): Promise<Salida> {
  await h.etapa("Preparando el QR con dibujo", 0.01);
  return { resultado: await generarQrInvitacion({ log: h.log, signal: h.signal, avanzar: (e, a) => void h.etapa(e, a) }, t.payload) };
}

async function camara3dGenerar(t: Trabajo, h: Herramientas): Promise<Salida> {
  const { p } = await versionDeProyecto(t.proyectoId!);
  let ultima = "";
  const r = await generarCamara3dEscena(
    { ...h, avanzar: (e, a) => { if (e !== ultima) void h.etapa((ultima = e), a); } },
    t.proyectoId!, p, String(t.payload.escena ?? ""), (t.payload.opciones ?? {}) as OpcionesCamara3d,
  );
  h.log(`Cámara 3D (${r.movimiento}) en ${r.segundos} s → versión ${r.version}`);
  return { resultado: r, siguiente: siguienteDe(t.payload, { version: r.version }) };
}

async function escena3dCrear(t: Trabajo, h: Herramientas): Promise<Salida> {
  let ultima = "";
  const c = await crearEscena3d(
    { log: h.log, signal: h.signal, avanzar: (a) => { if (a.etapa !== ultima) void h.etapa((ultima = a.etapa), a.avance); } },
    String(t.payload.corrida ?? ""),
    { desdeBlend: t.payload.desdeBlend === true },
  );
  h.log(`Escena 3D lista en ${c.segundos} s (${c.dispositivo ?? "?"})`);
  // Pedida desde una escena del editor: se pone sola ahí (versión nueva; se deshace desde el historial).
  const escena = typeof t.payload.escena === "string" ? t.payload.escena : null;
  if (t.proyectoId && escena) {
    const version = await usarEscena3d(c.id, t.proyectoId, escena);
    h.log(`Puesta en la escena ${escena} → versión ${version}`);
    return { resultado: { corrida: c.id, version } };
  }
  return { resultado: { corrida: c.id } };
}

async function blenderRehacer(t: Trabajo, h: Herramientas): Promise<Salida> {
  let ultima = "";
  const r = await rehacerEscenaDesdeBlend(
    { log: h.log, signal: h.signal, avanzar: (etapa, avance) => { if (etapa !== ultima) void h.etapa((ultima = etapa), avance); } },
    t.proyectoId!,
    String(t.payload.escena ?? ""),
  );
  h.log(`Escena ${r.numero} con tus cambios de Blender en ${r.segundos} s → versión ${r.version}`);
  return { resultado: r, siguiente: siguienteDe(t.payload, { version: r.version }) };
}

async function renderEntregarEj(t: Trabajo, h: Herramientas): Promise<Salida> {
  const version = typeof t.payload.version === "number" ? t.payload.version : undefined;
  const r = await renderEntregar(h, t.proyectoId!, t.id, version);
  if (!r.aprobado) h.log("El render no pasó el QC: revisa el informe en el proyecto.");
  return { resultado: r };
}

async function publicarSubirEj(t: Trabajo, h: Herramientas): Promise<Salida> {
  try {
    const resultado = await publicarSubir(t.id, t.payload, {
      log: h.log,
      etapa: h.etapa,
      signal: h.signal,
      guardar: async (payload) => {
        t.payload = payload;
        await guardarPayload(t.id, payload);
      },
    });
    return { resultado };
  } finally {
    // Publicada, fallida, cancelada o en espera: la consola Dimerso lo ve en su calendario. Se envía
    // después, sin esperar (no frena ni rompe la publicación).
    avisarCambioDeCampanas();
  }
}

/** «Tus juegos de consola»: copia el disco subido y saca sus texturas y sonidos (CPU). */
async function consolaAbrir(t: Trabajo, h: Herramientas): Promise<Salida> {
  const id = String(t.payload.juego ?? "");
  await h.etapa("Leyendo el disco", 0.01);
  const m = await abrirJuegoConsola(id, { log: h.log, etapa: h.etapa, signal: h.signal });
  return { resultado: { juego: id, texturas: m.texturas, sonidos: m.sonidos } };
}

async function programaInstalar(t: Trabajo, h: Herramientas): Promise<Salida> {
  const nombre = typeof t.payload.programa === "string" ? t.payload.programa : null;
  // Sin programa: sólo preparar CLI-Hub (la primera vez).
  await h.etapa(nombre ? `Instalando ${nombre}` : "Preparando los programas", 0.1);
  if (nombre) await instalarPrograma(nombre, h.log, h.signal);
  else await prepararHub(h.log, h.signal);
  return { resultado: { programa: nombre, instalado: true } };
}

/** Una orden que la persona confirmó en «Programas». Si el programa usa la tarjeta, espera el candado. */
async function programaCorrer(t: Trabajo, h: Herramientas): Promise<Salida> {
  const nombre = String(t.payload.programa ?? "");
  // La ruta eligió la fila: «programa.tarjeta» es lo que usa la tarjeta (programas-texto.ts, usaTarjeta).
  const candado = t.tipo === "programa.tarjeta"
    ? (await h.etapa("Esperando la tarjeta gráfica", 0.01),
      await tomarGpu(`programa ${nombre}`, { esperar: true, signal: h.signal, alEsperar: (quien) => void h.etapa(`Esperando la tarjeta (la tiene: ${quien.slice(0, 80)})`, 0.01) }))
    : null;
  try {
    await h.etapa(`${nombre}: trabajando`, 0.2);
    return { resultado: await correrOrden(nombre, t.payload.args, { log: h.log, signal: h.signal }) };
  } finally {
    candado?.liberar();
  }
}

/** Crear, cambiar o arreglar un juego (juegos.ts): toda la tarjeta, agente de OpenGame y revisión. */
async function juegoTrabajar(t: Trabajo, h: Herramientas): Promise<Salida> {
  const id = IdJuego.parse(t.payload.juego);
  const cambio = t.tipo === "juego.cambiar" && typeof t.payload.cambio === "string" ? t.payload.cambio : undefined;
  const motor = t.payload.motor === "rapido" || t.payload.motor === "calidad" ? t.payload.motor : undefined;
  const r = await trabajarJuego(id, { cambio, arreglar: t.tipo === "juego.arreglar", motor }, { log: h.log, etapa: h.etapa, signal: h.signal });
  return { resultado: { juego: id, ...r } };
}

async function juegoInstalar(_t: Trabajo, h: Herramientas): Promise<Salida> {
  await instalarJuegos(h.log, h.etapa, h.signal);
  return { resultado: { instalado: true } };
}

async function bragCrear(t: Trabajo, h: Herramientas): Promise<Salida> {
  const pedido = PedidoBrag.parse(t.payload);
  const hecho = await crearBrag(t.id, pedido, { log: h.log, etapa: h.etapa, signal: h.signal });
  // El video ya está hecho: aparece también en «Mis videos». Si eso falla, el video sigue en su lista.
  let proyecto: { id: string; slug: string } | null = null;
  try {
    const salida = path.join(dirBrag(t.id), "salida");
    const texto = hecho.archivos.includes("share-copy.txt") ? await fs.readFile(path.join(salida, "share-copy.txt"), "utf8") : null;
    proyecto = await guardarEnMisVideos({ salida, carpeta: path.basename(pedido.carpeta), forma: pedido.forma, pedido: pedido.pedido, texto });
  } catch (e) {
    h.log(`No pude guardarlo en Mis videos: ${e instanceof Error ? e.message : String(e)}`);
  }
  return { resultado: { ...hecho, proyecto } };
}

export const EJECUTORES: Record<TipoTrabajo, (t: Trabajo, h: Herramientas) => Promise<Salida>> = {
  "mpt.generar": mptGenerar,
  "proyecto.importar": proyectoImportar,
  "clip.momentos": clipMomentos,
  "clip.importar": clipImportar,
  "fotos.libres": fotosLibres,
  "grabacion.editar": grabacionEditar,
  "visual.reencuadrar": visualReencuadrar,
  "plano.generar": planoGenerar,
  "avatar.proponer": avatarProponer,
  "avatar.retocar": avatarRetocar,
  "avatar.3d": avatarEn3d,
  "avatar.mejorar": avatarMejorar,
  "presentador.generar": presentadorGenerar,
  "avatar.actuar": avatarActuar,
  "avatar.streamer": avatarStreamer,
  "avatar.escenas": avatarEscenas,
  "escenas.animar": escenasAnimar,
  "escenas.dibujar": escenasDibujar,
  "accion.crear": accionCrear,
  "modelo.crear": modeloCrear,
  "oneshot.crear": oneShotCrear,
  "foto.video": fotoVideo,
  "escena.rehacer": escenaRehacer,
  "workflow.correr": workflowCorrer,
  "escena3d.crear": escena3dCrear,
  "camara3d.generar": camara3dGenerar,
  "blender.rehacer": blenderRehacer,
  "invitacion.foto": invitacionFoto,
  "invitacion.fondo": invitacionFondo,
  "invitacion.efecto": invitacionEfecto,
  "invitacion.qr": invitacionQr,
  "demo.crear": demoCrear,
  "anuncios.espiar": anunciosEspiar,
  "anuncios.plantillas": anunciosPlantillas,
  "anuncios.huecos": anunciosHuecos,
  "voz.regenerar": vozRegenerar,
  "proyecto.traducir": proyectoTraducir,
  "voz.disenar": vozDisenar,
  "voz.muestras": vozMuestras,
  "modelos.bajar": modelosBajar,
  "voz.clonar": vozClonar,
  "efecto.generar": efectoGenerar,
  "efectos.preparar": efectosPreparar,
  "musica.generar": musicaGenerar,
  "escena.imagen": escenaImagen,
  "artcraft.generar": artcraftGenerar,
  "artcraft.fondo": artcraftFondo,
  "foto3d.crear": foto3dCrear,
  "modelo3d.liviano": modelo3dLiviano,
  "artcraft.voz": artcraftVoz,
  "fotos.lote": fotosLote,
  "brag.crear": bragCrear,
  "render.entregar": renderEntregarEj,
  "publicar.subir": publicarSubirEj,
  "programa.instalar": programaInstalar,
  "programa.correr": programaCorrer,
  "programa.tarjeta": programaCorrer,
  "juego.crear": juegoTrabajar,
  "juego.cambiar": juegoTrabajar,
  "juego.arreglar": juegoTrabajar,
  "juego.instalar": juegoInstalar,
  "consola.abrir": consolaAbrir,
};

export async function rutaLog(t: Trabajo): Promise<{ abs: string; rel: string }> {
  if (t.proyectoId) {
    const p = await db.proyecto.findUniqueOrThrow({ where: { id: t.proyectoId } });
    const dir = path.join(dirProyecto(p.slug), "logs");
    await fs.mkdir(dir, { recursive: true });
    return { abs: path.join(dir, `${t.id}.log`), rel: path.join(p.slug, "logs", `${t.id}.log`) };
  }
  const dir = path.join(dirProyecto("sistema"), "logs");
  await fs.mkdir(dir, { recursive: true });
  return { abs: path.join(dir, `${t.id}.log`), rel: path.join("sistema", "logs", `${t.id}.log`) };
}
