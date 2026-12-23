/**
 * La parte de la API de ArtCraft que hace falta para que el programa funcione entero contra esta PC: quién
 * eres, cuánto cuesta (nada), qué modelos hay, generar, cómo van los trabajos y la biblioteca de archivos.
 * Cada pedido de generar entra a la cola de Geeper como un trabajo más y respeta el turno de la tarjeta.
 *
 * Las formas de las respuestas siguen a su cliente (0.41.1): el de Rust las lee con tipos fijos, así que un
 * campo que falte o un valor fuera de lista corta la consulta entera. Aquí no se toca la red ni el disco:
 * todo eso entra por `Dependencias`, y por eso se prueba sin base de datos ni tarjeta.
 */
import { listaObjetos3d, PedidoObjeto3d, planDeObjeto3d, COSTO_GRATIS, type Disponibles, listaAudio, listaImagen, listaVideo, motorDelPlan, PedidoAudio, PedidoImagen, PedidoInvalido, PedidoVideo, type Plan, planDeAudio, planDeImagen, planDeVideo } from "./catalogo";
import type { PedidoFoto3d } from "@/lib/foto3d-catalogo";
import { crearOrganizar } from "./api-organizar";
import type { Pieza } from "./biblioteca3d";
import { type DatosDeMedio, ES_TOKEN, type Medio } from "./medios";
import type { AlmacenOrganizar } from "./organizar";

/** Un trabajo de la cola de Geeper, con lo que ArtCraft necesita saber de él. */
export interface TrabajoMotor {
  id: string;
  /** «fondo»: quitar el fondo de una imagen (sin plan). Si falta, es un pedido de generar. */
  tipo?: "fondo" | "objeto3d";
  estado: string;
  etapa: string;
  /** De 0 a 1. */
  progreso: number;
  error: string | null;
  plan: Plan | null;
  /** Tokens de los archivos que dejó, el principal primero. */
  medios: string[];
  lote?: string;
  intentos: number;
  creado: Date;
  iniciado: Date | null;
  terminado: Date | null;
}

export interface Dependencias {
  disponibles: () => Disponibles;
  medios: {
    guardar: (bytes: Buffer, datos: DatosDeMedio) => Promise<Medio>;
    leer: (token: string) => Promise<Medio | null>;
    listar: () => Promise<Medio[]>;
    quitar: (token: string) => Promise<boolean>;
    renombrar: (token: string, nombre: string) => Promise<boolean>;
  };
  /** Los modelos de «Destacados» en la escena 3D (Poly Haven y los objetos de Geeper). */
  biblioteca3d: {
    listar: () => Promise<Pieza[]>;
    /** El medio de una pieza, bajado o armado la primera vez; null si el token no es de la biblioteca. */
    traer: (token: string) => Promise<Medio | null>;
  };
  trabajos: {
    /** Devuelve el id del trabajo; con la misma `idempotencia`, el del que ya se había creado. */
    encolar: (plan: Plan, idempotencia: string) => Promise<string>;
    /** Quitar el fondo de una imagen ya guardada; misma regla de `idempotencia`. */
    encolarFondo: (imagen: string, idempotencia: string) => Promise<string>;
    /** Pasar una imagen ya guardada a un objeto 3D; misma regla de `idempotencia`. */
    encolarFoto3d: (pedido: PedidoFoto3d, idempotencia: string) => Promise<string>;
    listar: () => Promise<TrabajoMotor[]>;
    leer: (id: string) => Promise<TrabajoMotor | null>;
    cancelar: (id: string) => Promise<void>;
  };
  /** Carpetas y etiquetas de la biblioteca. */
  organizar: AlmacenOrganizar;
  anotar?: (mensaje: string) => void;
}

export interface Pedido {
  metodo: string;
  ruta: string;
  consulta: URLSearchParams;
  /** El cuerpo, si venía en JSON. */
  json?: unknown;
  /** El cuerpo, si era una subida. */
  formulario?: FormData;
  /** `http://localhost:12345`: con eso se arman los enlaces a los archivos. */
  base: string;
}

export interface Respuesta {
  estado: number;
  cuerpo: unknown;
}

const ok = (cuerpo: Record<string, unknown>): Respuesta => ({ estado: 200, cuerpo: { success: true, ...cuerpo } });
const error = (estado: number, mensaje: string): Respuesta => ({ estado, cuerpo: { success: false, error_message: mensaje, error_reason: mensaje } });

/** La única persona de este servidor: quien usa esta PC. */
const PERSONA = { user_token: "user_geeper_local", username: "geeper", display_name: "En esta PC", gravatar_hash: "0".repeat(32), default_avatar: { image_index: 0, color_index: 0 } };
const SESION = {
  logged_in: true,
  user: {
    core_info: PERSONA,
    user_token: PERSONA.user_token,
    username: PERSONA.username,
    display_name: PERSONA.display_name,
    email_gravatar_hash: PERSONA.gravatar_hash,
    onboarding: { email_not_set: false, email_not_confirmed: false, password_not_set: false, username_not_customized: false },
    can_access_studio: true,
    maybe_feature_flags: [],
    fakeyou_plan: "pro",
    storyteller_stream_plan: "pro",
    can_use_tts: true,
    can_use_w2l: true,
    can_delete_own_tts_results: true,
    can_delete_own_w2l_results: true,
    can_delete_own_account: false,
    can_upload_tts_models: false,
    can_upload_w2l_templates: false,
    can_delete_own_tts_models: false,
    can_delete_own_w2l_templates: false,
    can_approve_w2l_templates: false,
    can_edit_other_users_profiles: false,
    can_edit_other_users_tts_models: false,
    can_edit_other_users_w2l_templates: false,
    can_delete_other_users_tts_models: false,
    can_delete_other_users_tts_results: false,
    can_delete_other_users_w2l_templates: false,
    can_delete_other_users_w2l_results: false,
    can_ban_users: false,
    can_delete_users: false,
  },
};
/** Créditos de sobra y el plan más alto: así ArtCraft no muestra muros de pago. Nada de esto se cobra. */
const CREDITOS = { free_credits: 0, monthly_credits: 999_999, banked_credits: 0, sum_total_credits: 999_999 };
const PLAN = { subscription_token: "subscription_geeper_local", namespace: "artcraft", product_slug: "artcraft_max", next_bill_at: null, subscription_end_at: null };

const CATEGORIA: Record<Plan["clase"], string> = { image: "image_generation", video: "video_generation", audio: "audio_generation" };

export function enlaces(m: Pick<Medio, "token" | "tipo" | "clase">, base: string) {
  const cdn_url = `${base}/medios/${m.token}/archivo.${m.tipo}`;
  if (m.clase === "audio" || m.clase === "mesh") return { cdn_url, maybe_thumbnail_template: null, thumbnail_template: null, maybe_video_previews: null };
  const plantilla = `${base}/medios/${m.token}/miniatura-{WIDTH}.jpg`;
  const quieta = `${base}/medios/${m.token}/miniatura-512.jpg`;
  return {
    cdn_url,
    maybe_thumbnail_template: plantilla,
    thumbnail_template: plantilla,
    maybe_video_previews: m.clase === "video" ? { still: quieta, animated: quieta, still_thumbnail_template: plantilla, animated_thumbnail_template: plantilla } : null,
  };
}

const tokenDePrompt = (m: Medio) => (m.prompt ? `prompt_${m.token.slice(2)}` : null);

export function comoArchivo(m: Medio, base: string) {
  const media_links = enlaces(m, base);
  const origen = m.origen === "subido" ? "upload" : m.origen === "biblioteca" ? "featured" : "inference";
  return {
    token: m.token,
    media_class: m.clase,
    media_type: m.tipo,
    maybe_engine_category: m.categoria ?? null,
    maybe_engine_extension: null,
    maybe_animation_type: null,
    maybe_batch_token: m.lote ?? null,
    maybe_scene_source_media_file_token: null,
    media_links,
    public_bucket_path: `/medios/${m.token}/archivo.${m.tipo}`,
    public_bucket_url: media_links.cdn_url,
    cover_image: { maybe_links: null, maybe_cover_image_public_bucket_path: null, default_cover: { image_index: 0, color_index: 0 } },
    maybe_model_weight_info: null,
    maybe_creator_user: PERSONA,
    creator_set_visibility: "private",
    is_user_upload: m.origen === "subido",
    is_intermediate_system_file: m.interno,
    origin: { origin_category: origen, product_category: "unknown", maybe_model: m.motor ? { title: m.motor } : null },
    origin_category: origen,
    origin_product_category: "unknown",
    maybe_origin_model_type: null,
    maybe_origin_model_token: null,
    maybe_title: m.nombre ?? null,
    maybe_text_transcript: null,
    maybe_style_name: null,
    used_face_detailer: false,
    used_upscaler: false,
    maybe_prompt_token: tokenDePrompt(m),
    maybe_original_filename: m.nombre ?? null,
    maybe_duration_millis: m.milisegundos ?? null,
    is_emulated_media_file: false,
    is_featured: m.origen === "biblioteca",
    stats: { positive_rating_count: 0, bookmark_count: 0 },
    created_at: m.creado,
    updated_at: m.creado,
    maybe_moderator_fields: null,
  };
}

/**
 * Los datos de un pedido, como los muestra el visor de ArtCraft. En «modelo» y «proveedor» ArtCraft escribe
 * tal cual lo que no reconoce, así que ahí va el motor de verdad y que lo hizo Geeper.
 */
function comoPrompt(o: { token: string; creado: string; prompt: string; motor?: string; segundos?: number | null }) {
  return {
    token: o.token,
    prompt_type: "artcraft_app",
    created_at: o.creado,
    maybe_positive_prompt: o.prompt,
    maybe_negative_prompt: null,
    maybe_model_type: o.motor ?? null,
    maybe_model_class: null,
    maybe_generation_provider: "Geeper",
    maybe_generation_mode: null,
    maybe_aspect_ratio: null,
    maybe_resolution: null,
    maybe_batch_count: null,
    maybe_duration_seconds: o.segundos ?? null,
    maybe_generate_audio: null,
    maybe_context_images: null,
    maybe_global_ipa_image_token: null,
    maybe_inference_duration_millis: null,
    maybe_frame_skip: null,
    maybe_strength: null,
    maybe_style_name: null,
    maybe_travel_prompt: null,
    maybe_moderator_fields: null,
    lcm_disabled: false,
    lipsync_enabled: false,
    use_cinematic: false,
    used_face_detailer: false,
    used_upscaler: false,
  };
}

const promptDeMedio = (m: Medio) => comoPrompt({ token: tokenDePrompt(m)!, creado: m.creado, prompt: m.prompt ?? "", motor: m.motor, segundos: m.milisegundos ? Math.round(m.milisegundos / 1000) : null });
/** Mientras un trabajo corre todavía no hay archivo: su pedido se lee del propio trabajo. */
const tokenDePromptDeTrabajo = (id: string) => `prompt_job_${id}`;
const promptDeTrabajo = (t: TrabajoMotor) =>
  comoPrompt({ token: tokenDePromptDeTrabajo(t.id), creado: t.creado.toISOString(), prompt: t.plan?.prompt ?? "", motor: t.plan ? motorDelPlan(t.plan) : undefined, segundos: t.plan?.clase === "video" ? t.plan.segundos : null });

/** Cómo se le cuenta a ArtCraft el estado de un trabajo de Geeper. Sólo «terminó bien» y «falló» cierran su tarea. */
export function estadoParaArtcraft(t: Pick<TrabajoMotor, "estado" | "error" | "etapa">, tieneResultado: boolean): { status: string; mensaje: string | null } {
  switch (t.estado) {
    case "pendiente":
      return { status: "pending", mensaje: null };
    case "pausado":
      return { status: "pending", mensaje: "En pausa en Geeper" };
    case "corriendo":
      return { status: "started", mensaje: t.etapa || null };
    case "hecho":
      return tieneResultado ? { status: "complete_success", mensaje: null } : { status: "complete_failure", mensaje: "Terminó sin dejar el archivo." };
    case "interrumpido":
      return { status: "complete_failure", mensaje: "Se cortó a medias (¿se reinició la PC?). Vuelve a pedirlo." };
    case "cancelado":
      return { status: "complete_failure", mensaje: "Se canceló en Geeper." };
    default:
      return { status: "complete_failure", mensaje: t.error?.slice(0, 400) || "No se pudo generar." };
  }
}

export function comoJob(t: TrabajoMotor, principal: Medio | null, base: string) {
  const e = estadoParaArtcraft(t, !!principal);
  const termino = e.status.startsWith("complete");
  const fallo = e.status === "complete_failure";
  const segundos = t.iniciado ? Math.max(0, Math.round(((t.terminado ?? new Date()).getTime() - t.iniciado.getTime()) / 1000)) : null;
  return {
    job_token: t.id,
    request: {
      inference_category: t.tipo === "fondo" ? "background_removal" : t.tipo === "objeto3d" ? "object_generation" : CATEGORIA[t.plan?.clase ?? "image"],
      maybe_prompt_token: t.plan ? tokenDePromptDeTrabajo(t.id) : null,
      maybe_model_type: t.plan?.modelo ?? null,
      maybe_model_token: null,
      maybe_model_title: t.plan ? motorDelPlan(t.plan) : t.tipo === "fondo" ? "BiRefNet" : t.tipo === "objeto3d" ? "Objeto 3D · en esta PC" : null,
      maybe_raw_inference_text: t.plan?.prompt ?? null,
      maybe_style_name: null,
      maybe_live_portrait_details: null,
      maybe_lipsync_details: null,
    },
    status: {
      status: e.status,
      maybe_extra_status_description: fallo ? null : e.mensaje,
      maybe_assigned_worker: null,
      maybe_assigned_cluster: null,
      maybe_first_started_at: t.iniciado?.toISOString() ?? null,
      maybe_current_execution_duration_seconds: segundos,
      attempt_count: Math.min(255, Math.max(0, t.intentos)),
      requires_keepalive: false,
      maybe_failure_category: null,
      maybe_failure_category_updated: fallo ? "generation_failed" : null,
      maybe_failure_message: fallo ? e.mensaje : null,
      progress_percentage: e.status === "complete_success" ? 100 : Math.min(99, Math.max(0, Math.round(t.progreso * 100))),
    },
    maybe_result: principal && e.status === "complete_success"
      ? {
          entity_type: "media_file",
          entity_token: principal.token,
          maybe_batch_token: t.lote ?? null,
          maybe_public_bucket_media_path: `/medios/${principal.token}/archivo.${principal.tipo}`,
          media_links: enlaces(principal, base),
          maybe_successfully_completed_at: t.terminado?.toISOString() ?? null,
        }
      : null,
    created_at: t.creado.toISOString(),
    updated_at: (termino ? t.terminado : null)?.toISOString() ?? new Date().toISOString(),
  };
}

const PAGINA = 60;

/** Las pestañas de la escena 3D de ArtCraft que reciben un modelo GLB. */
const CATEGORIAS_MALLA = new Set(["object", "location", "creature", "character", "set_dressing", "animation", "expression"]);
const CATEGORIAS = new Set([...CATEGORIAS_MALLA, "image_plane", "video_plane"]);
const lista_ = (v: string | null) => (v ?? "").split(",").map((x) => x.trim()).filter(Boolean);

/** Una pieza de la biblioteca 3D, como medio (aún sin bajar: su archivo se hace al pedirlo). */
export const medioDePieza = (x: Pieza): Medio => ({ token: x.token, clase: "mesh", tipo: "glb", creado: "2026-01-01T00:00:00.000Z", origen: "biblioteca", interno: false, nombre: x.nombre, categoria: x.categoria });

/** Si un medio de la persona va en una pestaña de la escena 3D (función pura). */
export function vaEnCategoria(m: Pick<Medio, "clase" | "tipo" | "categoria">, categorias: string[]): boolean {
  if (m.clase === "mesh") return categorias.includes(m.categoria ?? "object");
  if (categorias.includes("image_plane") && m.clase === "image" && (m.tipo === "png" || m.tipo === "jpg")) return true;
  return categorias.includes("video_plane") && m.clase === "video" && m.tipo === "mp4";
}
const numero = (v: string | null, porDefecto: number) => (v && /^\d+$/.test(v) ? Number(v) : porDefecto);

export function crearApi(d: Dependencias) {
  const anotar = d.anotar ?? (() => {});
  const vistos = new Set<string>();
  const organizar = crearOrganizar(d, comoArchivo);

  /** Lo que se ve en la biblioteca: sin archivos de paso y sin lo que la persona quitó. */
  async function biblioteca(consulta: URLSearchParams, forzarClases?: string[]) {
    const clases = forzarClases ?? lista_(consulta.get("filter_media_classes"));
    const categorias = lista_(consulta.get("filter_engine_categories"));
    const tipos = lista_(consulta.get("filter_media_type"));
    const soloSubidos = consulta.get("user_uploads_only") === "true";
    const conSubidos = consulta.get("include_user_uploads") !== "false";
    const termino = (consulta.get("search_term") ?? "").trim().toLowerCase();
    return (await d.medios.listar()).filter((m) =>
      !m.interno && !m.quitado && m.origen !== "biblioteca"
      // En la escena 3D, cada pestaña ve lo suyo; en la biblioteca, los modelos 3D sólo si se piden.
      && (categorias.length ? vaEnCategoria(m, categorias) : clases.length ? clases.includes(m.clase) : m.clase !== "mesh")
      && (!tipos.length || tipos.includes(m.tipo))
      && (!soloSubidos || m.origen === "subido")
      && (conSubidos || m.origen !== "subido")
      && (!termino || (m.prompt ?? m.nombre ?? "").toLowerCase().includes(termino)));
  }

  async function lista(p: Pedido, forzarClases?: string[]): Promise<Respuesta> {
    return paginar(await biblioteca(p.consulta, forzarClases), p);
  }

  /** «Destacados» de la escena 3D: la biblioteca de Geeper y Poly Haven, por pestaña y por lo que se busque. */
  async function destacados(p: Pedido): Promise<Respuesta> {
    const categorias = lista_(p.consulta.get("filter_engine_categories"));
    const tipos = lista_(p.consulta.get("filter_media_type"));
    const termino = (p.consulta.get("search_term") ?? "").trim().toLowerCase();
    const clases = lista_(p.consulta.get("filter_media_classes"));
    if ((tipos.length && !tipos.includes("glb")) || (clases.length && !clases.includes("mesh"))) return VACIA;
    const piezas = (await d.biblioteca3d.listar()).filter((x) => (!categorias.length || categorias.includes(x.categoria)) && (!termino || x.nombre.toLowerCase().includes(termino)));
    return paginar(piezas.map(medioDePieza), p);
  }

  function paginar(todos: Medio[], p: Pedido): Respuesta {
    const tamano = Math.min(200, numero(p.consulta.get("page_size"), PAGINA));
    const desde = p.consulta.get("cursor") ? numero(p.consulta.get("cursor"), 0) : numero(p.consulta.get("page_index"), 0) * tamano;
    const hasta = desde + tamano;
    return ok({
      results: todos.slice(desde, hasta).map((m) => comoArchivo(m, p.base)),
      pagination: {
        current: Math.floor(desde / tamano),
        total_page_count: Math.max(1, Math.ceil(todos.length / tamano)),
        cursor_is_reversed: false,
        maybe_next: hasta < todos.length ? String(hasta) : null,
        maybe_previous: desde > 0 ? String(Math.max(0, desde - tamano)) : null,
      },
    });
  }

  const VACIA = ok({ results: [], pagination: { current: 0, total_page_count: 1, cursor_is_reversed: false, maybe_next: null, maybe_previous: null } });

  async function generar(modalidad: string, p: Pedido): Promise<Respuesta> {
    const cuerpo = (p.json ?? {}) as Record<string, unknown>;
    const medidas = new Map<string, Medio | null>();
    for (const t of [...((cuerpo.image_media_tokens as unknown[]) ?? []), cuerpo.start_frame_image_media_token]) {
      if (typeof t !== "string" || !ES_TOKEN.test(t)) continue;
      const m = await d.medios.leer(t);
      if (!m) return error(400, "No encuentro una de las imágenes del pedido. Vuelve a subirla.");
      if (m.clase !== "image") return error(400, "Aquí sólo sirven imágenes de referencia.");
      medidas.set(t, m);
    }
    let plan: Plan;
    try {
      if (modalidad === "image") plan = planDeImagen(PedidoImagen.parse(cuerpo), d.disponibles(), (t) => medidas.get(t) ?? null);
      else if (modalidad === "video") plan = planDeVideo(PedidoVideo.parse(cuerpo), d.disponibles(), (t) => medidas.get(t) ?? null);
      else if (modalidad === "audio") plan = planDeAudio(PedidoAudio.parse(cuerpo), d.disponibles());
      else return error(400, "Eso todavía no se puede crear en esta PC: aquí hay imagen, video, música y voz.");
    } catch (e) {
      if (e instanceof PedidoInvalido) return error(400, e.message);
      return error(400, "No entendí el pedido de ArtCraft. Revisa lo que escribiste y vuelve a intentarlo.");
    }
    const idempotencia = typeof cuerpo.idempotency_token === "string" && cuerpo.idempotency_token ? cuerpo.idempotency_token : crypto.randomUUID();
    const id = await d.trabajos.encolar(plan, idempotencia);
    anotar(`ArtCraft pidió ${plan.clase === "image" ? "una imagen" : plan.clase === "video" ? "un video" : "un audio"} con ${motorDelPlan(plan)} → trabajo ${id}`);
    return ok({ inference_job_token: id, all_job_tokens: [id] });
  }

  /**
   * Guarda lo que sube ArtCraft. `foto` es la instantánea del lienzo o de la escena 3D: un archivo de paso
   * que viaja en otro campo y cuya respuesta lleva otro nombre.
   */
  async function subir(p: Pedido, foto = false): Promise<Respuesta> {
    const archivo = p.formulario?.get(foto ? "snapshot" : "file");
    if (!(archivo instanceof Blob)) return error(400, "La subida no trae el archivo.");
    const interno = foto || p.formulario?.get("is_intermediate_system_file") === "true";
    // Un modelo o un plano para la escena 3D viene con su pestaña y el nombre que le puso la persona.
    const pestana = p.formulario?.get("engine_category");
    const categoria = typeof pestana === "string" && CATEGORIAS.has(pestana) ? pestana : undefined;
    const titulo = p.formulario?.get("maybe_title");
    const nombre = typeof titulo === "string" && titulo.trim() ? titulo.trim() : !foto && archivo instanceof File && archivo.name ? archivo.name : undefined;
    try {
      const m = await d.medios.guardar(Buffer.from(await archivo.arrayBuffer()), { origen: "subido", interno, nombre: nombre?.slice(0, 200), categoria });
      return ok(foto ? { snapshot_media_token: m.token } : { media_file_token: m.token });
    } catch (e) {
      return error(400, e instanceof Error ? e.message : "No se pudo guardar el archivo.");
    }
  }

  /** El pedido de un archivo (`prompt_<hex>`) o de un trabajo que sigue corriendo (`prompt_job_<id>`). */
  async function pedidoDe(token: string) {
    let m: RegExpExecArray | null;
    if ((m = /^prompt_([a-f0-9]{32})$/.exec(token))) {
      const medio = await d.medios.leer(`m_${m[1]!}`);
      return medio?.prompt ? promptDeMedio(medio) : null;
    }
    if ((m = /^prompt_job_([A-Za-z0-9_-]{1,80})$/.exec(token))) {
      const t = await d.trabajos.leer(m[1]!);
      return t?.plan ? promptDeTrabajo(t) : null;
    }
    return null;
  }

  /** Quitar el fondo de una imagen ya subida o generada: entra a la cola y va con el procesador. */
  async function quitarFondo(p: Pedido): Promise<Respuesta> {
    const cuerpo = (p.json ?? {}) as { media_file_token?: unknown; uuid_idempotency_token?: unknown };
    const token = typeof cuerpo.media_file_token === "string" ? cuerpo.media_file_token : "";
    const m = ES_TOKEN.test(token) ? await d.medios.leer(token) : null;
    if (!m) return error(400, "No encuentro la imagen. Vuelve a subirla.");
    if (m.clase !== "image") return error(400, "Sólo se le puede quitar el fondo a una imagen.");
    const idempotencia = typeof cuerpo.uuid_idempotency_token === "string" && cuerpo.uuid_idempotency_token ? cuerpo.uuid_idempotency_token : crypto.randomUUID();
    const id = await d.trabajos.encolarFondo(token, idempotencia);
    anotar(`ArtCraft pidió quitar el fondo de ${token} → trabajo ${id}`);
    return ok({ inference_job_token: id });
  }

  /** «3D Object»: una imagen ya subida o generada pasa a un modelo 3D, por la tarjeta y en su turno. */
  async function objeto3d(p: Pedido): Promise<Respuesta> {
    let plan: PedidoFoto3d;
    try {
      plan = planDeObjeto3d(PedidoObjeto3d.parse(p.json ?? {}), d.disponibles());
    } catch (e) {
      return error(400, e instanceof PedidoInvalido ? e.message : "No entendí el pedido de ArtCraft. Vuelve a intentarlo.");
    }
    const m = ES_TOKEN.test(plan.imagen) ? await d.medios.leer(plan.imagen) : null;
    if (m?.clase !== "image") return error(400, "No encuentro la imagen. Vuelve a subirla.");
    const clave = (p.json as { idempotency_token?: unknown }).idempotency_token;
    const id = await d.trabajos.encolarFoto3d(plan, typeof clave === "string" && clave ? clave : crypto.randomUUID());
    anotar(`ArtCraft pidió un objeto 3D (${plan.modo}) de ${plan.imagen} → trabajo ${id}`);
    return ok({ inference_job_token: id, all_job_tokens: [id] });
  }

  async function job(id: string, base: string) {
    const t = await d.trabajos.leer(id);
    if (!t) return null;
    return comoJob(t, t.medios[0] ? await d.medios.leer(t.medios[0]) : null, base);
  }

  type Manejador = (p: Pedido) => Respuesta | null | Promise<Respuesta | null>;
  const esRuta = (p: Pedido, m: string, r: string) => p.metodo === m && p.ruta === r;
  const getCon = (p: Pedido, re: RegExp) => (p.metodo === "GET" ? re.exec(p.ruta) : null);
  const postCon = (p: Pedido, re: RegExp) => (p.metodo === "POST" ? re.exec(p.ruta) : null);

  /** Sesión, créditos y plan: todo de sobra, porque aquí no se paga nada. */
  const cuenta: Manejador = (p) => {
    if (esRuta(p, "GET", "/v1/session")) return ok(SESION);
    if (esRuta(p, "GET", "/v1/credits/namespace/artcraft")) return ok(CREDITOS);
    if (getCon(p, /^\/v1\/subscriptions\/namespace\/[a-z_]+$/)) return ok({ active_subscription: PLAN });
    if (esRuta(p, "GET", "/v1/billing/active_subscriptions")) return ok({ active_subscriptions: [{ namespace: PLAN.namespace, product_slug: PLAN.product_slug }], maybe_loyalty_program: null });
    return null;
  };

  /** Los modelos que ofrece cada pantalla y su costo (cero). */
  const modelos: Manejador = (p) => {
    if (esRuta(p, "GET", "/v1/omni_gen/models/image")) return { estado: 200, cuerpo: listaImagen(d.disponibles()) };
    if (esRuta(p, "GET", "/v1/omni_gen/models/video")) return { estado: 200, cuerpo: listaVideo(d.disponibles()) };
    if (esRuta(p, "GET", "/v1/omni_gen/models/audio")) return { estado: 200, cuerpo: listaAudio(d.disponibles()) };
    if (esRuta(p, "GET", "/v1/omni_gen/models/mesh")) return { estado: 200, cuerpo: listaObjetos3d(d.disponibles()) };
    if (getCon(p, /^\/v1\/omni_gen\/models\/[a-z_]+$/)) return ok({ models: [], providers: [] });
    if (postCon(p, /^\/v1\/omni_gen\/cost\/[a-z_]+$/)) return { estado: 200, cuerpo: COSTO_GRATIS };
    return null;
  };

  /** La voz por la ruta vieja (texto a voz con una voz de su nube): aquí la lee Kokoro. */
  async function vozVieja(p: Pedido): Promise<Respuesta> {
    const texto = (p.json as { inference_text?: unknown } | undefined)?.inference_text;
    const idem = (p.json as { uuid_idempotency_token?: unknown } | undefined)?.uuid_idempotency_token;
    const r = await generar("audio", { ...p, json: { model: "seed_audio_1p0", prompt: typeof texto === "string" ? texto : "", idempotency_token: idem } });
    const id = (r.cuerpo as { inference_job_token?: string }).inference_job_token;
    // Su cliente de voz lee el error de «BadInput».
    return id ? ok({ inference_job_token: id, inference_job_token_type: "generic" }) : { estado: r.estado, cuerpo: { ...(r.cuerpo as object), BadInput: (r.cuerpo as { error_message?: string }).error_message } };
  }

  /** Pedir que se cree algo (imagen, video, audio) y las rutas viejas de su nube. */
  const creaciones: Manejador = (p) => {
    const partes = postCon(p, /^\/v1\/omni_gen\/generate\/([a-z_]+)$/);
    if (partes?.[1] === "mesh") return objeto3d(p);
    if (partes) return generar(partes[1]!, p);
    // Las rutas viejas, una por modelo de su nube (quitar el fondo, pintar una zona, objetos y mundos 3D…).
    if (esRuta(p, "POST", "/v1/generate/image/remove_background")) return quitarFondo(p);
    if (p.metodo === "POST" && p.ruta.startsWith("/v1/generate/")) return error(400, "Eso todavía no se puede crear en esta PC: aquí hay imagen, video, música y voz.");
    if (esRuta(p, "POST", "/v1/tts/inference")) return vozVieja(p);
    return null;
  };

  /** Los trabajos de la cola: la lista, uno solo y cancelar. */
  const trabajos: Manejador = async (p) => {
    const { metodo, ruta } = p;
    if (esRuta(p, "GET", "/v1/jobs/session") || esRuta(p, "GET", "/v1/jobs/batch")) {
      const lista = await d.trabajos.listar();
      const jobs = await Promise.all(lista.map(async (t) => comoJob(t, t.medios[0] ? await d.medios.leer(t.medios[0]) : null, p.base)));
      return ok(ruta.endsWith("batch") ? { job_states: jobs } : { jobs });
    }
    const partes = /^\/v1\/jobs\/job\/([A-Za-z0-9_-]{1,80})$/.exec(ruta);
    if (!partes) return null;
    if (metodo === "DELETE") {
      await d.trabajos.cancelar(partes[1]!).catch(() => {});
      return ok({});
    }
    const state = metodo === "GET" ? await job(partes[1]!, p.base) : null;
    return state ? ok({ state }) : error(404, "Ese trabajo no está en esta PC.");
  };

  /** Subir, renombrar y cambiar quién ve un archivo. */
  const subidas: Manejador = async (p) => {
    // Guardar la escena 3D: ArtCraft la vuelve a abrir desde su nube (la dirección va fija en el programa), así
    // que aquí no se podría abrir después. Mejor avisarlo al guardar que perderla al abrir.
    if (postCon(p, /^\/v1\/media_files\/upload\/(new_scene|saved_scene\/m_[a-f0-9]{32}|project\/.+)$/))
      return error(400, "Guardar la escena todavía no se puede en esta PC. Para conservarla, saca la foto de la escena y guárdala.");
    if (esRuta(p, "POST", "/v1/media_files/upload/spz") || esRuta(p, "POST", "/v1/media_files/upload/pmx"))
      return error(400, "Ese tipo de modelo todavía no se puede usar en esta PC. Sube el modelo en formato GLB.");
    if (postCon(p, /^\/v1\/media_files\/upload\/[a-z_]+$/)) return subir(p);
    if (esRuta(p, "POST", "/v1/image_studio/scene_snapshot")) return subir(p, true);
    const renombre = postCon(p, /^\/v1\/media_files\/rename\/(m_[a-f0-9]{32})$/);
    if (renombre) {
      const nombre = (p.json as { name?: unknown } | undefined)?.name;
      if (typeof nombre !== "string") return error(400, "Falta el nombre.");
      return (await d.medios.renombrar(renombre[1]!, nombre)) ? ok({}) : error(404, "Ese archivo no está en esta PC.");
    }
    // Aquí todo es privado: no hay a quién mostrárselo, así que «cambiar quién lo ve» no cambia nada.
    if (postCon(p, /^\/v1\/media_files\/(visibility|cover_image)\/m_[a-f0-9]{32}$/)) return ok({});
    return null;
  };

  /** Un archivo (verlo, bajarlo de «Destacados» o quitarlo) y varios por token o por tanda. */
  const archivos: Manejador = async (p) => {
    const { metodo } = p;
    const uno = /^\/v1\/media_files\/file\/(m_[a-f0-9]{32})$/.exec(p.ruta);
    if (uno) {
      if (metodo === "DELETE") return (await d.medios.quitar(uno[1]!)) ? ok({}) : error(404, "Ese archivo no está en esta PC.");
      let m = metodo === "GET" ? await d.medios.leer(uno[1]!) : null;
      // Un modelo de «Destacados» se baja (o se arma) la primera vez que se pone en la escena.
      if (!m && metodo === "GET") {
        try {
          m = await d.biblioteca3d.traer(uno[1]!);
        } catch (e) {
          anotar(`No se pudo traer un modelo de la biblioteca 3D: ${e instanceof Error ? e.message : String(e)}`);
          return error(502, "No pude bajar ese modelo. Revisa que haya internet y vuelve a ponerlo en la escena.");
        }
      }
      return m ? ok({ media_file: comoArchivo(m, p.base) }) : error(404, "Ese archivo no está en esta PC.");
    }
    if (esRuta(p, "GET", "/v1/media_files/batch")) {
      const pedidos = p.consulta.getAll("tokens").flatMap((t) => t.split(",")).filter((t) => ES_TOKEN.test(t)).slice(0, 200);
      const medios = (await Promise.all(pedidos.map((t) => d.medios.leer(t)))).filter((m): m is Medio => m !== null);
      return ok({ media_files: medios.map((m) => comoArchivo(m, p.base)) });
    }
    // Las imágenes de una tanda. Su cliente pide `batch_gen_redux` al terminar un trabajo (sin eso no avisa
    // a la pantalla que lo pidió) y su interfaz, `batch`.
    const tanda = getCon(p, /^\/v1\/media_files\/batch(?:_gen_redux)?\/([A-Za-z0-9_-]{1,80})$/);
    if (tanda) {
      const lote = tanda[1]!;
      const medios = (await d.medios.listar()).filter((m) => m.lote === lote && !m.quitado).reverse().map((m) => comoArchivo(m, p.base));
      return ok({ results: medios, media_files: medios });
    }
    return null;
  };

  /** Las listas de la biblioteca. */
  const listados: Manejador = (p) => {
    const { metodo, ruta } = p;
    if (metodo === "GET" && (ruta === "/v1/media_files/list" || ruta === "/v1/media_files/search_session" || /^\/v1\/media_files\/list\/user\/[^/]+$/.test(ruta))) return lista(p);
    if (esRuta(p, "GET", "/v1/media_files/mesh/list")) return lista(p, ["mesh"]);
    if (esRuta(p, "GET", "/v1/media_files/list_featured") || esRuta(p, "GET", "/v1/media_files/search_featured")) return destacados(p);
    // Mundos 3D (splats) y proyectos guardados: aquí no hay.
    if (getCon(p, /^\/v1\/media_files\/(splat\/list|project\/list)$/)) return VACIA;
    return null;
  };

  /** Lo que se pidió con la que se hizo un archivo o un trabajo. */
  const prompts: Manejador = async (p) => {
    const uno = getCon(p, /^\/v1\/prompts\/(prompt_[A-Za-z0-9_-]{1,90})$/);
    if (uno) {
      const prompt = await pedidoDe(uno[1]!);
      return prompt ? ok({ prompt }) : error(404, "Ese pedido no está en esta PC.");
    }
    if (esRuta(p, "GET", "/v1/prompt/batch") || esRuta(p, "GET", "/v1/prompts/batch")) {
      const tokens = p.consulta.getAll("tokens").flatMap((t) => t.split(",")).slice(0, 200);
      const lote = (await Promise.all(tokens.map(pedidoDe))).filter((x) => x !== null);
      return ok({ prompts: lote });
    }
    return null;
  };

  /** Los personajes guardados. */
  const varios: Manejador = (p) => {
    // Los personajes guardados son de la nube de ArtCraft (para Seedance): aquí la lista va vacía.
    if (esRuta(p, "GET", "/v1/characters/session")) return ok({ characters: [], next_cursor: null });
    if (p.ruta.startsWith("/v1/character/")) return error(400, "Los personajes guardados son de la nube de ArtCraft. Aquí, usa una imagen de inicio.");
    return null;
  };

  /** Avisos de uso (que no insista: una vez por hora) y cerrar sesión: no hay nada que hacer. */
  const avisos: Manejador = (p) => {
    if (esRuta(p, "POST", "/v1/analytics/active_user_v2")) return ok({ wait_for_retry_millis: 3_600_000 });
    if (esRuta(p, "POST", "/v1/logout") || esRuta(p, "GET", "/v1/test")) return ok({});
    return null;
  };

  // El orden importa: la primera que reconoce la ruta responde.
  const manejadores: Manejador[] = [cuenta, modelos, creaciones, trabajos, subidas, archivos, listados, prompts, varios, organizar, avisos];

  return async function atender(p: Pedido): Promise<Respuesta> {
    for (const manejar of manejadores) {
      const r = await manejar(p);
      if (r) return r;
    }
    const clave = `${p.metodo} ${p.ruta.replace(/[A-Za-z0-9_-]{20,}/g, "…")}`;
    if (!vistos.has(clave) && vistos.size < 200) {
      vistos.add(clave);
      anotar(`ArtCraft pidió algo que Geeper no atiende: ${clave}`);
    }
    return error(404, "Eso no está disponible en esta PC.");
  };
}
