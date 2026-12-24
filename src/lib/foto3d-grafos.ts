/**
 * Los pedidos de «De foto a 3D» a ComfyUI, en el formato de su API (funciones puras). Salen de las plantillas
 * oficiales de la versión fijada (`3d_pixal3d_trellis2_image_to_model`, `3d_hunyuan3d-v2.1`,
 * `3d_moge_perspective_to_mesh` y `3d_moge_panorama_to_mesh`), sin las vistas previas ni la rama de TRELLIS.2
 * que no se usa: así no hay que bajar ese modelo (5 GB) ni abrir el editor para convertirlas.
 */
import type { ModeloWorkflow } from "./comfyui";
import type { DetalleFoto3d, ModoFoto3d } from "./foto3d-catalogo";

export type GrafoApi = Record<string, { class_type: string; inputs: Record<string, unknown> }>;
export interface ModeloFoto3d extends ModeloWorkflow {
  bytes: number;
}

const hf = (repo: string, revision: string, carpeta: string, nombre: string, bytes: number, enRaiz = false): ModeloFoto3d => ({
  nombre, carpeta, bytes, url: `https://huggingface.co/${repo}/resolve/${revision}/${enRaiz ? "" : `${carpeta}/`}${nombre}`,
});
const PIXAL3D = ["Comfy-Org/Pixal3D", "18e1dedea2294d98e81a74897e6e760fb268ac07"] as const;
const MOGE = hf("Comfy-Org/MoGe", "1484985258ba7ef45c314144fcf0e90924ffbf44", "geometry_estimation", "moge_2_vitl_normal_fp16.safetensors", 661_859_924);

export const MODELOS_FOTO3D: Record<ModoFoto3d, ModeloFoto3d[]> = {
  objeto: [
    hf(...PIXAL3D, "diffusion_models", "pixal3d_int8_convrot.safetensors", 5_584_555_824),
    hf(...PIXAL3D, "clip_vision", "dino_v3_L_naf_fp32.safetensors", 1_215_214_176),
    hf(...PIXAL3D, "vae", "trellis_2_shape_vae_bf16.safetensors", 1_095_844_024),
    hf(...PIXAL3D, "vae", "trellis_2_texture_vae_bf16.safetensors", 948_461_364),
    MOGE,
    hf("Comfy-Org/BiRefNet", "884af709e9b795d89dafbf97f29c8d6a2386f5c6", "background_removal", "birefnet.safetensors", 444_473_596),
  ],
  forma: [hf("Comfy-Org/hunyuan3D_2.1_repackaged", "main", "checkpoints", "hunyuan_3d_v2.1.safetensors", 7_365_943_290, true)],
  lugar: [MOGE],
  lugar360: [MOGE],
};

export const MOTOR_FOTO3D: Record<ModoFoto3d, string> = { objeto: "Pixal3D", forma: "Hunyuan3D 2.1", lugar: "MoGe 2", lugar360: "MoGe 2 360°" };

const muestreo = (semilla: number, pasos: number, cfg: number, planificador: string, model: string, cond: [string, string], latente: [string, number], ranuras: [number, number] = [0, 1]) => ({
  class_type: "KSampler",
  inputs: {
    seed: semilla, steps: pasos, cfg, sampler_name: "euler", scheduler: planificador, denoise: 1,
    model: [model, 0], positive: [cond[0], ranuras[0]], negative: [cond[1], ranuras[1]], latent_image: latente,
  },
});

/** Hasta dónde llega el detalle: la malla fina, las caras que quedan y el tamaño de las texturas. */
const DETALLE: Record<DetalleFoto3d, { malla: number; caras: number; textura: number }> = {
  normal: { malla: 1024, caras: 200_000, textura: 2048 },
  alto: { malla: 1536, caras: 500_000, textura: 4096 },
};

function objeto(imagen: string, semilla: number, prefijo: string, detalle: DetalleFoto3d): GrafoApi {
  const d = DETALLE[detalle];
  return {
    foto: { class_type: "LoadImage", inputs: { image: imagen } },
    // La foto recortada a la cosa, sin su fondo.
    quita: { class_type: "LoadBackgroundRemovalModel", inputs: { bg_removal_name: "birefnet.safetensors" } },
    mascara: { class_type: "RemoveBackground", inputs: { bg_removal_model: ["quita", 0], image: ["foto", 0] } },
    recorte: { class_type: "ImageCropToMask", inputs: { width: 1024, height: 1024, pad_factor: 1.1, grow_mask: 0, background: "#000000", images: ["foto", 0], masks: ["mascara", 0] } },
    // Con qué lente parece tomada, para que las proporciones salgan bien.
    moge: { class_type: "LoadMoGeModel", inputs: { model_name: MOGE.nombre } },
    geometria: { class_type: "MoGeInference", inputs: { resolution_level: 9, fov_x_degrees: 0, batch_size: 4, force_projection: true, apply_mask: true, refine_steps: 3, moge_model: ["moge", 0], image: ["recorte", 0] } },
    lente: { class_type: "MoGeGeometryToFOV", inputs: { axis: "horizontal", unit: "degrees", moge_geometry: ["geometria", 0] } },
    dino: { class_type: "CLIPVisionLoader", inputs: { clip_name: "dino_v3_L_naf_fp32.safetensors" } },
    cond: { class_type: "Pixal3DConditioning", inputs: { camera_angle_x: ["lente", 0], clip_vision_model: ["dino", 0], image: ["recorte", 0] } },
    modelo: { class_type: "UNETLoader", inputs: { unet_name: "pixal3d_int8_convrot.safetensors", weight_dtype: "default" } },
    vaeForma: { class_type: "VAELoader", inputs: { vae_name: "trellis_2_shape_vae_bf16.safetensors" } },
    vaeTextura: { class_type: "VAELoader", inputs: { vae_name: "trellis_2_texture_vae_bf16.safetensors" } },
    // 1. El bulto general.
    cfgBulto: { class_type: "CFGOverride", inputs: { cfg: 1, start_percent: 0.667, end_percent: 1, model: ["modelo", 0] } },
    reescalaBulto: { class_type: "RescaleCFG", inputs: { multiplier: 0.7, model: ["cfgBulto", 0] } },
    modeloBulto: { class_type: "ModelSamplingSD3", inputs: { shift: 5, model: ["reescalaBulto", 0] } },
    vacio: { class_type: "EmptyTrellis2LatentStructure", inputs: { batch_size: 1 } },
    bulto: muestreo(semilla, 12, 7.5, "normal", "modeloBulto", ["cond", "cond"], ["vacio", 0]),
    voxeles: { class_type: "VaeDecodeStructureTrellis2", inputs: { resolution: "32", samples: ["bulto", 0], vae: ["vaeForma", 0] } },
    // 2. La forma, y otra pasada más fina.
    cfgForma: { class_type: "CFGOverride", inputs: { cfg: 1, start_percent: 0.769, end_percent: 1, model: ["modelo", 0] } },
    modeloForma: { class_type: "RescaleCFG", inputs: { multiplier: 0.5, model: ["cfgForma", 0] } },
    etapaForma: { class_type: "Trellis2ShapeStage", inputs: { positive: ["cond", 0], negative: ["cond", 1], voxel: ["voxeles", 0] } },
    forma: muestreo(semilla, 20, 7.5, "normal", "modeloForma", ["etapaForma", "etapaForma"], ["etapaForma", 2]),
    etapaFina: { class_type: "Trellis2UpsampleStage", inputs: { target_resolution: d.malla, positive: ["etapaForma", 0], negative: ["etapaForma", 1], shape_latent: ["forma", 0], vae: ["vaeForma", 0] } },
    fina: muestreo(semilla, 12, 7.5, "simple", "modeloForma", ["etapaFina", "etapaFina"], ["etapaFina", 2]),
    malla: { class_type: "VaeDecodeShapeTrellis", inputs: { samples: ["fina", 0], vae: ["vaeForma", 0] } },
    // 3. Los colores.
    etapaTextura: { class_type: "Trellis2TextureStage", inputs: { positive: ["etapaFina", 0], negative: ["etapaFina", 1], shape_latent: ["fina", 0] } },
    textura: muestreo(semilla, 12, 1, "normal", "modelo", ["etapaTextura", "etapaTextura"], ["etapaTextura", 2]),
    colores: { class_type: "VaeDecodeTextureTrellis", inputs: { samples: ["textura", 0], vae: ["vaeTextura", 0], shape_subdivides: ["malla", 1] } },
    // 4. Una malla cerrada y liviana, con los colores y el relieve pasados a imágenes.
    cerrada: { class_type: "RemeshMesh", inputs: { resolution: 768, sign_mode: "solid", "sign_mode.fill": 20, "sign_mode.qef": false, band: 1, project_back: 0, fix_poles: false, smooth_iters: 20, drop_small_components: 0.01, precluster_max_verts: 20_000_000, mesh: ["malla", 0] } },
    liviana: { class_type: "DecimateMesh", inputs: { target_face_count: d.caras, placement_mode: "midpoint", mesh: ["cerrada", 0] } },
    suave: { class_type: "MeshSmoothNormals", inputs: { crease_angle: 180, mesh: ["liviana", 0] } },
    desplegada: { class_type: "UnwrapMesh", inputs: { segmenter: "pec", resolution: d.textura, padding: 1, weld_distance: 0.0002, mesh: ["suave", 0] } },
    pintura: { class_type: "BakeTextureFromVoxel", inputs: { texture_size: d.textura, mesh: ["desplegada", 0], voxel_colors: ["colores", 0], reference_mesh: ["malla", 0] } },
    relieve: { class_type: "BakeNormalMapFromMesh", inputs: { resolution: 2048, cage_distance: 0.05, ignore_backfaces: true, low_poly: ["desplegada", 0], high_poly: ["cerrada", 0] } },
    sombras: { class_type: "BakeAmbientOcclusion", inputs: { resolution: 1024, samples: 64, max_distance: 0.71, strength: 1, bias: 0.01, low_poly: ["desplegada", 0], high_poly: ["cerrada", 0] } },
    pintada: { class_type: "ApplyTextureToMesh", inputs: { mesh: ["desplegada", 0], base_color: ["pintura", 0], metallic: ["pintura", 1], roughness: ["pintura", 2], occlusion: ["sombras", 0], normal_map: ["relieve", 0] } },
    lista: { class_type: "MeshSmoothNormals", inputs: { crease_angle: 180, mesh: ["pintada", 0] } },
    guardar: { class_type: "SaveGLB", inputs: { filename_prefix: prefijo, mesh: ["lista", 0] } },
  };
}

const forma = (imagen: string, semilla: number, prefijo: string): GrafoApi => ({
  foto: { class_type: "LoadImage", inputs: { image: imagen } },
  modelo: { class_type: "ImageOnlyCheckpointLoader", inputs: { ckpt_name: "hunyuan_3d_v2.1.safetensors" } },
  modeloFlujo: { class_type: "ModelSamplingAuraFlow", inputs: { shift: 1, sampling: "flow", model: ["modelo", 0] } },
  vista: { class_type: "CLIPVisionEncode", inputs: { crop: "center", clip_vision: ["modelo", 1], image: ["foto", 0] } },
  cond: { class_type: "Hunyuan3Dv2Conditioning", inputs: { clip_vision_output: ["vista", 0] } },
  vacio: { class_type: "EmptyLatentHunyuan3Dv2", inputs: { resolution: 4096, batch_size: 1 } },
  muestra: muestreo(semilla, 30, 5, "normal", "modeloFlujo", ["cond", "cond"], ["vacio", 0]),
  voxeles: { class_type: "VAEDecodeHunyuan3D", inputs: { num_chunks: 8000, octree_resolution: 256, samples: ["muestra", 0], vae: ["modelo", 2] } },
  malla: { class_type: "VoxelToMesh", inputs: { algorithm: "surface net", threshold: 0.6, voxel: ["voxeles", 0] } },
  guardar: { class_type: "SaveGLB", inputs: { filename_prefix: prefijo, mesh: ["malla", 0] } },
});

/** `decimation: 3`: uno de cada tres puntos; sin eso una foto de 2048 px deja millones de caras. */
const lugar = (imagen: string, prefijo: string, panorama: boolean): GrafoApi => ({
  foto: { class_type: "LoadImage", inputs: { image: imagen } },
  moge: { class_type: "LoadMoGeModel", inputs: { model_name: MOGE.nombre } },
  geometria: panorama
    ? { class_type: "MoGePanoramaInference", inputs: { resolution_level: 5, split_resolution: 512, merge_resolution: 1024, batch_size: 4, refine_steps: 3, moge_model: ["moge", 0], image: ["foto", 0] } }
    : { class_type: "MoGeInference", inputs: { resolution_level: 9, fov_x_degrees: 0, batch_size: 4, force_projection: true, apply_mask: true, refine_steps: 3, moge_model: ["moge", 0], image: ["foto", 0] } },
  malla: { class_type: "MoGePointMapToMesh", inputs: { batch_index: 0, decimation: panorama ? 1 : 3, discontinuity_threshold: 0.04, texture: true, moge_geometry: ["geometria", 0] } },
  guardar: { class_type: "SaveGLB", inputs: { filename_prefix: prefijo, mesh: ["malla", 0] } },
});

/** El pedido para ComfyUI. `imagen` es el nombre del archivo en su carpeta `input/`. */
export function grafoFoto3d(modo: ModoFoto3d, op: { imagen: string; semilla: number; prefijo: string; detalle?: DetalleFoto3d }): GrafoApi {
  if (modo === "objeto") return objeto(op.imagen, op.semilla, op.prefijo, op.detalle ?? "normal");
  if (modo === "forma") return forma(op.imagen, op.semilla, op.prefijo);
  return lugar(op.imagen, op.prefijo, modo === "lugar360");
}
