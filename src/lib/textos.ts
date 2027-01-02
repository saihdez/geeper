/**
 * Lo que la pantalla dice de los trabajos, en palabras simples (UX-14, UX-15). Se traduce al
 * mostrar: los registros, la base y las pruebas siguen con los nombres internos.
 * Sin dependencias de React ni del servidor (sólo tipos): sirve en ambos lados.
 */
import type { TipoTrabajo } from "./cola";

/** Qué hace cada tipo de trabajo, dicho para quien no sabe de video. */
export const TIPOS_TRABAJO: Record<TipoTrabajo, string> = {
  "mpt.generar": "Haciendo el video nuevo",
  "proyecto.importar": "Preparando el video y sus subtítulos",
  "clip.momentos": "Buscando los mejores momentos",
  "clip.importar": "Preparando el clip",
  "fotos.libres": "Buscando fotos reales",
  "grabacion.editar": "Editando tu grabación",
  "visual.reencuadrar": "Acomodando la imagen a la forma del video",
  "plano.generar": "Animando una escena",
  "avatar.proponer": "Creando tu avatar",
  "avatar.retocar": "Retocando tu avatar",
  "avatar.mejorar": "Mejorando la calidad de tu avatar",
  "presentador.generar": "Tu avatar hablando",
  "avatar.actuar": "Tu avatar en una escena",
  "avatar.streamer": "Tu avatar como streamer",
  "avatar.escenas": "Tu avatar en el video nuevo",
  "escenas.animar": "Animando las escenas",
  "escenas.dibujar": "Dibujando las escenas",
  "accion.crear": "Filmando tu escena de acción",
  "modelo.crear": "Creando tu video de modelo",
  "oneshot.crear": "Creando tu one-shot",
  "foto.video": "Pasando tu foto a video",
  "escena.rehacer": "Rehaciendo una toma",
  "workflow.correr": "Usando una receta de imagen",
  "escena3d.crear": "Armando una escena 3D",
  "camara3d.generar": "Moviendo la cámara sobre la foto",
  "blender.rehacer": "Dibujando tus cambios de Blender",
  "invitacion.foto": "Dibujando la foto de la invitación",
  "invitacion.fondo": "Dibujando el fondo de la invitación",
  "invitacion.efecto": "Dibujando el efecto del sobre",
  "invitacion.qr": "Dibujando el QR de la invitación",
  "demo.crear": "Grabando la demo de una página web",
  "anuncios.espiar": "Buscando qué le funciona a otras cuentas",
  "anuncios.plantillas": "Armando plantillas de ganchos",
  "anuncios.huecos": "Buscando lo que nadie está contando",
  "voz.regenerar": "Grabando la voz otra vez",
  "proyecto.traducir": "Traduciendo el video",
  "voz.disenar": "Creando una voz nueva",
  "voz.muestras": "Creando las muestras de las voces de estudio",
  "modelos.bajar": "Bajando los modelos de IA",
  "voz.clonar": "Aprendiendo tu voz",
  "efecto.generar": "Creando un efecto de sonido",
  "musica.generar": "Creando la música del video",
  "escena.imagen": "Dibujando la imagen de una escena",
  "artcraft.generar": "Creando lo que pediste en ArtCraft",
  "artcraft.fondo": "Quitando el fondo de una imagen de ArtCraft",
  "foto3d.crear": "Pasando una foto a 3D",
  "avatar.3d": "Haciendo tu avatar en 3D",
  "modelo3d.liviano": "Aligerando un modelo 3D",
  "fotos.lote": "Arreglando varias fotos",
  "artcraft.voz": "Creando o mejorando un audio",
  "efectos.preparar": "Preparando los sonidos listos",
  "render.entregar": "Armando el video final y revisándolo",
  "publicar.subir": "Subiendo el video a tus redes",
  "programa.instalar": "Instalando un programa",
  "programa.correr": "Haciendo algo en otro programa",
  "programa.tarjeta": "Haciendo algo en otro programa",
  "juego.crear": "Creando un juego",
  "juego.cambiar": "Cambiando un juego",
  "juego.arreglar": "Arreglando un juego",
  "juego.instalar": "Preparando lo necesario para crear juegos",
  "consola.abrir": "Sacando las texturas y los sonidos de tu juego",
  "brag.crear": "Video desde una carpeta",
};

export function nombreTipo(tipo: string): string {
  return (TIPOS_TRABAJO as Record<string, string>)[tipo] ?? "Trabajo de Geeper";
}

/**
 * Estados de trabajos, proyectos, videos, publicaciones, cuentas y campañas, con mayúscula y sin
 * jerga («QC», «render», «ensamblado»). Lo que no está aquí se muestra con mayúscula inicial.
 */
export const ESTADOS: Record<string, string> = {
  // Trabajos
  pendiente: "En cola",
  corriendo: "En curso",
  pausado: "En pausa",
  hecho: "Listo",
  fallido: "No se pudo",
  interrumpido: "Se cortó",
  cancelado: "Cancelado",
  // Proyectos
  borrador: "Borrador",
  generando: "Haciendo el video",
  ensamblado: "Listo para revisar",
  qc: "Falta arreglar algo",
  entregado: "Video listo",
  // Videos terminados
  renderizado: "Por revisar",
  aprobado: "Aprobado",
  rechazado: "Falta arreglar algo",
  // Publicaciones
  subiendo: "Subiendo",
  procesando: "La red lo está procesando",
  publicada: "Publicada",
  fallida: "No se pudo",
  cancelada: "Cancelada",
  // Cuentas
  conectada: "Conectada",
  reconectar: "Hay que volver a conectarla",
  desconectada: "Desconectada",
  // Campañas
  "en-revision": "En revisión",
  lista: "Lista para lanzar",
  activa: "Activa",
  archivada: "Archivada",
};

export function nombreEstado(estado: string): string {
  return ESTADOS[estado] ?? (estado ? estado[0]!.toLocaleUpperCase("es") + estado.slice(1) : "—");
}

/** Las etapas que se dicen con una frase propia. El texto en español está en ETAPAS_ES y en los mensajes («trabajos.etapas»). */
export type ClaveEtapa =
  | "esperandoGpu" | "mpt" | "copiandoMpt" | "cortando" | "trayendo" | "cara" | "verificando" | "mezclando"
  | "armando" | "color" | "volumen" | "master" | "revisando" | "turno" | "empezando" | "trabajando";

/** Etapas con nombres de programas o de piezas del equipo y cómo decirlas. Gana la primera que coincide. */
const ETAPAS: [RegExp, ClaveEtapa][] = [
  [/^Esperando la GPU/i, "esperandoGpu"],
  [/^MPT generando(?:\D*(\d+) %)?/i, "mpt"],
  [/Copiando la tarea de MPT/i, "copiandoMpt"],
  [/^Cortando el tramo/i, "cortando"],
  [/^Trayendo la fuente/i, "trayendo"],
  [/^Buscando la cara/i, "cara"],
  [/^Verificando render/i, "verificando"],
  [/^Mezclando audio/i, "mezclando"],
  [/^Compilando a Hyperframes|^hyperframes check|^Renderizando/i, "armando"],
  [/^Aplicando el color/i, "color"],
  [/^Normalizando sonoridad/i, "volumen"],
  [/^Máster de archivo/i, "master"],
  [/^Control de calidad|\bQC\b/i, "revisando"],
];

const ETAPAS_ES: Record<ClaveEtapa, string> = {
  esperandoGpu: "Esperando turno: la tarjeta de video está ocupada.",
  mpt: "Haciendo el video nuevo…",
  copiandoMpt: "Preparando el video y sus subtítulos…",
  cortando: "Cortando el momento y escribiendo los subtítulos…",
  trayendo: "Trayendo el video y midiendo dónde hay más reacción…",
  cara: "Buscando la cara en el video…",
  verificando: "Revisando el video y la cuenta…",
  mezclando: "Mezclando el sonido…",
  armando: "Armando el video final…",
  color: "Dándole el color del canal…",
  volumen: "Emparejando el volumen…",
  master: "Guardando una copia en máxima calidad…",
  revisando: "Revisando que el video quede bien…",
  turno: "Esperando su turno: empieza en cuanto se libere el motor.",
  empezando: "Empezando…",
  trabajando: "Trabajando…",
};

/**
 * La etapa que avisa el worker, como clave (con el porcentaje, si lo trae) o como texto sin jerga: las
 * que ya están en palabras simples pasan tal cual, sin los paréntesis con nombres de programas.
 */
export type Etapa = { clave: ClaveEtapa; n?: number } | { texto: string };

export function etapaDe(etapa: string, estado = "corriendo"): Etapa {
  if (estado === "pendiente") return { clave: "turno" };
  const e = etapa.trim();
  if (!e || /^En cola$/i.test(e)) return { clave: "empezando" };
  for (const [re, clave] of ETAPAS) {
    const m = re.exec(e);
    if (m) return m[1] ? { clave, n: Number(m[1]) } : { clave };
  }
  const texto = e
    .replace(/\s*\((?:[^)]*\b(?:CPU|GPU|IA local|VoxCPM2?|Kokoro|whisper|MPT|ffmpeg|Wan2GP|ComfyUI)\b[^)]*)\)/gi, "")
    .replace(/ con (?:Gemma|Qwen|Kokoro|VoxCPM2?)\b/gi, "")
    .trim();
  return texto ? { texto } : { clave: "trabajando" };
}

/** La etapa en español (registros, avisos del servidor). La pantalla usa `etapaDe` y los mensajes. */
export function etapaSimple(etapa: string, estado = "corriendo"): string {
  const e = etapaDe(etapa, estado);
  if ("texto" in e) return e.texto;
  return e.clave === "mpt" && e.n !== undefined ? `Haciendo el video nuevo (${e.n} %)…` : ETAPAS_ES[e.clave];
}

/** Separa, dentro de un error, lo que se le dice a la persona del detalle para soporte. */
export const SEPARADOR_DETALLE = "\n\nDetalle técnico:\n";

export const ERROR_GENERICO = "Algo falló al hacer esto. Pulsa «Volver a intentar»; si vuelve a fallar, pide ayuda y muestra el detalle técnico.";

/** Señales de que un texto salió tal cual del código: rutas, comandos, trazas, comillas invertidas. */
const TECNICO = [
  /(^|\s)(\/[\w.@-]+){2,}/, // ruta de Linux
  /[A-Z]:\\[\w\\]/, // ruta de Windows
  /`/,
  /\b\w*Error:/, // «Error:», «TypeError:», «PrismaClientKnownRequestError:»
  /^Falló \(/m,
  /^\s+at\s/m, // traza
  /\b(?:ENOENT|EACCES|ECONNREFUSED|ETIMEDOUT|SIGKILL|SIGTERM|errno)\b/,
  /\bprisma\b|\binvocation\b/i,
];

export function esTecnico(texto: string): boolean {
  return TECNICO.some((re) => re.test(texto));
}

/**
 * El error de un trabajo dicho para quien no sabe de video (UX-14): si ya trae una explicación
 * (antes de `SEPARADOR_DETALLE`) se usa ésa; si es técnico, el aviso genérico. El texto completo
 * queda en `detalle` para quien dé soporte.
 */
export function explicarError(error: string | null | undefined): { simple: string; detalle: string | null } {
  const e = (error ?? "").trim();
  if (!e) return { simple: ERROR_GENERICO, detalle: null };
  const i = e.indexOf(SEPARADOR_DETALLE.trim());
  if (i > 0) {
    const simple = e.slice(0, i).trim();
    return { simple, detalle: e.slice(i + SEPARADOR_DETALLE.trim().length).trim() || null };
  }
  if (esTecnico(e) || e.length > 300) return { simple: ERROR_GENERICO, detalle: e };
  return { simple: e, detalle: null };
}
