import { describe, expect, it } from "vitest";
import { ruedaSageGp } from "@/lib/atencion";
import { modelosParaBajar } from "@/servicios/bajar-modelos";
import { archivosCambiados } from "@/lib/instalar-wan2gp";
import { agruparTexto, GRUPOS_TEXTO } from "@/servicios/modelos-ia";
import { CATEGORIAS_IMAGEN, MODELOS_IMAGEN } from "@/lib/modelos-imagen";
import { ajustesHablar, CALIDADES_ORDENADAS, cuadrosVidu, MODELO_HABLAR_VIDU, planearPresentador } from "@/lib/presentador";
import { ajustesRehacer, FPS_EDITAR, LICENCIA_EDITAR, leerIngles, MAX_EDITAR, MODELO_EDITAR, PedidoRehacer, pedidoIngles, planearRehacer } from "@/servicios/rehacer";
import { CATEGORIAS_VOZ, CLONADORES } from "@/lib/voces-estudio";
import { cabeEnRam, MODELOS_PLANO, modeloPlano } from "@/lib/wan2gp";
import { gruposDe } from "@/components/selector-modelo";
import { pista, validarProyecto } from "@/lib/esquema";
import { proyectoDePrueba } from "./fixtures";

/** Cada categoría en un solo bloque y en el orden en que se declaró. */
function bloquesEnOrden<T>(lista: readonly T[], cat: (x: T) => string, orden: readonly string[]) {
  const vistas = lista.map(cat).filter((c, i, a) => c !== a[i - 1]);
  expect(new Set(vistas).size).toBe(vistas.length);
  expect(vistas).toEqual(orden.filter((c) => vistas.includes(c)));
}

describe("las listas de modelos: por para qué sirven y del más eficiente al menos", () => {
  it("imágenes: por categoría y, dentro, de la más rápida a la más lenta", () => {
    bloquesEnOrden(MODELOS_IMAGEN, (m) => m.categoria, Object.keys(CATEGORIAS_IMAGEN));
    for (const c of Object.keys(CATEGORIAS_IMAGEN)) {
      const s = MODELOS_IMAGEN.filter((m) => m.categoria === c).map((m) => m.segundos);
      expect(s).toEqual([...s].sort((a, b) => a - b));
    }
    expect(MODELOS_IMAGEN.map((m) => m.id)).toEqual(expect.arrayContaining(["nitro", "ideogram", "qwen21"]));
  });

  it("video: por categoría y, dentro, del más rápido al más lento; Magi 2 sólo si cabe en la memoria", () => {
    const cats = MODELOS_PLANO.map((m) => m.categoria).filter((c, i, a) => c !== a[i - 1]);
    expect(new Set(cats).size).toBe(cats.length);
    for (const c of cats) {
      const s = MODELOS_PLANO.filter((m) => m.categoria === c).map((m) => m.minutos);
      expect(s).toEqual([...s].sort((a, b) => a - b));
    }
    const magi = modeloPlano("magi2");
    expect(cabeEnRam(magi, 39)).toBe(false);
    expect(cabeEnRam(magi, 128)).toBe(true);
    expect(cabeEnRam(modeloPlano("i2v"), 8)).toBe(true);
  });

  it("presentador: por categoría y del más rápido al más lento dentro de cada una", () => {
    const cats = CALIDADES_ORDENADAS.map((c) => c.categoria).filter((c, i, a) => c !== a[i - 1]);
    expect(new Set(cats).size).toBe(cats.length);
    for (const c of cats) {
      const s = CALIDADES_ORDENADAS.filter((x) => x.categoria === c).map((x) => x.minutos);
      expect(s).toEqual([...s].sort((a, b) => a - b));
    }
  });

  it("voces: por categoría, cada una en un solo bloque", () => {
    bloquesEnOrden(CLONADORES, (c) => c.categoria, Object.keys(CATEGORIAS_VOZ));
  });

  it("texto: «Automático» arriba, luego rápidos, capaces y sin censura, del más eficiente al menos", () => {
    const ids = ["claude:opus", "lms:huihui-qwen3.8-27b-abliterated", "nube:pensar", "auto", "gguf:Qwen3.8-27B-UD-IQ3_S.gguf", "claude:haiku", "basalt:qwen4", "nube:rapido", "ollama:gemma4:12b", "lms:qwen4-35b-a3b-abliterated"];
    const r = agruparTexto(ids.map((id) => ({ id, nombre: id })));
    expect(r.map((o) => o.id)).toEqual([
      "auto",
      "nube:rapido", "claude:haiku", "gguf:Qwen3.8-27B-UD-IQ3_S.gguf", "ollama:gemma4:12b",
      "basalt:qwen4", "nube:pensar", "claude:opus",
      "lms:qwen4-35b-a3b-abliterated", "lms:huihui-qwen3.8-27b-abliterated",
    ]);
    expect(r[0]!.grupo).toBeUndefined();
    expect(r[1]!.grupo).toBe(GRUPOS_TEXTO.rapidos);
    expect(r.at(-1)!.grupo).toBe(GRUPOS_TEXTO.libres);
  });

  it("el selector arma un bloque por grupo, en el orden en que llegan", () => {
    const g = gruposDe([{ id: "auto", nombre: "a" }, { id: "x", nombre: "x", grupo: "A" }, { id: "y", nombre: "y", grupo: "A" }, { id: "z", nombre: "z", grupo: "B" }]);
    expect(g.map(([k, o]) => [k, o.length])).toEqual([["", 1], ["A", 2], ["B", 1]]);
  });
});

describe("Vidu S3", () => {
  it("avatar: 13 cuadros y luego bloques de 12 que cubren todo el audio", () => {
    expect(cuadrosVidu(0)).toBe(13);
    for (const s of [0.5, 1, 3.3, 10]) {
      const n = cuadrosVidu(s);
      expect((n - 13) % 12).toBe(0);
      expect(n / 24).toBeGreaterThanOrEqual(s - 1e-9);
    }
    const plan = planearPresentador(proyectoDePrueba(), { avatar: "a", modo: "pantalla", escenas: ["e01"] });
    const a = ajustesHablar(plan, "/r.png", "/v.wav", "vidu", 3);
    expect(a).toMatchObject({ model_type: MODELO_HABLAR_VIDU, image_prompt_type: "S", image_start: "/r.png", audio_guide: "/v.wav", audio_prompt_type: "A", num_inference_steps: 3, guidance_scale: 1, seed: 3 });
  });

  it("cambiar con palabras: 24 fps, cuadros justos, sirve en escenas que siguen a su voz", () => {
    const editar = PedidoRehacer.parse({ tipo: "editar", instruccion: "que llueva" });
    const plan = planearRehacer(proyectoDePrueba(), "e02", editar);
    expect(plan).toMatchObject({ fps: FPS_EDITAR, cuadros: Math.ceil(plan.tramo.largo * FPS_EDITAR), velocidadFinal: null });
    const p = proyectoDePrueba();
    p.assets.vod = { id: "vod", tipo: "video", ruta: "assets/vod.mp4", hash: "c".repeat(64), source: "archivo", licencia: "propia", duracion: 60, ancho: 1920, alto: 1080, regenerar: {} };
    const c = pista(p, "visual").clips[1]!;
    Object.assign(c, { asset: "vod", rango: { inicio: 20, duracion: 3 }, sincro: "voz" });
    const sincro = planearRehacer(validarProyecto(p), "e02", editar);
    expect(sincro.tramo.sincro).toBe(true);
    expect(sincro.notas.join(" ")).toMatch(/boca sigue coincidiendo/);
    const a = ajustesRehacer(plan, "9:16", "/t.mp4", null, "Make it rain, keep everything else unchanged.");
    expect(a).toMatchObject({ model_type: MODELO_EDITAR, video_prompt_type: "UV", video_guide: "/t.mp4", video_length: plan.cuadros, num_inference_steps: 2, guidance_scale: 1, resolution: "1088x1920" });
    expect(LICENCIA_EDITAR).toMatch(/^uso personal/);
    expect(MAX_EDITAR).toBe(10);
    expect(() => PedidoRehacer.parse({ tipo: "editar", instruccion: " " })).toThrow();
  });

  it("la instrucción pasa al inglés sin inventar cambios; si la IA no sirve, queda null", () => {
    expect(pedidoIngles("que llueva")).toMatch(/"que llueva"/);
    expect(leerIngles({ en: " Make it rain. " })).toBe("Make it rain.");
    for (const x of [null, "texto", {}, { en: "" }, { en: 3 }]) expect(leerIngles(x)).toBeNull();
  });
});

describe("instalar y bajar", () => {
  it("SageGP sólo con torch 2.10 o más nuevo y CUDA 13", () => {
    expect(ruedaSageGp("linux_x86_64", "2.10.0+cu130")).toMatch(/sagegp-1\.0\.6.*linux_x86_64\.whl$/);
    expect(ruedaSageGp("win_amd64", "2.11.1+cu130")).toMatch(/win_amd64\.whl$/);
    for (const t of ["2.9.1+cu130", "2.10.0+cu128", "2.10.0", "x"]) expect(ruedaSageGp("linux_x86_64", t)).toBeNull();
    expect(ruedaSageGp("macosx_arm64", "2.10.0+cu130")).toBeNull();
  });

  it("los archivos que git ve cambiados", () => {
    expect(archivosCambiados(" M models/wan/multitalk/multitalk.py\nM  wgp.py\n\n")).toEqual(["models/wan/multitalk/multitalk.py", "wgp.py"]);
  });

  it("«Modelos de IA» baja Vidu y lo nuevo, y no lo que no cabe en la memoria", () => {
    const tipos = modelosParaBajar().map((m) => m.modelType);
    expect(tipos).toEqual(expect.arrayContaining([MODELO_EDITAR, MODELO_HABLAR_VIDU, "ideogram4_6", "z_image_nitrofusion2"]));
    expect(tipos.includes("magi2")).toBe(cabeEnRam(modeloPlano("magi2")));
  });
});
