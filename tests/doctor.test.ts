import { beforeEach, expect, it, vi } from "vitest";
import { diagnosticar } from "@/servicios/doctor";

// Aislar incluso los sondeos de solo lectura (procesos, modelos, credenciales y VPN).
const { plataforma, correr, apiViva, trabajo } = vi.hoisted(() => ({
  plataforma: { ESCRITORIO: false, SISTEMA: "linux", PYTHON_SISTEMA: "python" },
  correr: vi.fn(async (_cmd: string) => ({ codigo: 1, stdout: "", stderr: "no disponible" })),
  apiViva: vi.fn(async () => false),
  trabajo: vi.fn(async (): Promise<null | { tipo: string }> => null),
}));
vi.mock("@/lib/obscura", () => ({ OBSCURA_VERSION: "0.3.0", versionObscura: async () => "obscura 0.3.0" }));
vi.mock("@/lib/plataforma", () => plataforma);
vi.mock("@/servicios/skills-al-dia", () => ({ chequearSkills: () => null }));
vi.mock("@/lib/proceso", () => ({ correr }));
vi.mock("@/lib/mpt", () => ({ apiViva }));
vi.mock("@/lib/db", () => ({ db: { trabajo: { findFirst: trabajo }, cuenta: { count: async () => 0 } } }));
vi.mock("node:fs/promises", () => ({ default: { readFile: async () => "", access: async () => {}, constants: { W_OK: 2 } } }));
vi.mock("node:fs", () => ({ existsSync: () => false }));
vi.mock("@/lib/rutas", () => ({
  CACHE_HF: "cache", FFMPEG: "ffmpeg", GPU_LOCK_BIN: "bin", GPU_LOCK_FILE: "lock", HYPERFRAMES_VERSION: "1",
  MPT_API: "local", PHOTOCRAFT_CLI: "pc", PHOTOCRAFT_VERSION: "2", PYTHON_VOZ: "voz", RAIZ_REPO: "repo",
  ESTUDIO: "estudio", VECTORCRAFT_CLI: "vc", VECTORCRAFT_VERSION: "3", dirDatos: () => "datos",
}));
vi.mock("@/lib/archivos", () => ({ existe: async () => false }));
vi.mock("@/lib/espacio", () => ({ espacioLibre: async () => null }));
vi.mock("@/lib/espacio-texto", () => ({}));
vi.mock("@/lib/hyperframes", () => ({ correrHf: async () => ({ codigo: 0, stdout: "1" }) }));
vi.mock("@/lib/photocraft", () => ({ versionPhotocraft: async () => "2" }));
vi.mock("@/lib/vectorcraft", () => ({ versionVectorcraft: async () => null }));
vi.mock("@/lib/blender", () => ({ versionBlender: async () => null, BLENDER_VERSION: "4", binBlender: () => "blender" }));
vi.mock("@/lib/wan2gp", () => ({ instalacionWan2gp: () => ({}), faltaEnInstalacion: () => "falta" }));
vi.mock("@/lib/instalar-wan2gp", () => ({}));
vi.mock("@/servicios/llama-local", () => ({ llamaDisponible: () => false, LLAMA_SERVER: "llama" }));
const propio = vi.hoisted(() => ({ hay: false, listo: false }));
vi.mock("@/servicios/generador-propio", () => ({ hayGeneradorPropio: () => propio.hay, generadorPropioListo: () => propio.listo }));
vi.mock("@/lib/voz", () => ({ MODELO_WHISPER: "medium" }));
vi.mock("@/lib/whisper", () => ({ rutaVad: () => "vad" }));
vi.mock("@/lib/fuentes", () => ({ PYTHON_CLIPS: "clips" }));
vi.mock("@/lib/caras", () => ({ PYTHON_CARAS: "caras" }));
vi.mock("@/servicios/redes/cifrado", () => ({ existeClave: () => false, rutaClave: () => "clave" }));
vi.mock("@/servicios/redes/archivo-privado", () => ({}));
vi.mock("@/servicios/redes/config", () => ({ rutaRedes: () => "redes", leerConfig: () => ({}) }));
vi.mock("@/servicios/redes/privados", () => ({ revisarPrivados: () => [] }));
vi.mock("@/servicios/redes/puente", () => ({ cargarAppsPuente: async () => ({}) }));
vi.mock("@/servicios/redes/index", () => ({}));
vi.mock("@/servicios/redes/tipos", () => ({ REDES_IDS: [] }));
vi.mock("@/servicios/redes/salida", () => ({ leerAjustes: async () => ({}), verificarSalida: async () => ({ estado: "activo", detalle: "ok" }) }));

beforeEach(() => {
  vi.resetAllMocks();
  plataforma.ESCRITORIO = false;
  plataforma.SISTEMA = "linux";
});

it("mantiene el orden y solo ofrece las reparaciones disponibles en el estudio", async () => {
  trabajo.mockResolvedValueOnce({ tipo: "render" });
  const controles = await diagnosticar();
  expect(controles.map(c => c.nombre)).toEqual([
    "Docker", "API de MPT (local)", "Hyperframes 1", "Obscura 0.3.0 (leer páginas web)", "PhotoCraft 2 (portadas)", "VectorCraft 3 (logos vectoriales)",
    "Blender 4 (escenas 3D, opcional)", "Wan2GP (animar escenas, opcional)", "Texto local con llama.cpp (opcional)",
    "whisper medium (Hyperframes)", "Filtro de voz para subtítulos (VAD Silero)", "Clips: OpenCV, yt-dlp y YuNet",
    "ffmpeg (ffmpeg)", "venv del estudio (Kokoro para regenerar voz)", "OpenCV para el reencuadre por cara",
    "GPU", "gpu-lock", "Carpeta de datos", "Alineación de subtítulos", "Clave de cifrado de tokens", "VPN (salida a las redes)",
  ]);
  expect(controles.map(c => c.reparo).filter(Boolean)).toEqual(["docker", "api-mpt", "vectorcraft"]);
  expect(correr.mock.calls.map(([cmd]) => cmd)).not.toContain("nvidia-smi");
});

it("en Mac sin Docker omite la API y agrupa las reparaciones de Preparar", async () => {
  plataforma.ESCRITORIO = true;
  plataforma.SISTEMA = "mac";
  const controles = await diagnosticar();
  expect(controles[0]).toMatchObject({ nombre: "Docker (opcional)", aviso: true, ok: false });
  expect(apiViva).not.toHaveBeenCalled();
  expect(trabajo).not.toHaveBeenCalled();
  expect(controles.filter(c => c.reparo === "estudio").map(c => c.nombre)).toEqual([
    "whisper medium (Hyperframes)", "Filtro de voz para subtítulos (VAD Silero)", "Clips: OpenCV, yt-dlp y YuNet",
    "Python de la voz (Kokoro)", "OpenCV para el reencuadre por cara", "Alineación de subtítulos",
  ]);
  expect(controles).toContainEqual({ nombre: "Candado de GPU", ok: true, detalle: "el propio de Geeper" });
});

it("donde los videos los hace Geeper no pide Docker", async () => {
  propio.hay = true;
  try {
    expect((await diagnosticar())[0]).toEqual({ nombre: "Crear videos", ok: true, detalle: "se hacen en esta computadora (la primera vez baja 6,7 GB)" });
    propio.listo = true;
    expect((await diagnosticar())[0]!.detalle).toBe("se hacen en esta computadora");
  } finally {
    Object.assign(propio, { hay: false, listo: false });
  }
});

it("distingue contenedores activos y ausentes, y avisa si queda poca memoria", async () => {
  correr.mockResolvedValueOnce({ codigo: 0, stdout: "mpt-ollama\trunning\tUp\nsupabase_db\trunning\tUp", stderr: "" });
  correr.mockImplementation(async cmd => cmd === "nvidia-smi"
    ? { codigo: 0, stdout: "Tarjeta, 3000, 8000, 60", stderr: "" }
    : { codigo: 1, stdout: "", stderr: "" });
  const controles = await diagnosticar();
  expect(controles.find(c => c.nombre === "Contenedor mpt-ollama")).toMatchObject({ ok: true, detalle: "running (Up)" });
  expect(controles.filter(c => c.reparo === "contenedores-mpt")).toHaveLength(4);
  expect(controles.find(c => c.nombre === "Contenedores de Farol")?.detalle).toMatch(/^1 corriendo/);
  expect(controles.find(c => c.nombre === "GPU")).toMatchObject({ ok: true, aviso: true, detalle: "Tarjeta: 5000 MiB libres de 8000 (60 °C)" });
});

it("un motor bajo demanda detenido no pide reparación, pero una caída se distingue", async () => {
  correr.mockResolvedValueOnce({ codigo: 0, stdout: "mpt-ollama\texited\tExited (0)\nmpt-image-server\texited\tExited (1)\nsupabase_db\texited\tExited (0)", stderr: "" });
  const controles = await diagnosticar();
  expect(correr.mock.calls[0]).toEqual(expect.arrayContaining(["docker", expect.arrayContaining(["ps", "-a"])]));
  expect(controles.find((c) => c.nombre === "Contenedor mpt-ollama")).toMatchObject({ ok: true, aviso: true, reparo: undefined });
  expect(controles.find((c) => c.nombre === "Contenedor mpt-image-server")).toMatchObject({ ok: false, reparo: "contenedores-mpt" });
  // Parados no hay nada que avisar: la fila sólo sale en la PC que los tiene corriendo.
  expect(controles.find((c) => c.nombre === "Contenedores de Farol")).toBeUndefined();
});
