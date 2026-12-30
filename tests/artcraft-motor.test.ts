import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { faltaDecodificador } from "@/servicios/artcraft";
import { crearApi, type Dependencias, estadoParaArtcraft, type Pedido, type TrabajoMotor } from "@/servicios/artcraft-motor/api";
import { type Disponibles, ID_MUSICA, ID_VIDEO, ID_VOZ, instruccionDeAngulo, listaAudio, listaImagen, listaVideo, PedidoInvalido, type Plan, planDeAudio, planDeImagen, planDeVideo, tamanoParecido } from "@/servicios/artcraft-motor/catalogo";
import { tipoDelPlan, TIPO_VOZ } from "../src/servicios/artcraft-motor/trabajos";
import { generarParaArtcraft, quitarFondoParaArtcraft } from "@/servicios/artcraft-motor/generar";
import { almacenEnMemoria, almacenOrganizar } from "@/servicios/artcraft-motor/organizar";
import { categoriaPh, gltfAGlb, type Pieza, piezasGeeper, tokenDePieza } from "@/servicios/artcraft-motor/biblioteca3d";
import { guardarMedio, leerMedio, listarMedios, type Medio, quitarMedio, renombrarMedio, restaurarMedio, TIPOS_DE_MEDIO, tipoDeBytes } from "@/servicios/artcraft-motor/medios";
import { apuntarAGeeper, conPermisoLocal, conSesionLocal, dejarSesion, permitirArchivosLocales, TEXTO_NUEVO, TEXTO_ORIGINAL } from "@/servicios/artcraft-motor/perfil";
import { abrirPuertaArtcraft, cerrarPuertaArtcraft, decidir, tramo } from "@/servicios/artcraft-motor/puerta";

const TODO: Disponibles = { objeto3d: true, forma3d: true, imagen: true, retoque: true, planos: { rapido: true, ti2v: true, i2v: true }, musica: true, voz: true };
const T1 = `m_${"a".repeat(32)}`;
const sinMedidas = () => null;
/** Un GLB vacío (sólo la cabecera y un JSON mínimo). */
const GLB = (() => {
  const json = Buffer.from(JSON.stringify({ asset: { version: "2.0" } }).padEnd(28, " "));
  const b = Buffer.alloc(20 + json.length);
  b.write("glTF", 0, "latin1");
  b.writeUInt32LE(2, 4);
  b.writeUInt32LE(b.length, 8);
  b.writeUInt32LE(json.length, 12);
  b.writeUInt32LE(0x4e4f534a, 16);
  json.copy(b, 20);
  return b;
})();
/** Un PNG de 1×1. */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

describe("ArtCraft con Geeper de motor: el catálogo", () => {
  it("deja encendidos los modelos que cada pantalla elige sola y apaga los de la nube", () => {
    const imagen = listaImagen(TODO).models as { model: string; is_disabled?: boolean; full_name?: string }[];
    for (const id of ["nano_banana_pro", "gpt_image_1p5", "flux_2_lora_angles"]) expect(imagen.find((m) => m.model === id)?.is_disabled).not.toBe(true);
    expect(imagen.find((m) => m.model === "nano_banana_pro")?.full_name).toContain("en esta PC");
    expect(imagen.filter((m) => m.is_disabled).length).toBeGreaterThan(3);
    const video = listaVideo(TODO).models as { model: string; is_disabled?: boolean }[];
    expect(video.find((m) => m.model === ID_VIDEO)?.is_disabled).not.toBe(true);
    expect(video.some((m) => m.model === "wan_2p2_calidad_local")).toBe(true);
  });

  it("sin el modelo de retoque no ofrece los ángulos", () => {
    const imagen = listaImagen({ ...TODO, retoque: false }).models as { model: string; is_disabled?: boolean }[];
    expect(imagen.find((m) => m.model === "flux_2_lora_angles")?.is_disabled ?? true).toBe(true);
  });

  it("solo orienta la composición de una imagen comercial nueva sin indicaciones específicas", () => {
    const prompt = "Foto de producto para una cafetería";
    const base = { model: "nano_banana_pro", prompt };
    expect(planDeImagen(base, TODO, sinMedidas)).toMatchObject({ prompt: expect.stringContaining("composición legible") });
    expect(planDeImagen({ ...base, image_media_tokens: [T1] }, TODO, sinMedidas)).toMatchObject({ prompt });
    for (const texto of [prompt + " con iluminación tenue", prompt + " sin marketing", prompt.padEnd(2000, "a")]) {
      expect(planDeImagen({ ...base, prompt: texto }, TODO, sinMedidas)).toMatchObject({ prompt: texto });
    }
  });

  it("arma el plan de una imagen: cualquier id sirve y el formato que falta es el de la pantalla", () => {
    const p = planDeImagen({ model: "nano_banana_pro", prompt: " un gato ", image_batch_count: 4 }, TODO, sinMedidas);
    expect(p).toMatchObject({ clase: "image", prompt: "un gato", resolucion: "1600x896", cantidad: 4, referencias: [] });
    expect(planDeImagen({ model: "uno_que_no_existe", prompt: "x", aspect_ratio: "square" }, TODO, sinMedidas)).toMatchObject({ resolucion: "1280x1280", cantidad: 1 });
  });

  it("con «auto» sigue a la imagen; con «wide» del lienzo también, si es apaisada", () => {
    const ancha = () => ({ ancho: 1920, alto: 1080 });
    const alta = () => ({ ancho: 1080, alto: 1920 });
    expect(planDeImagen({ model: "gpt_image_1p5", prompt: "x", image_media_tokens: [T1] }, TODO, alta)).toMatchObject({ resolucion: "896x1600" });
    expect(planDeImagen({ model: "gpt_image_1p5", prompt: "x", image_media_tokens: [T1], aspect_ratio: "wide" }, TODO, ancha)).toMatchObject({ resolucion: "1600x896" });
    expect(planDeImagen({ model: "gpt_image_1p5", prompt: "x", image_media_tokens: [T1], aspect_ratio: "wide" }, TODO, alta)).toMatchObject({ resolucion: "1536x1024" });
    expect(planDeImagen({ model: "gpt_image_1p5", prompt: "x", aspect_ratio: "tall" }, TODO, sinMedidas)).toMatchObject({ resolucion: "1024x1536" });
    expect(tamanoParecido(1000, 1000)).toBe("1280x1280");
  });

  it("rechaza con palabras claras lo que esta PC no hace", () => {
    expect(() => planDeImagen({ model: "x", prompt: "" }, TODO, sinMedidas)).toThrow(PedidoInvalido);
    expect(() => planDeImagen({ model: "x", prompt: "y", inpainting_mask_image_media_token: T1 }, TODO, sinMedidas)).toThrow(/pintar la zona/);
    expect(() => planDeImagen({ model: "x", prompt: "y", image_media_tokens: [T1] }, { ...TODO, retoque: false }, sinMedidas)).toThrow(/todavía no está/);
    expect(() => planDeVideo({ model: ID_VIDEO, prompt: "y" }, { imagen: true, retoque: true, planos: {} }, sinMedidas)).toThrow(/video/);
    expect(() => planDeVideo({ model: "wan_2p2_i2v_local", prompt: "y" }, TODO, sinMedidas)).toThrow(/imagen de inicio/);
  });

  it("la pantalla de ángulos se vuelve una instrucción para Qwen Edit", () => {
    expect(instruccionDeAngulo({})).toBe("");
    expect(instruccionDeAngulo({ horizontal: 315 })).toContain("45 degrees to the left");
    expect(instruccionDeAngulo({ horizontal: 180 })).toContain("from the back");
    expect(instruccionDeAngulo({ vertical: -30, zoom: 10 })).toMatch(/Lower the camera 30.*close-up/);
    const p = planDeImagen({ model: "flux_2_lora_angles", prompt: "", image_media_tokens: [T1, T1], adjust_horizontal_angle: 90, image_batch_count: 4 }, TODO, sinMedidas);
    expect(p).toMatchObject({ cantidad: 1, referencias: [T1] });
    expect(() => planDeImagen({ model: "flux_2_lora_angles", prompt: "" }, TODO, sinMedidas)).toThrow(/hace falta una imagen/);
  });

  it("en audio ofrece música (ACE-Step) y voz (Kokoro), y apaga lo demás", () => {
    const audio = listaAudio(TODO).models as { model: string; is_disabled?: boolean; full_name?: string }[];
    expect(audio.find((m) => m.model === ID_MUSICA)).toMatchObject({ is_disabled: false, full_name: expect.stringContaining("ACE-Step") });
    expect(audio.find((m) => m.model === ID_VOZ)).toMatchObject({ is_disabled: false, full_name: expect.stringContaining("Kokoro") });
    expect(audio.find((m) => m.model === "suno_sounds")).toMatchObject({ is_disabled: false, full_name: expect.stringContaining("Sonidos reales") });
    expect(audio.find((m) => m.model === "suno_remix")?.is_disabled).toBe(true);
    expect((listaAudio({ ...TODO, musica: false }).models as { model: string; is_disabled?: boolean }[]).find((m) => m.model === ID_MUSICA)?.is_disabled).toBe(true);
  });

  it("la música lleva letra sólo con estilo y sin «instrumental»; la voz lee el texto", () => {
    expect(planDeAudio({ model: ID_MUSICA, prompt: "una tarde en la playa" }, TODO)).toMatchObject({ modo: "musica", letra: "[Instrumental]", estilo: "instrumental, no vocals, una tarde en la playa" });
    expect(planDeAudio({ model: ID_MUSICA, prompt: "Te quiero ver", style_prompt: "pop, guitarra" }, TODO)).toMatchObject({ letra: "Te quiero ver", estilo: "pop, guitarra" });
    expect(planDeAudio({ model: ID_MUSICA, prompt: "olas", style_prompt: "lofi", is_instrumental: true }, TODO)).toMatchObject({ letra: "[Instrumental]", estilo: "instrumental, no vocals, lofi, olas" });
    expect(planDeAudio({ model: ID_VOZ, prompt: "Hola", speed: 5 }, TODO)).toMatchObject({ modo: "voz", velocidad: 2 });
    const trueno = planDeAudio({ model: "suno_sounds", prompt: "trueno lejano" }, TODO);
    expect(trueno).toMatchObject({ modo: "sonido", sonido: "r-thunder-distant", nombre: "Trueno lejano" });
    expect(tipoDelPlan(trueno)).toBe(TIPO_VOZ);
    expect(() => planDeAudio({ model: "suno_sounds", prompt: "zzzz" }, TODO)).toThrow(/No hay un sonido así/);
    expect(() => planDeAudio({ model: "suno_remix", prompt: "x" }, TODO)).toThrow(/sólo con texto/);
    expect(() => planDeAudio({ model: ID_MUSICA, prompt: " " }, TODO)).toThrow(PedidoInvalido);
    expect(() => planDeAudio({ model: ID_VOZ, prompt: "x" }, { ...TODO, voz: false })).toThrow(/voz/);
  });

  it("el video usa el modelo local pedido o el más rápido que haya", () => {
    expect(planDeVideo({ model: ID_VIDEO, prompt: "olas", duration_seconds: 5 }, TODO, sinMedidas)).toMatchObject({ clase: "video", plano: "rapido", formato: "16:9", segundos: 5 });
    expect(planDeVideo({ model: "wan_2p2_calidad_local", prompt: "olas", aspect_ratio: "tall_nine_by_sixteen" }, TODO, sinMedidas)).toMatchObject({ plano: "ti2v", formato: "9:16" });
    expect(planDeVideo({ model: ID_VIDEO, prompt: "", start_frame_image_media_token: T1 }, { ...TODO, planos: { i2v: true } }, () => ({ ancho: 900, alto: 1600 }))).toMatchObject({ plano: "i2v", inicio: T1, formato: "9:16" });
  });
});

const PIEZAS: Pieza[] = [
  ...piezasGeeper().slice(0, 2),
  { token: tokenDePieza("polyhaven", "rock_01"), fuente: "polyhaven", id: "rock_01", nombre: "Rock 01", categoria: "location" },
  { token: tokenDePieza("polyhaven", "sin-internet"), fuente: "polyhaven", id: "sin-internet", nombre: "Lamp", categoria: "object" },
];

function falsas() {
  const medios = new Map<string, Medio>();
  const trabajos = new Map<string, TrabajoMotor>();
  const notas: string[] = [];
  let n = 0;
  const deps: Dependencias = {
    disponibles: () => TODO,
    medios: {
      guardar: async (bytes, datos) => {
        const tipo = tipoDeBytes(bytes);
        if (!tipo) throw new Error("Ese archivo no es una imagen, un video ni un audio que se pueda usar aquí.");
        const m: Medio = { token: `m_${String(++n).padStart(32, "0")}`, clase: TIPOS_DE_MEDIO[tipo]!.clase, tipo, creado: new Date(2026, 0, n).toISOString(), interno: false, ...datos };
        medios.set(m.token, m);
        return m;
      },
      leer: async (t) => medios.get(t) ?? null,
      listar: async () => [...medios.values()].reverse(),
      quitar: async (t) => medios.delete(t),
      renombrar: async (t, nombre) => {
        const m = medios.get(t);
        if (m) medios.set(t, { ...m, nombre });
        return !!m;
      },
    },
    biblioteca3d: {
      listar: async () => PIEZAS,
      traer: async (t) => {
        const x = PIEZAS.find((y) => y.token === t);
        if (!x) return null;
        if (x.id === "sin-internet") throw new Error("fetch failed");
        const m: Medio = { token: t, clase: "mesh", tipo: "glb", creado: new Date().toISOString(), origen: "biblioteca", interno: false, nombre: x.nombre, categoria: x.categoria };
        medios.set(t, m);
        return m;
      },
    },
    trabajos: {
      encolar: async (plan, idem) => {
        const previo = [...trabajos.values()].find((t) => (t as TrabajoMotor & { idem?: string }).idem === idem);
        if (previo) return previo.id;
        const t = { id: `t${trabajos.size + 1}`, estado: "pendiente", etapa: "", progreso: 0, error: null, plan, medios: [], intentos: 0, creado: new Date(), iniciado: null, terminado: null, idem };
        trabajos.set(t.id, t);
        return t.id;
      },
      encolarFondo: async (imagen, idem) => {
        const previo = [...trabajos.values()].find((t) => (t as TrabajoMotor & { idem?: string }).idem === idem);
        if (previo) return previo.id;
        const t = { id: `t${trabajos.size + 1}`, tipo: "fondo" as const, estado: "pendiente", etapa: "", progreso: 0, error: null, plan: null, medios: [], intentos: 0, creado: new Date(), iniciado: null, terminado: null, idem, imagen };
        trabajos.set(t.id, t);
        return t.id;
      },
      encolarFoto3d: async (pedido3d, idem) => {
        const t = { id: `t${trabajos.size + 1}`, tipo: "objeto3d" as const, estado: "pendiente", etapa: "", progreso: 0, error: null, plan: null, medios: [], intentos: 0, creado: new Date(), iniciado: null, terminado: null, idem, pedido3d };
        trabajos.set(t.id, t);
        return t.id;
      },
      listar: async () => [...trabajos.values()],
      leer: async (id) => trabajos.get(id) ?? null,
      cancelar: async (id) => void trabajos.delete(id),
    },
    organizar: almacenEnMemoria(),
    anotar: (m) => notas.push(m),
  };
  return { deps, medios, trabajos, notas };
}

const pedido = (metodo: string, ruta: string, extra: Partial<Pedido> = {}): Pedido => ({ metodo, ruta, consulta: new URLSearchParams(), base: "http://localhost:12345", ...extra });
const formulario = (campo: string, bytes: Buffer, mas: Record<string, string> = {}) => {
  const f = new FormData();
  f.append(campo, new File([new Uint8Array(bytes)], "foto.png"));
  for (const [k, v] of Object.entries(mas)) f.append(k, v);
  return f;
};

describe("ArtCraft con Geeper de motor: la API", () => {
  it("da sesión, créditos de sobra y costo cero", async () => {
    const api = crearApi(falsas().deps);
    expect((await api(pedido("GET", "/v1/session"))).cuerpo).toMatchObject({ success: true, logged_in: true });
    expect((await api(pedido("GET", "/v1/credits/namespace/artcraft"))).cuerpo).toMatchObject({ sum_total_credits: 999_999 });
    expect((await api(pedido("POST", "/v1/omni_gen/cost/video"))).cuerpo).toMatchObject({ cost_in_credits: 0, is_free: true });
  });

  it("un pedido de imagen entra a la cola una sola vez y se puede seguir", async () => {
    const { deps, trabajos, medios } = falsas();
    const api = crearApi(deps);
    const json = { model: "nano_banana_pro", prompt: "un faro", image_batch_count: 2, idempotency_token: "abc" };
    const r1 = (await api(pedido("POST", "/v1/omni_gen/generate/image", { json }))).cuerpo as { inference_job_token: string };
    const r2 = (await api(pedido("POST", "/v1/omni_gen/generate/image", { json }))).cuerpo as { inference_job_token: string };
    expect(r1.inference_job_token).toBe(r2.inference_job_token);
    expect(trabajos.size).toBe(1);
    const job = ((await api(pedido("GET", `/v1/jobs/job/${r1.inference_job_token}`))).cuerpo as { state: { status: { status: string }; request: { maybe_prompt_token: string; maybe_model_title: string } } }).state;
    expect(job.status.status).toBe("pending");
    expect(job.request.maybe_model_title).toBe("Z-Image");
    expect((await api(pedido("GET", `/v1/prompts/${job.request.maybe_prompt_token}`))).cuerpo).toMatchObject({ prompt: { maybe_positive_prompt: "un faro", maybe_generation_provider: "Geeper", maybe_model_type: "Z-Image" } });

    // Al terminar: el resultado, su tanda (la ruta que pide el cliente de Rust) y el pedido del archivo.
    const m = await deps.medios.guardar(PNG, { origen: "generado", lote: "lote_1", prompt: "un faro", motor: "Z-Image" });
    trabajos.set(r1.inference_job_token, { ...trabajos.get(r1.inference_job_token)!, estado: "hecho", medios: [m.token], lote: "lote_1" });
    const hecho = ((await api(pedido("GET", "/v1/jobs/session"))).cuerpo as { jobs: { status: { status: string }; maybe_result: { entity_token: string; maybe_batch_token: string } }[] }).jobs[0]!;
    expect(hecho.status.status).toBe("complete_success");
    expect(hecho.maybe_result).toMatchObject({ entity_token: m.token, maybe_batch_token: "lote_1" });
    const tanda = (await api(pedido("GET", "/v1/media_files/batch_gen_redux/lote_1"))).cuerpo as { media_files: { token: string }[] };
    expect(tanda.media_files.map((x) => x.token)).toEqual([m.token]);
    expect((await api(pedido("GET", `/v1/prompts/prompt_${m.token.slice(2)}`))).estado).toBe(200);
    expect(medios.size).toBe(1);
  });

  it("rechaza pedidos con imágenes que no tiene y lo que no se crea aquí", async () => {
    const api = crearApi(falsas().deps);
    expect((await api(pedido("POST", "/v1/omni_gen/generate/image", { json: { model: "x", prompt: "y", image_media_tokens: [T1] } }))).estado).toBe(400);
    expect((await api(pedido("POST", "/v1/omni_gen/generate/audio", { json: {} }))).estado).toBe(400);
    expect((await api(pedido("POST", "/v1/generate/image/remove_background", { json: {} }))).cuerpo).toMatchObject({ success: false, error_message: expect.stringContaining("imagen") });
    expect((await api(pedido("POST", "/v1/generate/image/inpaint", { json: {} }))).estado).toBe(400);
    expect((await api(pedido("GET", "/v1/algo/que/no/existe"))).estado).toBe(404);
  });

  it("guarda lo que sube ArtCraft; la instantánea del lienzo no va a la biblioteca", async () => {
    const { deps } = falsas();
    const api = crearApi(deps);
    const subida = (await api(pedido("POST", "/v1/media_files/upload/image", { formulario: formulario("file", PNG) }))).cuerpo as { media_file_token: string };
    const foto = (await api(pedido("POST", "/v1/image_studio/scene_snapshot", { formulario: formulario("snapshot", PNG) }))).cuerpo as { snapshot_media_token: string };
    expect(subida.media_file_token).toMatch(/^m_/);
    expect((await deps.medios.leer(foto.snapshot_media_token))?.interno).toBe(true);
    const lista = (await api(pedido("GET", "/v1/media_files/list"))).cuerpo as { results: { token: string; maybe_title: string }[] };
    expect(lista.results.map((r) => r.token)).toEqual([subida.media_file_token]);
    expect((await api(pedido("POST", "/v1/media_files/upload/image", { formulario: formulario("file", Buffer.from("<script>alert(1)</script>")) }))).estado).toBe(400);

    expect((await api(pedido("POST", `/v1/media_files/rename/${subida.media_file_token}`, { json: { name: "Mi foto" } }))).estado).toBe(200);
    expect(((await api(pedido("GET", `/v1/media_files/file/${subida.media_file_token}`))).cuerpo as { media_file: { maybe_title: string } }).media_file.maybe_title).toBe("Mi foto");
    expect((await api(pedido("DELETE", `/v1/media_files/file/${subida.media_file_token}`))).estado).toBe(200);
  });

  it("sin carpetas ni etiquetas todavía, las listas van vacías; personajes también", async () => {
    const api = crearApi(falsas().deps);
    expect((await api(pedido("GET", "/v1/folders/list_all"))).cuerpo).toMatchObject({ success: true, folders: [] });
    expect((await api(pedido("GET", "/v1/tags/list"))).cuerpo).toMatchObject({ tags: [] });
    expect((await api(pedido("GET", "/v1/characters/session"))).cuerpo).toMatchObject({ characters: [] });
    expect((await api(pedido("POST", "/v1/folders/create", { json: {} }))).estado).toBe(400);
    expect((await api(pedido("GET", "/v1/folders/folder/folder_000000000000000000000000"))).estado).toBe(404);
    expect((await api(pedido("POST", "/v1/analytics/active_user_v2", { json: {} }))).cuerpo).toMatchObject({ wait_for_retry_millis: expect.any(Number) });
  });

  it("el enrutador reparte cada ruta a lo suyo (huella de estados y cuerpos)", async () => {
    const api = crearApi(falsas().deps);
    const rutas: [string, string, Partial<Pedido>?][] = [
      ["GET", "/v1/subscriptions/namespace/artcraft"],
      ["GET", "/v1/billing/active_subscriptions"],
      ["GET", "/v1/omni_gen/models/image"],
      ["GET", "/v1/omni_gen/models/video"],
      ["GET", "/v1/omni_gen/models/audio"],
      ["GET", "/v1/omni_gen/models/otra"],
      ["POST", "/v1/omni_gen/cost/image"],
      ["POST", "/v1/generate/image/inpaint"],
      ["POST", "/v1/tts/inference", { json: { inference_text: "hola", uuid_idempotency_token: "u1" } }],
      ["POST", "/v1/tts/inference", { json: {} }],
      ["GET", "/v1/jobs/session"],
      ["GET", "/v1/jobs/batch"],
      ["GET", "/v1/jobs/job/nada"],
      ["DELETE", "/v1/jobs/job/nada"],
      ["PUT", "/v1/jobs/job/nada"],
      ["POST", "/v1/media_files/upload/new_scene"],
      ["POST", "/v1/media_files/upload/spz"],
      ["POST", "/v1/media_files/upload/pmx"],
      ["POST", "/v1/media_files/upload/image", {}],
      ["POST", "/v1/image_studio/scene_snapshot", {}],
      ["POST", `/v1/media_files/rename/${T1}`, { json: { name: 3 } }],
      ["POST", `/v1/media_files/rename/${T1}`, { json: { name: "x" } }],
      ["POST", `/v1/media_files/visibility/${T1}`],
      ["POST", `/v1/media_files/cover_image/${T1}`],
      ["GET", `/v1/media_files/file/${T1}`],
      ["DELETE", `/v1/media_files/file/${T1}`],
      ["POST", `/v1/media_files/file/${T1}`],
      ["GET", "/v1/media_files/batch"],
      ["GET", "/v1/media_files/batch/lote_1"],
      ["GET", "/v1/media_files/batch_gen_redux/lote_1"],
      ["GET", "/v1/media_files/list"],
      ["GET", "/v1/media_files/search_session"],
      ["GET", "/v1/media_files/list/user/yo"],
      ["GET", "/v1/media_files/mesh/list"],
      ["GET", "/v1/media_files/list_featured"],
      ["GET", "/v1/media_files/search_featured"],
      ["GET", "/v1/media_files/splat/list"],
      ["GET", "/v1/media_files/project/list"],
      ["GET", `/v1/prompts/prompt_${"a".repeat(32)}`],
      ["GET", "/v1/prompts/prompt_job_nada"],
      ["GET", "/v1/prompt/batch"],
      ["GET", "/v1/prompts/batch"],
      ["GET", "/v1/characters/session"],
      ["POST", "/v1/character/crear"],
      ["GET", "/v1/folders/list_all"],
      ["POST", "/v1/analytics/active_user_v2"],
      ["POST", "/v1/logout"],
      ["GET", "/v1/test"],
      ["GET", "/v1/no/existe"],
      ["POST", "/v1/session"],
    ];
    const huella: string[] = [];
    for (const [m, r, extra] of rutas) {
      const res = await api(pedido(m, r, extra));
      huella.push(`${m} ${r} ${res.estado} ${JSON.stringify(res.cuerpo).slice(0, 90)}`);
    }
    expect(huella).toMatchSnapshot();
  });

  it("traduce los estados de la cola", () => {
    expect(estadoParaArtcraft({ estado: "corriendo", error: null, etapa: "Generando" }, false)).toEqual({ status: "started", mensaje: "Generando" });
    expect(estadoParaArtcraft({ estado: "hecho", error: null, etapa: "" }, false).status).toBe("complete_failure");
    expect(estadoParaArtcraft({ estado: "interrumpido", error: null, etapa: "" }, false).mensaje).toContain("Vuelve a pedirlo");
    expect(estadoParaArtcraft({ estado: "error", error: "sin memoria", etapa: "" }, false)).toEqual({ status: "complete_failure", mensaje: "sin memoria" });
  });
});

describe("ArtCraft con Geeper de motor: la puerta", () => {
  it("sólo atiende a esta PC y a ArtCraft", () => {
    expect(decidir({ metodo: "GET", host: "localhost:12345" }, 12345)).toEqual({ pasa: true });
    expect(decidir({ metodo: "POST", host: "localhost:12345", origen: "tauri://localhost" }, 12345).pasa).toBe(true);
    expect(decidir({ metodo: "GET", host: "malo.example:12345" }, 12345).pasa).toBe(false);
    expect(decidir({ metodo: "POST", host: "localhost:12345", origen: "https://malo.example" }, 12345).pasa).toBe(false);
    expect(decidir({ metodo: "PATCH", host: "localhost:12345" }, 12345).pasa).toBe(false);
    expect(decidir({ metodo: "PUT", host: "localhost:12345", origen: "tauri://localhost" }, 12345).pasa).toBe(true);
  });

  it("entiende los tramos de un video", () => {
    expect(tramo(undefined, 100)).toBeNull();
    expect(tramo("bytes=48-", 100)).toEqual({ desde: 48, hasta: 99 });
    expect(tramo("bytes=0-9", 100)).toEqual({ desde: 0, hasta: 9 });
    expect(tramo("bytes=-10", 100)).toEqual({ desde: 90, hasta: 99 });
    expect(tramo("bytes=200-", 100)).toBe("invalido");
    expect(tramo("cualquier cosa", 100)).toBe("invalido");
  });

  it("abre en un puerto de prueba, responde y rechaza otros orígenes", async () => {
    const puerto = 20_000 + Math.floor(Math.random() * 20_000);
    try {
      expect(await abrirPuertaArtcraft({ puerto, deps: falsas().deps })).toEqual({ abierta: true });
      const base = `http://127.0.0.1:${puerto}`;
      const sesion = await fetch(`${base}/v1/session`, { headers: { origin: "http://localhost" } });
      expect(sesion.status).toBe(200);
      expect(sesion.headers.get("set-cookie")).toContain("session=");
      expect(sesion.headers.get("access-control-allow-origin")).toBe("http://localhost");
      expect((await fetch(`${base}/v1/session`, { headers: { origin: "https://malo.example" } })).status).toBe(403);
      expect((await fetch(`${base}/medios/m_${"0".repeat(32)}/archivo.png`)).status).toBe(404);
      expect((await fetch(`${base}/v1/omni_gen/generate/image`, { method: "POST", headers: { "content-type": "application/json" }, body: "{no es json" })).status).toBe(400);
    } finally {
      await cerrarPuertaArtcraft();
    }
  });
});

describe("ArtCraft con Geeper de motor: lo que se deja en el equipo", () => {
  let dir = "";
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "geeper-artcraft-"));
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it("apunta a esta PC guardando lo que había", async () => {
    const casa = path.join(dir, "casa");
    expect(await apuntarAGeeper(casa)).toBe(true);
    expect(await apuntarAGeeper(casa)).toBe(false);
    expect(JSON.parse(await readFile(path.join(casa, "settings", "env_configs.json"), "utf8"))).toMatchObject({ storyteller_host: "localhost", storyteller_port: 12345 });
  });

  it("suma la sesión sin tocar las otras cookies", async () => {
    const otra = { raw_cookie: "session=nube; Path=/", domain: { HostOnly: "api.storyteller.ai" } };
    const nuevas = conSesionLocal([otra], Date.UTC(2026, 0, 1))!;
    expect(nuevas).toHaveLength(3);
    expect(nuevas[0]).toBe(otra);
    expect(conSesionLocal(nuevas)).toBeNull();
    const cache = path.join(dir, "cache");
    expect(await dejarSesion(cache)).toBe(true);
    expect(await dejarSesion(cache)).toBe(false);
    await writeFile(path.join(dir, ".cookies"), "esto no es json");
    expect(await dejarSesion(dir)).toBe(false);
    expect(await readFile(path.join(dir, ".cookies"), "utf8")).toBe("esto no es json");
  });

  it("pone el permiso en el programa sólo si el texto aparece una vez, y guarda el original", async () => {
    expect(TEXTO_NUEVO).toHaveLength(TEXTO_ORIGINAL.length);
    const programa = Buffer.from(`...default-src ${TEXTO_ORIGINAL} 'self'...`);
    const con = conPermisoLocal(programa) as Buffer;
    expect(con.length).toBe(programa.length);
    expect(con.toString()).toContain("http://localhost:12345");
    expect(conPermisoLocal(con)).toBe("ya");
    expect(conPermisoLocal(Buffer.from("otra versión"))).toBeNull();
    expect(conPermisoLocal(Buffer.concat([programa, programa]))).toBeNull();
    const ruta = path.join(dir, "artcraft");
    await writeFile(ruta, programa);
    expect(await permitirArchivosLocales(ruta)).toBe("puesto");
    expect(await permitirArchivosLocales(ruta)).toBe("ya");
    expect((await readFile(`${ruta}.original`)).equals(programa)).toBe(true);
  });

  it("nota si falta la pieza para ver videos", () => {
    expect(faltaDecodificador([path.join(dir, "no-existe")])).toBe(false);
    expect(faltaDecodificador([dir])).toBe(true);
  });
});

describe("ArtCraft con Geeper de motor: los archivos y el worker", () => {
  let dir = "";
  const antes = process.env.GEEPER_DATA;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "geeper-artcraft-datos-"));
    process.env.GEEPER_DATA = dir;
  });
  afterAll(async () => {
    if (antes === undefined) delete process.env.GEEPER_DATA;
    else process.env.GEEPER_DATA = antes;
    await rm(dir, { recursive: true, force: true });
  });

  it("reconoce los archivos por sus bytes", () => {
    expect(tipoDeBytes(PNG)).toBe("png");
    expect(tipoDeBytes(Buffer.from("<html><script>alert(1)</script></html>"))).toBeNull();
    expect(tipoDeBytes(Buffer.from([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]))).toBe("mp4");
  });

  it("guarda, renombra y quita sin borrar el archivo", async () => {
    const m = await guardarMedio({ bytes: PNG }, { origen: "subido" });
    expect(m).toMatchObject({ clase: "image", tipo: "png", interno: false });
    await expect(guardarMedio({ bytes: Buffer.from("no soy una imagen, de verdad") }, { origen: "subido" })).rejects.toThrow();
    expect(await renombrarMedio(m.token, "  Mi\nfoto  ")).toBe(true);
    expect((await leerMedio(m.token))?.nombre).toBe("Mi foto");
    expect(await quitarMedio(m.token)).toBe(true);
    expect((await leerMedio(m.token))?.quitado).toBeTruthy();
    expect(await restaurarMedio(m.token)).toBe(true);
    expect((await leerMedio(m.token))?.quitado).toBeUndefined();
    expect(await quitarMedio(m.token)).toBe(true);
    expect((await listarMedios()).find((x) => x.token === m.token)?.quitado).toBeTruthy();
    expect(await leerMedio("../../etc/passwd")).toBeNull();
  });

  it("guarda un modelo 3D con el token fijo de la biblioteca, sin miniatura", async () => {
    const token = tokenDePieza("polyhaven", "rock_01");
    const m = await guardarMedio({ bytes: GLB }, { origen: "biblioteca", nombre: "Rock 01", categoria: "location" }, token);
    expect(m).toMatchObject({ token, clase: "mesh", tipo: "glb", categoria: "location" });
    expect(await leerMedio(token)).toMatchObject({ nombre: "Rock 01" });
  });

  it("el worker deja la música y la voz en WAV", async () => {
    const wav = path.join(dir, "fuente.wav");
    const muestras = 4800;
    const b = Buffer.alloc(44 + muestras * 2);
    b.write("RIFF", 0, "latin1"); b.writeUInt32LE(36 + muestras * 2, 4); b.write("WAVEfmt ", 8, "latin1");
    b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(48000, 24); b.writeUInt32LE(96000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
    b.write("data", 36, "latin1"); b.writeUInt32LE(muestras * 2, 40);
    await writeFile(wav, b);
    const ctx = { log: () => {} } as unknown as Parameters<typeof generarParaArtcraft>[0];
    const sinVideo = { imagenes: async () => [], plano: async () => "" };
    const musica: Plan = { clase: "audio", modelo: ID_MUSICA, prompt: "olas", modo: "musica", letra: "[Instrumental]", estilo: "lofi", segundos: 60 };
    let pedidoMusica: Record<string, unknown> = {};
    const r = await generarParaArtcraft(ctx, "t3", { plan: musica }, { ...sinVideo, audio: async (op) => ((pedidoMusica = op.ajustes as Record<string, unknown>), wav) });
    expect(pedidoMusica).toMatchObject({ model_type: "ace_step_v1_5", prompt: "[Instrumental]", alt_prompt: "lofi", duration_seconds: 60 });
    expect(await leerMedio(r.medios[0]!)).toMatchObject({ clase: "audio", tipo: "wav", motor: "ACE-Step", prompt: "olas" });
    const voz: Plan = { clase: "audio", modelo: ID_VOZ, prompt: "Hola", modo: "voz", velocidad: 1.2 };
    const dicho: unknown[] = [];
    const v = await generarParaArtcraft(ctx, "t4", { plan: voz }, { ...sinVideo, voz: async (texto, quien, vel, salida) => { dicho.push(texto, quien, vel); await writeFile(salida, b); } });
    expect(dicho).toEqual(["Hola", "ef_dora", 1.2]);
    expect(await leerMedio(v.medios[0]!)).toMatchObject({ tipo: "wav", motor: "Kokoro" });
  });

  it("el worker guarda lo que deja el modelo como una tanda", async () => {
    const salidas = [path.join(dir, "a.png"), path.join(dir, "b.png")];
    for (const s of salidas) await writeFile(s, PNG);
    const plan: Plan = { clase: "image", modelo: "nano_banana_pro", prompt: "un faro", referencias: [], resolucion: "1600x896", cantidad: 2 };
    const registro: string[] = [];
    const ctx = { log: (m: string) => void registro.push(m) } as unknown as Parameters<typeof generarParaArtcraft>[0];
    const r = await generarParaArtcraft(ctx, "t1", { plan }, { imagenes: async () => salidas, plano: async () => salidas[0]! });
    expect(r.medios).toHaveLength(2);
    expect(r.lote).toMatch(/^lote_/);
    expect(await leerMedio(r.medios[0]!)).toMatchObject({ origen: "generado", prompt: "un faro", motor: "Z-Image", lote: r.lote, trabajo: "t1" });
    await expect(generarParaArtcraft(ctx, "t2", { plan: { ...plan, referencias: [T1] } }, { imagenes: async () => [], plano: async () => "" })).rejects.toThrow(/Vuelve a pedirlo/);
  });
});

describe("ArtCraft con Geeper de motor: audio", () => {
  it("encola música y voz, también por la ruta vieja de texto a voz", async () => {
    const { deps, trabajos } = falsas();
    const api = crearApi(deps);
    const r = await api(pedido("POST", "/v1/omni_gen/generate/audio", { json: { model: ID_MUSICA, prompt: "lluvia suave", idempotency_token: "a1" } }));
    expect(r.cuerpo).toMatchObject({ success: true, inference_job_token: "t1" });
    const tts = await api(pedido("POST", "/v1/tts/inference", { json: { tts_model_token: "weight_x", inference_text: "Hola", uuid_idempotency_token: "a2" } }));
    expect(tts.cuerpo).toMatchObject({ success: true, inference_job_token: "t2" });
    expect(trabajos.get("t2")?.plan).toMatchObject({ clase: "audio", modo: "voz", prompt: "Hola" });
    const mal = await api(pedido("POST", "/v1/tts/inference", { json: { inference_text: "" } }));
    expect(mal.cuerpo).toMatchObject({ success: false, BadInput: expect.any(String) });
    const job = await api(pedido("GET", "/v1/jobs/job/t1"));
    expect((job.cuerpo as { state: { request: Record<string, unknown> } }).state.request).toMatchObject({ inference_category: "audio_generation", maybe_model_title: "ACE-Step" });
  });
});

describe("ArtCraft con Geeper de motor: la biblioteca 3D", () => {
  const consulta = (o: Record<string, string>) => new URLSearchParams(o);
  const titulos = (r: { cuerpo: unknown }) => (r.cuerpo as { results: { maybe_title: string }[] }).results.map((x) => x.maybe_title);

  it("«Destacados» muestra los objetos de Geeper y Poly Haven por pestaña y por búsqueda", async () => {
    const api = crearApi(falsas().deps);
    const objetos = await api(pedido("GET", "/v1/media_files/list_featured", { consulta: consulta({ filter_engine_categories: "object" }) }));
    expect(titulos(objetos)).toEqual(["Taza (Geeper)", "Botella (Geeper)", "Lamp"]);
    expect((objetos.cuerpo as { results: Record<string, unknown>[] }).results[0]).toMatchObject({ media_class: "mesh", media_type: "glb", maybe_engine_category: "object", is_featured: true });
    expect(titulos(await api(pedido("GET", "/v1/media_files/list_featured", { consulta: consulta({ filter_engine_categories: "location" }) })))).toEqual(["Rock 01"]);
    expect(titulos(await api(pedido("GET", "/v1/media_files/list_featured", { consulta: consulta({ filter_engine_categories: "character", filter_media_type: "glb" }) })))).toEqual([]);
    expect(titulos(await api(pedido("GET", "/v1/media_files/search_featured", { consulta: consulta({ search_term: "taza" }) })))).toEqual(["Taza (Geeper)"]);
    expect(titulos(await api(pedido("GET", "/v1/media_files/list_featured", { consulta: consulta({ filter_media_type: "spz" }) })))).toEqual([]);
  });

  it("un modelo de la biblioteca se trae al ponerlo en la escena; sin internet, lo dice", async () => {
    const { deps, notas } = falsas();
    const api = crearApi(deps);
    const r = await api(pedido("GET", `/v1/media_files/file/${PIEZAS[2]!.token}`));
    expect(r.estado).toBe(200);
    expect((r.cuerpo as { media_file: { media_links: { cdn_url: string } } }).media_file.media_links.cdn_url).toMatch(/\/medios\/m_[a-f0-9]{32}\/archivo\.glb$/);
    const mal = await api(pedido("GET", `/v1/media_files/file/${PIEZAS[3]!.token}`));
    expect(mal.estado).toBe(502);
    expect(notas.join()).toMatch(/biblioteca 3D/);
    // Lo traído de la biblioteca no aparece entre lo de la persona.
    expect(titulos(await api(pedido("GET", "/v1/media_files/mesh/list")))).toEqual([]);
  });

  it("sube un modelo propio en GLB a su pestaña, y las imágenes y videos sirven de planos", async () => {
    const { deps } = falsas();
    const api = crearApi(deps);
    const f = new FormData();
    f.append("file", new File([new Uint8Array(GLB)], "silla.glb"));
    f.append("engine_category", "object");
    f.append("maybe_title", "Mi silla");
    expect((await api(pedido("POST", "/v1/media_files/upload/new_engine_asset", { formulario: f }))).estado).toBe(200);
    await api(pedido("POST", "/v1/media_files/upload/image", { formulario: formulario("file", PNG) }));
    const mios = (cat: string) => api(pedido("GET", "/v1/media_files/list/user/yo", { consulta: consulta({ filter_engine_categories: cat }) }));
    expect(titulos(await mios("object"))).toEqual(["Mi silla"]);
    expect(titulos(await mios("location"))).toEqual([]);
    expect(titulos(await mios("image_plane"))).toEqual(["foto.png"]);
    expect(titulos(await api(pedido("GET", "/v1/media_files/mesh/list")))).toEqual(["Mi silla"]);
    // En la biblioteca de imágenes y videos no se mezclan los modelos.
    expect(titulos(await api(pedido("GET", "/v1/media_files/list")))).toEqual(["foto.png"]);
    const raro = await api(pedido("POST", "/v1/media_files/upload/new_engine_asset", { formulario: formulario("file", Buffer.from("o cubo\nv 0 0 0\n")) }));
    expect(raro.estado).toBe(400);
  });

  it("avisa lo que no puede guardar: escenas y otros formatos 3D", async () => {
    const api = crearApi(falsas().deps);
    const escena = await api(pedido("POST", "/v1/media_files/upload/new_scene", { formulario: formulario("file", Buffer.from("{}")) }));
    expect(escena).toMatchObject({ estado: 400, cuerpo: { error_message: expect.stringMatching(/Guardar la escena/) } });
    expect((await api(pedido("POST", "/v1/media_files/upload/spz"))).cuerpo).toMatchObject({ error_message: expect.stringMatching(/GLB/) });
    expect((await api(pedido("POST", `/v1/media_files/cover_image/${T1}`))).estado).toBe(200);
  });

  it("reparte Poly Haven en objetos, lugares y criaturas, con tokens que no cambian", () => {
    expect(categoriaPh(["furniture", "props"])).toBe("object");
    expect(categoriaPh(["nature", "rocks"])).toBe("location");
    expect(categoriaPh(["creature"])).toBe("creature");
    expect(tokenDePieza("polyhaven", "rock_01")).toBe(tokenDePieza("polyhaven", "rock_01"));
    expect(tokenDePieza("polyhaven", "rock_01")).toMatch(/^m_[a-f0-9]{32}$/);
    expect(tokenDePieza("geeper", "taza")).not.toBe(tokenDePieza("polyhaven", "taza"));
  });

  it("junta un glTF con su .bin y su textura en un GLB, sin leer fuera de su carpeta", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "geeper-gltf-"));
    try {
      await writeFile(path.join(dir, "m.bin"), Buffer.from([1, 2, 3, 4, 5, 6]));
      await writeFile(path.join(dir, "tex.png"), PNG);
      const gltf = { asset: { version: "2.0" }, buffers: [{ uri: "m.bin", byteLength: 6 }], bufferViews: [{ buffer: 0, byteOffset: 2, byteLength: 4 }], images: [{ uri: "tex.png" }] };
      await writeFile(path.join(dir, "m.gltf"), JSON.stringify(gltf));
      const glb = await gltfAGlb(path.join(dir, "m.gltf"));
      expect(tipoDeBytes(glb)).toBe("glb");
      expect(glb.readUInt32LE(8)).toBe(glb.length);
      const largoJson = glb.readUInt32LE(12);
      const j = JSON.parse(glb.toString("utf8", 20, 20 + largoJson)) as typeof gltf & { images: { bufferView: number; mimeType: string; uri?: string }[]; buffers: { uri?: string; byteLength: number }[] };
      expect(j.images[0]).toMatchObject({ bufferView: 1, mimeType: "image/png" });
      expect(j.images[0]!.uri).toBeUndefined();
      expect(j.buffers).toEqual([{ byteLength: 8 + PNG.length + ((4 - (PNG.length % 4)) % 4) }]);
      const bin = glb.subarray(20 + largoJson + 8);
      expect([...bin.subarray(2, 6)]).toEqual([3, 4, 5, 6]);
      expect(bin.subarray(8, 8 + PNG.length).equals(PNG)).toBe(true);
      await writeFile(path.join(dir, "malo.gltf"), JSON.stringify({ asset: { version: "2.0" }, buffers: [{ uri: "../../etc/passwd", byteLength: 1 }] }));
      await expect(gltfAGlb(path.join(dir, "malo.gltf"))).rejects.toThrow(/fuera de su carpeta/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("ArtCraft con Geeper de motor: carpetas y etiquetas", () => {
  async function conDos() {
    const f = falsas();
    const api = crearApi(f.deps);
    const a = await f.deps.medios.guardar(PNG, { origen: "subido", nombre: "playa.png" });
    const b = await f.deps.medios.guardar(PNG, { origen: "generado", prompt: "un faro" });
    return { ...f, api, a, b };
  }
  type Carpeta = { token: string; name: string; maybe_parent_folder_token: string | null; last_media_thumbnails: { token: string; cdn_url: string }[]; has_star: boolean; maybe_color_code: string | null };

  it("crea carpetas y subcarpetas, las renombra, marca y pinta, y las borra sin perder archivos", async () => {
    const { api, a, b, deps } = await conDos();
    const viaje = ((await api(pedido("POST", "/v1/folders/create", { json: { name: "  Viaje\n2026 ", maybe_color_code: "blue" } }))).cuerpo as { folder: Carpeta }).folder;
    expect(viaje).toMatchObject({ name: "Viaje 2026", maybe_color_code: "blue", has_star: false, maybe_parent_folder_token: null });
    expect(viaje.token).toMatch(/^folder_[a-f0-9]{24}$/);
    const fotos = ((await api(pedido("POST", "/v1/folders/create", { json: { name: "Fotos", maybe_parent_folder_token: viaje.token } }))).cuerpo as { folder: Carpeta }).folder;
    expect(fotos.maybe_parent_folder_token).toBe(viaje.token);
    // Meter a la madre dentro de su hija armaría un ciclo: se ignora.
    expect((await api(pedido("POST", `/v1/folders/subfolders/${fotos.token}/bulk_add`, { json: { subfolder_tokens: [viaje.token] } }))).cuerpo).toMatchObject({ accepted_subfolder_tokens: [] });
    expect(((await api(pedido("GET", `/v1/folders/subfolders/${viaje.token}`))).cuerpo as { subfolders: Carpeta[] }).subfolders.map((c) => c.name)).toEqual(["Fotos"]);

    for (const [ruta, json] of [["rename", { new_name: "Vacaciones" }], ["star", { has_star: true }], ["color_code", { maybe_color_code: "<script>" }]] as const)
      expect((await api(pedido("PUT", `/v1/folders/folder/${viaje.token}/${ruta}`, { json }))).estado).toBe(200);
    expect(((await api(pedido("GET", `/v1/folders/folder/${viaje.token}`))).cuerpo as { folder: Carpeta }).folder).toMatchObject({ name: "Vacaciones", has_star: true, maybe_color_code: null });

    expect((await api(pedido("POST", `/v1/folders/media_files/${viaje.token}/bulk_add`, { json: { media_file_tokens: [a.token, b.token, "m_" + "f".repeat(32), "basura"] } }))).cuerpo).toMatchObject({ accepted_media_file_tokens: [a.token, b.token] });
    const dentro = ((await api(pedido("GET", `/v1/folders/media_files/${viaje.token}`))).cuerpo as { media_files: { token: string; added_to_folder_at: string; media_links: { cdn_url: string } }[] }).media_files;
    expect(dentro.map((m) => m.token).sort()).toEqual([a.token, b.token].sort());
    expect(dentro[0]!.media_links.cdn_url).toMatch(/^http:\/\/localhost:12345\/medios\/m_/);
    expect(((await api(pedido("GET", "/v1/folders/list_all"))).cuerpo as { folders: Carpeta[] }).folders[0]!.last_media_thumbnails).toHaveLength(2);
    expect(((await api(pedido("GET", "/v1/folders/media_files_without_folder"))).cuerpo as { media_files: unknown[] }).media_files).toHaveLength(0);

    const r = (await api(pedido("POST", `/v1/folders/media_files/${fotos.token}/bulk_move`, { json: { media_file_tokens: [a.token], source_folder: viaje.token } }))).cuerpo;
    expect(r).toMatchObject({ added_to_destination_count: 1, removed_from_source_count: 1 });
    expect((await api(pedido("PUT", `/v1/folders/folder/${fotos.token}/cover_image`, { json: { maybe_media_file_token: a.token } }))).cuerpo).toMatchObject({ maybe_resolved_cover_media_file_token: a.token });

    // Un archivo quitado de la biblioteca deja de verse dentro de la carpeta.
    await deps.medios.quitar(b.token);
    expect(((await api(pedido("GET", `/v1/folders/media_files/${viaje.token}`))).cuerpo as { media_files: unknown[] }).media_files).toHaveLength(0);

    expect((await api(pedido("DELETE", `/v1/folders/folder/${viaje.token}`))).estado).toBe(200);
    const quedan = ((await api(pedido("GET", "/v1/folders/list_all"))).cuerpo as { folders: Carpeta[] }).folders;
    expect(quedan).toHaveLength(1);
    expect(quedan[0]).toMatchObject({ name: "Fotos", maybe_parent_folder_token: null });
    expect(await deps.medios.leer(a.token)).not.toBeNull();
  });

  it("etiqueta archivos sin repetir, cuenta usos y busca por etiqueta", async () => {
    const { api, a, b } = await conDos();
    type Etiqueta = { tag_token: string; tag_value: string; tag_value_lowercase: string; use_count: number };
    const puestas = ((await api(pedido("POST", `/v1/tags/media_file/add/${a.token}`, { json: { maybe_tags_list: ["Playa", "#verano", "playa", "  ", 7] } }))).cuerpo as { tags: Etiqueta[] }).tags;
    expect(puestas.map((t) => t.tag_value)).toEqual(["Playa", "verano"]);
    expect((await api(pedido("POST", "/v1/tags/bulk_add", { json: { media_file_tokens: [a.token, b.token], maybe_tags_list: ["PLAYA"] } }))).cuerpo).toMatchObject({ accepted_media_file_tokens: [a.token, b.token] });
    const lista = ((await api(pedido("GET", "/v1/tags/list"))).cuerpo as { tags: Etiqueta[] }).tags;
    expect(lista[0]).toMatchObject({ tag_value: "Playa", tag_value_lowercase: "playa", use_count: 2 });
    const playa = lista[0]!.tag_token;
    expect(((await api(pedido("GET", `/v1/tags/media_files/with_tag/${playa}`))).cuerpo as { media_files: unknown[] }).media_files).toHaveLength(2);
    expect(((await api(pedido("POST", "/v1/tags/media_files/bulk_list_tags", { json: { media_file_tokens: [b.token] } }))).cuerpo as { media_files: { tags: Etiqueta[] }[] }).media_files[0]!.tags.map((t) => t.tag_value)).toEqual(["Playa"]);

    expect((await api(pedido("PUT", `/v1/tags/rename/${playa}`, { json: { new_tag_value: "verano" } }))).estado).toBe(400);
    expect((await api(pedido("PUT", `/v1/tags/rename/${playa}`, { json: { new_tag_value: "Mar" } }))).cuerpo).toMatchObject({ tag: { tag_value: "Mar" } });
    expect((await api(pedido("POST", `/v1/tags/media_file/set/${a.token}`, { json: { maybe_tags_list: ["Mar"] } }))).cuerpo).toMatchObject({ removed_count: 1 });
    // «verano» ya no está en ningún archivo: desaparece de la lista.
    expect(((await api(pedido("GET", "/v1/tags/list"))).cuerpo as { tags: Etiqueta[] }).tags.map((t) => t.tag_value)).toEqual(["Mar"]);
    expect((await api(pedido("DELETE", `/v1/tags/${playa}`, { json: {} }))).cuerpo).toMatchObject({ removed_link_count: 2 });
    expect(((await api(pedido("GET", "/v1/tags/media_files/list_untagged"))).cuerpo as { media_files: unknown[] }).media_files).toHaveLength(2);
  });

  it("quitar el fondo entra a la cola como un trabajo aparte, con su categoría", async () => {
    const { api, a, trabajos, deps } = await conDos();
    const json = { media_file_token: a.token, uuid_idempotency_token: "u1" };
    const r1 = (await api(pedido("POST", "/v1/generate/image/remove_background", { json }))).cuerpo as { inference_job_token: string };
    const r2 = (await api(pedido("POST", "/v1/generate/image/remove_background", { json }))).cuerpo as { inference_job_token: string };
    expect(r1.inference_job_token).toBe(r2.inference_job_token);
    expect(trabajos.get(r1.inference_job_token)).toMatchObject({ tipo: "fondo", imagen: a.token });
    const sinFondo = await deps.medios.guardar(PNG, { origen: "generado", motor: "BiRefNet" });
    trabajos.set(r1.inference_job_token, { ...trabajos.get(r1.inference_job_token)!, estado: "hecho", medios: [sinFondo.token] });
    const job = ((await api(pedido("GET", `/v1/jobs/job/${r1.inference_job_token}`))).cuerpo as { state: { request: { inference_category: string; maybe_model_title: string }; status: { status: string }; maybe_result: { entity_token: string } } }).state;
    expect(job).toMatchObject({ request: { inference_category: "background_removal", maybe_model_title: "BiRefNet" }, status: { status: "complete_success" }, maybe_result: { entity_token: sinFondo.token } });
    const audio = await deps.medios.guardar(Buffer.concat([Buffer.from("RIFF\0\0\0\0WAVE", "latin1"), Buffer.alloc(8)]), { origen: "subido" });
    expect((await api(pedido("POST", "/v1/generate/image/remove_background", { json: { media_file_token: audio.token } }))).estado).toBe(400);
  });

  it("«3D Object» de ArtCraft entra a la cola como una foto a 3D", async () => {
    const { api, a, trabajos } = await conDos();
    const lista = (await api(pedido("GET", "/v1/omni_gen/models/mesh"))).cuerpo as { models: { model: string }[] };
    expect(lista.models.length).toBeGreaterThan(0);
    const model = lista.models[0]!.model;
    const r = (await api(pedido("POST", "/v1/omni_gen/generate/mesh", { json: { model, front_image_media_token: a.token, idempotency_token: "m1" } }))).cuerpo as { inference_job_token: string };
    expect(trabajos.get(r.inference_job_token)).toMatchObject({ tipo: "objeto3d", pedido3d: { imagen: a.token } });
    expect((await api(pedido("POST", "/v1/omni_gen/generate/mesh", { json: { model } }))).estado).toBe(400);
  });
});

describe("ArtCraft con Geeper de motor: carpetas guardadas y fondo en el worker", () => {
  let dir = "";
  const antes = process.env.GEEPER_DATA;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "geeper-artcraft-organizar-"));
    process.env.GEEPER_DATA = dir;
  });
  afterAll(async () => {
    if (antes === undefined) delete process.env.GEEPER_DATA;
    else process.env.GEEPER_DATA = antes;
    await rm(dir, { recursive: true, force: true });
  });

  it("guarda carpetas en disco, en orden aunque lleguen juntas, y no guarda un cambio que falla", async () => {
    const almacen = almacenOrganizar();
    const nombres = await Promise.all(["A", "B", "C"].map((n) => almacen.cambiar((o) => {
      const t = `folder_${n.charCodeAt(0).toString(16).padStart(24, "0")}`;
      o.carpetas[t] = { token: t, nombre: n, estrella: false, creado: "", actualizado: "", medios: {} };
      return n;
    })));
    expect(nombres).toEqual(["A", "B", "C"]);
    await expect(almacen.cambiar((o) => {
      o.carpetas = {};
      throw new Error("no");
    })).rejects.toThrow("no");
    const enDisco = JSON.parse(await readFile(path.join(dir, "_artcraft", "organizar.json"), "utf8")) as { carpetas: Record<string, { nombre: string }> };
    expect(Object.values(enDisco.carpetas).map((c) => c.nombre).sort()).toEqual(["A", "B", "C"]);
  });

  it("un archivo roto no tumba la biblioteca: empieza de cero y lo deja al lado", async () => {
    const otro = await mkdtemp(path.join(os.tmpdir(), "geeper-artcraft-roto-"));
    process.env.GEEPER_DATA = otro;
    try {
      await writeFile(path.join(otro, "_artcraft-nada"), "");
      const { mkdir, readdir } = await import("node:fs/promises");
      await mkdir(path.join(otro, "_artcraft"), { recursive: true });
      await writeFile(path.join(otro, "_artcraft", "organizar.json"), "{roto");
      expect((await almacenOrganizar().leer()).carpetas).toEqual({});
      expect((await readdir(path.join(otro, "_artcraft"))).some((f) => f.startsWith("organizar.json.roto-"))).toBe(true);
    } finally {
      process.env.GEEPER_DATA = dir;
      await rm(otro, { recursive: true, force: true });
    }
  });

  it("el worker guarda la imagen sin fondo como archivo nuevo y deja la original", async () => {
    const original = await guardarMedio({ bytes: PNG }, { origen: "subido", nombre: "perro.jpg" });
    const ctx = { log: () => {} } as unknown as Parameters<typeof quitarFondoParaArtcraft>[0];
    const r = await quitarFondoParaArtcraft(ctx, "t9", { fondo: { imagen: original.token } }, async (_foto, salida) => {
      await writeFile(salida, PNG);
      return { ancho: 1, alto: 1, cubre: 0.4 };
    });
    expect(await leerMedio(r.medios[0]!)).toMatchObject({ clase: "image", tipo: "png", nombre: "perro (sin fondo)", motor: "BiRefNet", trabajo: "t9" });
    expect(await leerMedio(original.token)).toMatchObject({ nombre: "perro.jpg" });
    await expect(quitarFondoParaArtcraft(ctx, "t10", { fondo: { imagen: original.token } }, async (_f, salida) => (await writeFile(salida, PNG), { ancho: 1, alto: 1, cubre: 0 }))).rejects.toThrow(/nada delante/);
    await expect(quitarFondoParaArtcraft(ctx, "t11", { fondo: { imagen: "m_" + "0".repeat(32) } })).rejects.toThrow(/Ya no está/);
  });
});
