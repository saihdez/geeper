import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { faltaDecodificador } from "@/lib/artcraft";
import { crearApi, type Dependencias, estadoParaArtcraft, type Pedido, type TrabajoMotor } from "@/lib/artcraft-motor/api";
import { type Disponibles, ID_VIDEO, instruccionDeAngulo, listaImagen, listaVideo, PedidoInvalido, type Plan, planDeImagen, planDeVideo, tamanoParecido } from "@/lib/artcraft-motor/catalogo";
import { generarParaArtcraft } from "@/lib/artcraft-motor/generar";
import { guardarMedio, leerMedio, listarMedios, type Medio, quitarMedio, renombrarMedio, tipoDeBytes } from "@/lib/artcraft-motor/medios";
import { apuntarAGeeper, conPermisoLocal, conSesionLocal, dejarSesion, permitirArchivosLocales, TEXTO_NUEVO, TEXTO_ORIGINAL } from "@/lib/artcraft-motor/perfil";
import { abrirPuertaArtcraft, cerrarPuertaArtcraft, decidir, tramo } from "@/lib/artcraft-motor/puerta";

const TODO: Disponibles = { imagen: true, retoque: true, planos: { rapido: true, ti2v: true, i2v: true } };
const T1 = `m_${"a".repeat(32)}`;
const sinMedidas = () => null;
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

  it("el video usa el modelo local pedido o el más rápido que haya", () => {
    expect(planDeVideo({ model: ID_VIDEO, prompt: "olas", duration_seconds: 5 }, TODO, sinMedidas)).toMatchObject({ clase: "video", plano: "rapido", formato: "16:9", segundos: 5 });
    expect(planDeVideo({ model: "wan_2p2_calidad_local", prompt: "olas", aspect_ratio: "tall_nine_by_sixteen" }, TODO, sinMedidas)).toMatchObject({ plano: "ti2v", formato: "9:16" });
    expect(planDeVideo({ model: ID_VIDEO, prompt: "", start_frame_image_media_token: T1 }, { ...TODO, planos: { i2v: true } }, () => ({ ancho: 900, alto: 1600 }))).toMatchObject({ plano: "i2v", inicio: T1, formato: "9:16" });
  });
});

function falsas() {
  const medios = new Map<string, Medio>();
  const trabajos = new Map<string, TrabajoMotor>();
  const notas: string[] = [];
  let n = 0;
  const deps: Dependencias = {
    disponibles: () => TODO,
    medios: {
      guardar: async (bytes, datos) => {
        if (!tipoDeBytes(bytes)) throw new Error("Ese archivo no es una imagen, un video ni un audio que se pueda usar aquí.");
        const m: Medio = { token: `m_${String(++n).padStart(32, "0")}`, clase: "image", tipo: "png", creado: new Date(2026, 0, n).toISOString(), interno: false, ...datos };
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
    trabajos: {
      encolar: async (plan, idem) => {
        const previo = [...trabajos.values()].find((t) => (t as TrabajoMotor & { idem?: string }).idem === idem);
        if (previo) return previo.id;
        const t = { id: `t${trabajos.size + 1}`, estado: "pendiente", etapa: "", progreso: 0, error: null, plan, medios: [], intentos: 0, creado: new Date(), iniciado: null, terminado: null, idem };
        trabajos.set(t.id, t);
        return t.id;
      },
      listar: async () => [...trabajos.values()],
      leer: async (id) => trabajos.get(id) ?? null,
      cancelar: async (id) => void trabajos.delete(id),
    },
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
    expect((await api(pedido("POST", "/v1/generate/image/remove_background", { json: {} }))).cuerpo).toMatchObject({ success: false, error_message: expect.stringContaining("fondo") });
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

  it("carpetas, etiquetas y personajes responden vacío, y avisan al querer guardar", async () => {
    const api = crearApi(falsas().deps);
    expect((await api(pedido("GET", "/v1/folders/list_all"))).cuerpo).toMatchObject({ success: true, folders: [] });
    expect((await api(pedido("GET", "/v1/tags/list"))).cuerpo).toMatchObject({ tags: [] });
    expect((await api(pedido("GET", "/v1/characters/session"))).cuerpo).toMatchObject({ characters: [] });
    expect((await api(pedido("POST", "/v1/folders/create", { json: {} }))).estado).toBe(400);
    expect((await api(pedido("POST", "/v1/analytics/active_user_v2", { json: {} }))).cuerpo).toMatchObject({ wait_for_retry_millis: expect.any(Number) });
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
    expect(decidir({ metodo: "PUT", host: "localhost:12345" }, 12345).pasa).toBe(false);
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
    expect((await listarMedios()).find((x) => x.token === m.token)?.quitado).toBeTruthy();
    expect(await leerMedio("../../etc/passwd")).toBeNull();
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
