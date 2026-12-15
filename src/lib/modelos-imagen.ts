/**
 * Los modelos de imagen que se pueden elegir para las escenas, además de «Automático» (el Z-Image Turbo de
 * MoneyPrinterTurbo, que no vuelve a dibujar nada). Todos corren en Wan2GP en esta PC. Geeper es para uso
 * propio: se ofrecen también los de licencia no comercial, con la licencia anotada (MODELOS.md).
 *
 * - **Qwen Image 2512** + Lightning 8 pasos: la más realista con personas y piel.
 * - **Krea 2 Turbo**: la de mejor estética según sus autores; 8 pasos.
 * - **FLUX 3 Klein**: la más nueva de Black Forest Labs; 16 pasos sin CFG.
 * - **Qwen Image 2.1 Turbo 7B**: buena con escenas complejas y más liviana que la 2512.
 * - **HiDream O1 Dev**: mucho detalle en alta resolución.
 * - **FLUX.2 Klein 9B**: rápida (4 pasos) y con más calidad que la 4B.
 * - **Z-Image Base** y **FLUX.2 Klein 4B**: variada y artística / la más rápida.
 *
 * Función pura, sin Node: la usan el formulario, el selector de modelos y los trabajos.
 */
import type { Formato } from "./esquema";
import type { AjustesWan2gp } from "./wan2gp";

export interface ModeloImagen {
  id: string;
  nombre: string;
  /** Para quien no sabe: qué gana y cuánto tarda. */
  descripcion: string;
  /** `model_type` de Wan2GP. */
  modelType: string;
  licencia: string;
  resoluciones: Record<Formato, string>;
  /** Ajustes fijos del modelo (pasos, acelerador…). */
  extra: AjustesWan2gp;
  /** Segundos por imagen en la RTX 5080 (estimados: sin medir). */
  segundos: number;
  /** Lo que baja la primera vez, en GB (aproximado). */
  gb: number;
}

const ALTA: Record<Formato, string> = { "9:16": "896x1600", "16:9": "1600x896", "1:1": "1280x1280" };

export const MODELOS_IMAGEN: readonly ModeloImagen[] = [
  {
    id: "qwen2512",
    nombre: "Qwen Image 2512",
    descripcion: "La más realista: personas, piel y detalles creíbles.",
    modelType: "qwen_image_2512_20B",
    licencia: "Apache-2.0 (Qwen/Qwen-Image-2512 + lightx2v/Qwen-Image-2512-Lightning); generado con WanGP",
    // Tamaños de entrenamiento de Qwen Image (unos 1,6 MP).
    resoluciones: { "9:16": "928x1664", "16:9": "1664x928", "1:1": "1328x1328" },
    extra: {
      activated_loras: ["https://huggingface.co/DeepBeepMeep/Qwen_image/resolve/main/loras_accelerators/Qwen-Image-2512-Lightning-8steps-V1.0-bf16.safetensors"],
      loras_multipliers: "1",
      num_inference_steps: 8,
      guidance_scale: 1,
    },
    segundos: 45,
    gb: 21,
  },
  {
    id: "krea2",
    nombre: "Krea 2 Turbo",
    descripcion: "La de mejor estética: luz y color de foto de revista.",
    modelType: "krea2_turbo",
    licencia: "uso personal: Krea 2 (krea-ai, licencia propia); generado con WanGP",
    resoluciones: ALTA,
    extra: {},
    segundos: 20,
    gb: 20,
  },
  {
    id: "flux3",
    nombre: "FLUX 3 Klein",
    descripcion: "La más nueva: limpia, precisa y fiel a lo que pides.",
    modelType: "flux3_klein",
    licencia: "uso personal: FLUX 3 Klein (black-forest-labs, flux-kommunity, no comercial); generado con WanGP",
    resoluciones: ALTA,
    extra: {},
    segundos: 25,
    gb: 12,
  },
  {
    id: "qwen21",
    nombre: "Qwen Image 2.1 Turbo",
    descripcion: "Entiende bien las escenas con muchas cosas; más liviana que la más realista.",
    modelType: "qwen_image_21_turbo_7B",
    licencia: "uso personal: Qwen Image 2.1 (qwen-research, no comercial); generado con WanGP",
    resoluciones: { "9:16": "928x1664", "16:9": "1664x928", "1:1": "1328x1328" },
    extra: {},
    segundos: 25,
    gb: 16,
  },
  {
    id: "hidream",
    nombre: "HiDream O1 Dev",
    descripcion: "Mucho detalle, en alta resolución.",
    modelType: "hidream_o1_dev",
    licencia: "MIT (HiDream-ai/HiDream-O1-Image-Dev); generado con WanGP",
    resoluciones: { "9:16": "1088x1920", "16:9": "1920x1088", "1:1": "1440x1440" },
    extra: {},
    segundos: 60,
    gb: 11,
  },
  {
    id: "klein9b",
    nombre: "FLUX.2 Klein 9B",
    descripcion: "Rápida y con más calidad que la Klein chica.",
    modelType: "flux2_klein_9b",
    licencia: "uso personal: FLUX.2 Klein 9B (black-forest-labs, no comercial); generado con WanGP",
    resoluciones: { "9:16": "768x1344", "16:9": "1344x768", "1:1": "1024x1024" },
    extra: {},
    segundos: 12,
    gb: 18,
  },
  {
    id: "zbase",
    nombre: "Z-Image Base",
    descripcion: "Más variada y artística que la de siempre; algo más lenta.",
    modelType: "z_image_base",
    licencia: "Apache-2.0 (Tongyi-MAI/Z-Image); generado con WanGP",
    resoluciones: ALTA,
    extra: {},
    segundos: 30,
    gb: 7,
  },
  {
    id: "klein4b",
    nombre: "FLUX.2 Klein 4B",
    descripcion: "Rápida y limpia.",
    modelType: "flux2_klein_4b",
    licencia: "Apache-2.0 (black-forest-labs/FLUX.2-klein-4B); generado con WanGP",
    resoluciones: { "9:16": "768x1344", "16:9": "1344x768", "1:1": "1024x1024" },
    extra: {},
    segundos: 8,
    gb: 8,
  },
];

export const esModeloImagen = (id: string) => MODELOS_IMAGEN.some((m) => m.id === id);

export function modeloImagen(id: string): ModeloImagen {
  const m = MODELOS_IMAGEN.find((x) => x.id === id);
  if (!m) throw new Error(`Modelo de imagen desconocido: ${id}`);
  return m;
}

/** Lo que se suma siempre: que se vea como una toma de video, sin letras (los textos los pone Geeper). */
export const ACABADO_IMAGEN = "cinematic photograph, high quality, sharp focus, natural light, clean composition, no text, no letters, no watermark";

/** Los ajustes de Wan2GP para dibujar `prompt` con el modelo `id` (función pura). */
export function ajustesImagen(id: string, prompt: string, formato: Formato, semilla: number): AjustesWan2gp {
  const m = modeloImagen(id);
  const base = prompt.trim().replace(/[.\s]+$/, "");
  return {
    model_type: m.modelType,
    image_mode: 1,
    prompt: base ? `${base}. ${ACABADO_IMAGEN}` : ACABADO_IMAGEN,
    resolution: m.resoluciones[formato],
    batch_size: 1,
    seed: semilla,
    ...m.extra,
  };
}

/** «Qwen Image 2512 · la más realista: … · ~45 s por imagen» (para el selector). */
export const nombreOpcionImagen = (m: ModeloImagen, listo: boolean) =>
  `${m.nombre} · ${m.descripcion.replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase())} · ~${m.segundos} s por imagen${listo ? "" : ` (baja ~${m.gb} GB la primera vez)`}`;
