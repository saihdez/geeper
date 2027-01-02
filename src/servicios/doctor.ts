/** Diagnóstico de solo lectura: verifica lo que Geeper necesita y dice cómo arreglar lo que falle. */
import fs from "node:fs/promises";
import path from "node:path";
import { correr } from "@/lib/proceso";
import { apiViva } from "@/lib/mpt";
import { CACHE_HF, FFMPEG, GPU_LOCK_BIN, GPU_LOCK_FILE, HYPERFRAMES_VERSION, MPT_API, PHOTOCRAFT_CLI, PHOTOCRAFT_VERSION, PYTHON_VOZ, RAIZ_REPO, ESTUDIO, VECTORCRAFT_CLI, VECTORCRAFT_VERSION, dirDatos } from "@/lib/rutas";
import { correrHf } from "@/lib/hyperframes";
import { OBSCURA_VERSION, versionObscura } from "@/lib/obscura";
import { ESCRITORIO, PYTHON_SISTEMA, SISTEMA } from "@/lib/plataforma";
import { MODELO_WHISPER } from "@/lib/voz";
import { versionPhotocraft } from "@/lib/photocraft";
import { versionVectorcraft } from "@/lib/vectorcraft";
import { existe, sha256Archivo } from "@/lib/archivos";
import { espacioLibre } from "@/lib/espacio";
import { estadoDisco } from "@/lib/espacio-texto";
import { rutaVad, VAD_SILERO } from "@/lib/whisper";
import { PYTHON_CLIPS } from "@/lib/fuentes";
import { db } from "@/lib/db";
import { existeClave, rutaClave } from "./redes/cifrado";
import { ErrorArchivoPrivado } from "./redes/archivo-privado";
import { chequearSkills } from "./skills-al-dia";
import { leerConfig, rutaRedes, type ConfigRedes } from "./redes/config";
import { revisarPrivados } from "./redes/privados";
import { cargarAppsPuente } from "./redes/puente";
import { obtenerRed } from "./redes/index";
import { juzgar, leerAjustes, salidaActual, verificarSalida } from "./redes/salida";
import { REDES_IDS } from "./redes/tipos";
import { envModelos, PYTHON_CARAS } from "@/lib/caras";
import { estadoModelos, faltaEnInstalacion, instalacionWan2gp, MODELOS_PLANO } from "@/lib/wan2gp";
import { wan2gpDesactualizado } from "@/lib/instalar-wan2gp";
import { existsSync } from "node:fs";
import { BLENDER_VERSION, binBlender, rutaHdri, versionBlender } from "@/lib/blender";
import { generadorPropioListo, hayGeneradorPropio } from "./generador-propio";
import { LLAMA_MODELO, LLAMA_SERVER, llamaDisponible, nombreMotorLlama } from "./llama-local";

export interface Chequeo {
  nombre: string;
  ok: boolean;
  /** Aviso: no impide trabajar. */
  aviso?: boolean;
  detalle: string;
  arreglo?: string;
  /** Si «Arreglar todo» (Sistema) sabe arreglarlo solo, qué hace (reparar-sistema.ts). */
  reparo?: Reparo;
}

export type Reparo = "docker" | "contenedores-mpt" | "api-mpt" | "hyperframes" | "carpeta-datos" | "photocraft" | "vectorcraft" | "estudio" | "skills";

/** En la app de escritorio casi todo se arregla con un botón (estudio.ts), no con comandos de Linux. */
const PREPARAR = "Pulsa «Preparar» en «Preparar el estudio», arriba en esta página.";

const CONTENEDORES_MPT = ["moneyprinterturbo-api", "moneyprinterturbo-webui", "mpt-ollama", "mpt-kokoro", "mpt-image-server"];

async function intento(cmd: string, args: string[], timeout = 20_000) {
  try {
    return await correr(cmd, args, { permitirFallo: true, timeout });
  } catch (e) {
    return { codigo: -1, stdout: "", stderr: e instanceof Error ? e.message : String(e) };
  }
}

export async function diagnosticar(): Promise<Chequeo[]> {
  const c: Chequeo[] = [
    ...await diagnosticarDocker(),
    await chequearHyperframes(),
    ...await diagnosticarHerramientasGraficas(),
    await chequearWan(),
    ...await diagnosticarTextoYSubtitulos(),
    await chequearClips(),
    await chequearFfmpeg(),
    ...await diagnosticarPython(),
    await chequearGpu(),
    await chequearCandado(),
    ...await diagnosticarDatos(),
    await chequearAlineacion(),
    ...await diagnosticarRedes(),
  ];
  const skills = chequearSkills();
  if (skills) c.push(skills);
  // En la app de escritorio, lo que se arregla con «Preparar el estudio» también entra en «Arreglar todo».
  for (const x of c) if (!x.reparo && x.arreglo === PREPARAR && (!x.ok || x.aviso)) x.reparo = "estudio";
  return c;
}

function chequearContenedor(n: string, f: { estado?: string; status?: string } | undefined): Chequeo {
  const activo = f?.estado === "running" && !f.status?.includes("unhealthy");
  const detenido = f?.estado === "paused" || (f?.estado === "exited" && !/Exited \([1-9]/.test(f.status ?? ""));
  const enEspera = detenido && ["mpt-ollama", "mpt-image-server"].includes(n);
  const detalle = !f ? "No instalado" : enEspera ? "Detenido. Se inicia cuando haga falta."
    : detenido ? "Detenido" : activo ? `${f.estado} (${f.status})` : `Revisar · ${f.estado} (${f.status})`;
  return {
    nombre: `Contenedor ${n}`, ok: activo || enEspera, aviso: enEspera || (ESCRITORIO && !activo), detalle,
    arreglo: activo || enEspera ? undefined : "cd ~/dev/MoneyPrinterTurbo && docker compose up -d   (nunca `down -v` ni `prune`)",
    reparo: activo || enEspera ? undefined : "contenedores-mpt",
  };
}

async function diagnosticarDocker(): Promise<Chequeo[]> {
  // En la Mac los videos los hace Geeper: Docker no hace falta.
  if (hayGeneradorPropio()) return [{ nombre: "Crear videos", ok: true, detalle: generadorPropioListo() ? "se hacen en esta computadora" : "se hacen en esta computadora (la primera vez baja 6,7 GB)" }];
  const c: Chequeo[] = [];
  const docker = await intento("docker", ["ps", "-a", "--format", "{{.Names}}\t{{.State}}\t{{.Status}}"]);
  if (docker.codigo !== 0 && ESCRITORIO) {
    // Decidido el 2026-11-20: MPT y la IA local viven en el PC del estudio; aquí es opcional.
    c.push({
      nombre: "Docker (opcional)", ok: false, aviso: true, detalle: "no hay Docker en este equipo",
      arreglo: "MoneyPrinterTurbo y la IA local (títulos, ganchos, ideas) se usan en el PC del estudio. Todo lo demás funciona aquí.",
    });
    return c;
  }
  if (docker.codigo !== 0) {
    const npipe = /dockerDesktopLinuxEngine|npipe/.test(docker.stderr);
    c.push({
      nombre: "Docker", ok: false, detalle: docker.stderr.trim().split("\n")[0] ?? "docker no responde",
      arreglo: npipe ? "Abre Docker Desktop en Windows y espera a que diga «Engine running»." : "Verifica que Docker Desktop esté instalado y con la integración WSL activa.",
      reparo: "docker",
    });
  } else {
    c.push({ nombre: "Docker", ok: true, detalle: "responde" });
    const filas = new Map(docker.stdout.trim().split("\n").filter(Boolean).map((l) => {
      const [n, estado, status] = l.split("\t");
      return [n!, { estado, status }];
    }));
    for (const n of CONTENEDORES_MPT) c.push(chequearContenedor(n, filas.get(n)));
    const farol = [...filas.keys()].filter((n) => filas.get(n)?.estado === "running" && (n.startsWith("supabase_") || n === "farol-dev-redis"));
    if (!ESCRITORIO && farol.length) c.push({ nombre: "Contenedores de Farol", ok: true, aviso: true, detalle: `${farol.length} corriendo; Geeper no los toca` });
  }

  // API de MPT.
  const api = await apiViva();
  c.push({
    nombre: `API de MPT (${MPT_API})`, ok: api, aviso: ESCRITORIO && !api, detalle: api ? "responde" : "no responde",
    arreglo: api ? undefined : "docker restart moneyprinterturbo-api   y revisa `docker logs --tail 50 moneyprinterturbo-api`",
    reparo: api ? undefined : "api-mpt",
  });
  return c;
}

async function chequearHyperframes(): Promise<Chequeo> {
  const hf = await correrHf(["--version"], { permitirFallo: true, timeout: 120_000 }).catch((e: unknown) => ({ codigo: -1, stdout: "", stderr: e instanceof Error ? e.message : String(e) }));
  const vhf = hf.stdout.trim().split("\n").pop() ?? "";
  return {
    nombre: `Hyperframes ${HYPERFRAMES_VERSION}`, ok: hf.codigo === 0 && vhf.includes(HYPERFRAMES_VERSION), detalle: vhf || hf.stderr.slice(0, 200),
    arreglo: hf.codigo === 0 ? undefined : ESCRITORIO ? "Vuelve a instalar Geeper (Hyperframes viene dentro)." : `npx --yes hyperframes@${HYPERFRAMES_VERSION} browser ensure   (necesita internet la primera vez)`,
    reparo: hf.codigo === 0 && vhf.includes(HYPERFRAMES_VERSION) || ESCRITORIO ? undefined : "hyperframes",
  };
}

async function diagnosticarHerramientasGraficas(): Promise<Chequeo[]> {
  const c: Chequeo[] = [];
  // Obscura (leer la marca de una página): opcional, se instala solo.
  const ob = await versionObscura();
  const obOk = !!ob?.includes(OBSCURA_VERSION);
  c.push({
    nombre: `Obscura ${OBSCURA_VERSION} (leer páginas web)`, ok: obOk, aviso: !obOk,
    detalle: ob ?? "todavía no está instalado",
    arreglo: obOk ? undefined : "Se instala solo la primera vez que copies la marca de una página. Mientras tanto se usa Chrome.",
  });
  // PhotoCraft (portadas): opcional, sólo avisa.
  const pc = await versionPhotocraft();
  const pcOk = !!pc?.includes(PHOTOCRAFT_VERSION);
  c.push({
    nombre: `PhotoCraft ${PHOTOCRAFT_VERSION} (portadas)`, ok: pcOk, aviso: !pcOk,
    detalle: pc ?? `no está ${PHOTOCRAFT_CLI}`,
    arreglo: pcOk ? undefined : "Botón «Instalar con un clic» aquí abajo (o a mano: docs/PHOTOCRAFT.md §3). Sin ella no hay portadas ni looks de color.",
    reparo: pcOk ? undefined : "photocraft",
  });
  // VectorCraft (logos .ai/.pdf/.eps → SVG, vectorizar): opcional, sólo avisa.
  const vc = await versionVectorcraft();
  const vcOk = !!vc?.includes(VECTORCRAFT_VERSION);
  c.push({
    nombre: `VectorCraft ${VECTORCRAFT_VERSION} (logos vectoriales)`, ok: vcOk, aviso: !vcOk,
    detalle: vc ?? `no está ${VECTORCRAFT_CLI}`,
    arreglo: vcOk ? undefined : "Botón «Instalar con un clic» aquí abajo. Sin ella, los logos se suben como SVG o PNG (no .ai, .pdf ni .eps).",
    reparo: vcOk ? undefined : "vectorcraft",
  });
  // Blender (escenas 3D, opcional): se instala con un clic (instalar-blender.ts).
  const bl = await versionBlender();
  const blOk = !!bl?.includes(BLENDER_VERSION);
  c.push({
    nombre: `Blender ${BLENDER_VERSION} (escenas 3D, opcional)`, ok: blOk, aviso: !blOk,
    detalle: bl ? `${bl}${existsSync(rutaHdri()) ? " · luz de estudio lista" : ""}` : `no está ${binBlender()}`,
    arreglo: blOk ? undefined : "Sólo si quieres escenas 3D: botón «Instalar con un clic» aquí abajo (o en la página Escenas 3D).",
  });
  return c;
}

async function chequearWan(): Promise<Chequeo> {
  // Wan2GP (planos generativos, opcional): lo instala la persona; Geeper sólo lo llama (wan2gp.ts).
  const wan = instalacionWan2gp();
  const faltaWan = faltaEnInstalacion(wan);
  const modelosWan = faltaWan ? null : estadoModelos(wan);
  const viejoWan = !faltaWan && (await wan2gpDesactualizado(wan.dir));
  return {
    nombre: "Wan2GP (animar escenas, opcional)", ok: !faltaWan && !viejoWan, aviso: true,
    detalle: faltaWan ?? (() => {
      const bajados = MODELOS_PLANO.filter((m) => modelosWan![m.id] === "listo").map((m) => m.nombre);
      return `${viejoWan ? "versión vieja · " : ""}instalado en ${wan.dir} · ${bajados.length ? `motores descargados: ${bajados.join(", ")}` : "ningún motor descargado todavía (se baja al animar la primera vez)"}`;
    })(),
    arreglo: viejoWan ? "Hay una versión nueva del motor de animación: botón «Actualizar» aquí abajo." : faltaWan ? (ESCRITORIO ? "Sólo si quieres animar escenas: botón «Instalar con un clic» aquí abajo." : "Sólo si quieres animar escenas: botón «Instalar con un clic» aquí abajo (o pnpm tsx scripts/instalar-wan2gp.ts).") : undefined,
  };
}

async function diagnosticarTextoYSubtitulos(): Promise<Chequeo[]> {
  const c: Chequeo[] = [];
  // Texto local (títulos, ganchos, traducción): llama.cpp si está; si no, el Ollama de MPT (llama-local.ts).
  if (!ESCRITORIO) {
    const llama = llamaDisponible();
    c.push({
      nombre: "Texto local con llama.cpp (opcional)", ok: llama, aviso: true,
      detalle: llama ? `${nombreMotorLlama()}; si falla, se usa Ollama`
        : process.env.GEEPER_LLM === "ollama" ? "apagado con GEEPER_LLM=ollama: se usa Ollama"
        : !existsSync(LLAMA_SERVER) ? "sin llama-server: se usa Ollama" : `falta ${LLAMA_MODELO}: se usa Ollama`,
      arreglo: llama ? undefined : "Con Docker encendido: llama traer-de-ollama gemma4:26b (copia el modelo de Ollama, no baja nada).",
    });
  }
  const whisper = await existe(path.join(CACHE_HF, "whisper", "models", `ggml-${MODELO_WHISPER}.bin`));
  c.push({
    nombre: `whisper ${MODELO_WHISPER} (Hyperframes)`, ok: whisper, detalle: whisper ? "modelo en caché" : "falta el modelo",
    arreglo: whisper ? undefined : ESCRITORIO ? PREPARAR : "Se descarga solo en el primer `hyperframes transcribe --model medium` (~1,5 GB).",
  });
  // Filtro de voz de whisper (src/lib/whisper.ts): sin él, whisper puede inventar palabras sobre música.
  const vad = (await existe(rutaVad())) && (await sha256Archivo(rutaVad())) === VAD_SILERO.sha256;
  c.push({
    nombre: "Filtro de voz para subtítulos (VAD Silero)", ok: vad, aviso: true,
    detalle: vad ? `${VAD_SILERO.id} verificado` : "falta: se transcribe sin él (puede inventar palabras sobre música o silencio)",
    arreglo: vad ? undefined : ESCRITORIO ? PREPARAR : "Se descarga solo (885 KB, SHA-256 fijado) la próxima vez que Geeper transcriba con internet.",
  });
  return c;
}

async function chequearClips(): Promise<Chequeo> {
  // Clips de material largo (opcional): venv con OpenCV + yt-dlp y el modelo YuNet verificado.
  const ping = await intento(PYTHON_CLIPS, ["-I", "-c", "import cv2, numpy, yt_dlp; print(yt_dlp.version.__version__)"]);
  const yuNet = ping.codigo === 0
    ? await correr(PYTHON_CLIPS, ["-I", path.join(RAIZ_REPO, "py", "reencuadre.py")], { entrada: '{"op":"ping"}', env: envModelos(), permitirFallo: true }).catch(() => null)
    : null;
  const yuOk = Boolean(yuNet && /"ok": true/.test(yuNet.stdout));
  return {
    nombre: "Clips: OpenCV, yt-dlp y YuNet", ok: ping.codigo === 0 && yuOk, aviso: true,
    detalle: ping.codigo !== 0 ? `falta el venv ${PYTHON_CLIPS}` : yuOk ? `yt-dlp ${ping.stdout.trim()} (se actualiza solo cada semana), modelo YuNet verificado` : (yuNet?.stdout || "falta el modelo YuNet").slice(0, 200),
    arreglo: ESCRITORIO && (ping.codigo !== 0 || !yuOk) ? PREPARAR
      : ping.codigo !== 0
      ? 'uv venv ~/dev/video-tools/venvs/geeper-clips && uv pip install --python ~/dev/video-tools/venvs/geeper-clips/bin/python "numpy>=1.26,<3" "opencv-python-headless>=4.9,<5" "yt-dlp[default]>=2026.10" curl_cffi instaloader'
      : yuOk ? undefined
      : "Se descarga solo (227 KB, SHA-256 fijado) la próxima vez que Geeper reencuadre o analice caras con internet.",
  };
}

async function chequearFfmpeg(): Promise<Chequeo> {
  // ffmpeg con NVENC.
  const ff = await intento(FFMPEG, ["-hide_banner", "-encoders"]);
  const nvenc = /h264_nvenc/.test(ff.stdout);
  if (ESCRITORIO) {
    // Viene en el instalador. NVENC sólo sirve con NVIDIA; en macOS, VideoToolbox.
    const vt = /h264_videotoolbox/.test(ff.stdout);
    const acelerado = SISTEMA === "mac" ? vt : nvenc;
    return {
      nombre: "ffmpeg (incluido)", ok: ff.codigo === 0, aviso: ff.codigo === 0 && !acelerado,
      detalle: ff.codigo !== 0 ? `no se pudo ejecutar ${FFMPEG}` : acelerado ? (SISTEMA === "mac" ? "con VideoToolbox" : "con h264_nvenc") : "sin codificador por hardware: todo por CPU",
      arreglo: ff.codigo !== 0 ? "Vuelve a instalar Geeper (ffmpeg viene dentro)." : undefined,
    };
  }
  return {
    nombre: `ffmpeg (${FFMPEG})`, ok: ff.codigo === 0 && nvenc, detalle: ff.codigo !== 0 ? "no se pudo ejecutar" : nvenc ? "con h264_nvenc" : "sin h264_nvenc",
    arreglo: ff.codigo === 0 && nvenc ? undefined : "Ver «Instalación» en ~/dev/video-tools/ESTUDIO.md (ffmpeg de Ubuntu extraído en ~/.local).",
  };
}

async function diagnosticarPython(): Promise<Chequeo[]> {
  const c: Chequeo[] = [];
  // venv del estudio.
  const venv = PYTHON_VOZ;
  // Sólo lo que usa la voz: importar torch y preguntar torch.cuda cargaba PyTorch y encendía CUDA en la
  // tarjeta cada vez que se abría Sistema, y Kokoro (onnx) no los necesita.
  const py = await intento(venv, ["-I", "-c", "import kokoro_onnx, soundfile, sys; print(sys.version.split()[0])"], 60_000);
  c.push({
    nombre: ESCRITORIO ? "Python de la voz (Kokoro)" : "venv del estudio (Kokoro para regenerar voz)", ok: py.codigo === 0,
    detalle: py.codigo === 0 ? `Python ${py.stdout.trim()} con kokoro-onnx` : "no responde: regenerar la voz no funcionará",
    arreglo: py.codigo === 0 ? undefined : ESCRITORIO ? PREPARAR : "source ~/dev/video-tools/estudio.sh  (ver ESTUDIO.md)",
  });

  // Reencuadre por cara: OpenCV con FaceDetectorYN (YuNet se descarga solo, 232 KB).
  const cv = await intento(PYTHON_CARAS, ["-I", "-c", "import cv2; cv2.FaceDetectorYN; print(cv2.__version__)"], 30_000);
  c.push({
    nombre: "OpenCV para el reencuadre por cara", ok: cv.codigo === 0, aviso: cv.codigo !== 0,
    detalle: cv.codigo === 0 ? `opencv ${cv.stdout.trim()} (${PYTHON_CARAS})` : `no responde: los clips se encuadran como antes (${PYTHON_CARAS})`,
    arreglo: cv.codigo === 0 ? undefined : ESCRITORIO ? PREPARAR : "uv pip install --python ~/dev/video-tools/venvs/geeper-clips/bin/python opencv-python-headless  (o GEEPER_CARAS_PYTHON=<python con cv2>)",
  });
  return c;
}

async function chequearGpu(): Promise<Chequeo> {
  // GPU y VRAM. Con un trabajo pesado en la GPU no se pregunta a nvidia-smi: en WSL, consultarlo seguido
  // mientras Wan2GP genera hizo fallar InfiniteTalk con «CUDA error: unknown error» (medido 2026-11-21).
  const ocupada = SISTEMA === "mac" ? null : await db.trabajo.findFirst({ where: { usaGpu: true, estado: "corriendo" }, select: { tipo: true } }).catch(() => null);
  const smi = SISTEMA === "mac" || ocupada ? null : await intento("nvidia-smi", ["--query-gpu=name,memory.used,memory.total,temperature.gpu", "--format=csv,noheader,nounits"]);
  if (ocupada) {
    return { nombre: "GPU", ok: true, detalle: "Ocupada por un trabajo: se revisa cuando termine" };
  } else if (!smi) {
    return { nombre: "GPU", ok: true, detalle: "Mac: render por CPU; voz y transcripción con CPU y Metal" };
  } else if (smi.codigo === 0) {
    const [nombre, usada, total, temp] = smi.stdout.trim().split(",").map((s) => s.trim());
    const libre = Number(total) - Number(usada);
    return {
      nombre: "GPU", ok: true, aviso: libre < 6000, detalle: `${nombre}: ${libre} MiB libres de ${total} (${temp} °C)`,
      arreglo: libre < 6000 ? "Poca VRAM libre: cierra apps con aceleración por hardware en Windows (ver ESTUDIO.md)." : undefined,
    };
  } else if (ESCRITORIO) {
    return { nombre: "GPU", ok: false, aviso: true, detalle: "sin GPU NVIDIA (o sin su driver): el render va por CPU, más lento", arreglo: "Si el equipo tiene una NVIDIA, instala o actualiza su driver desde nvidia.com." };
  }
  return { nombre: "GPU", ok: false, detalle: "nvidia-smi no responde", arreglo: "Revisa el driver de NVIDIA en Windows (WSL usa el de Windows)." };
}

async function chequearCandado(): Promise<Chequeo> {
  const bin = await existe(GPU_LOCK_BIN);
  let dueno = "";
  try {
    dueno = (await fs.readFile(`${GPU_LOCK_FILE}.owner`, "utf8")).trim();
  } catch {
    /* libre */
  }
  if (ESCRITORIO && !bin) {
    // Fuera del estudio de Linux, gpu.ts usa su propio candado (archivo con PID y latido).
    return { nombre: "Candado de GPU", ok: true, detalle: "el propio de Geeper" };
  }
  return {
    nombre: "gpu-lock", ok: bin, detalle: !bin ? `falta ${GPU_LOCK_BIN}` : dueno ? `ocupado: ${dueno}` : "libre",
    arreglo: bin ? undefined : "Restaura ~/dev/video-tools/bin/gpu-lock (ver ESTUDIO.md).",
  };
}

async function diagnosticarDatos(): Promise<Chequeo[]> {
  const c: Chequeo[] = [];
  const datos = dirDatos();
  try {
    await fs.access(datos, fs.constants.W_OK);
    c.push({ nombre: "Carpeta de datos", ok: true, detalle: datos });
  } catch {
    c.push({ nombre: "Carpeta de datos", ok: false, detalle: `${datos} no existe o no se puede escribir`, arreglo: ESCRITORIO ? "Revisa que esa carpeta exista y que tu usuario pueda escribir en ella (OneDrive a veces la bloquea)." : `mkdir -p ${datos} && pnpm run setup`, reparo: "carpeta-datos" });
  }
  // Espacio en disco (DSC-05, DSC-06): en WSL cuenta lo libre en C:, donde vive el disco de Linux.
  c.push(...(await chequeosDisco([datos, ESTUDIO])));
  return c;
}

async function chequearAlineacion(): Promise<Chequeo> {
  // Alineación guion ↔ whisper (py/alineacion.py): en la app, con el Python de la voz.
  const pyAlinear = ESCRITORIO ? PYTHON_VOZ : PYTHON_SISTEMA;
  const al = await correr(pyAlinear, [path.join(RAIZ_REPO, "py", "geeper_py.py"), "alinear"], { entrada: '{"guion":"hola","palabras":[{"text":"hola","start":0,"end":0.3}]}', permitirFallo: true }).catch(
    (e: unknown) => ({ codigo: -1, stdout: "", stderr: e instanceof Error ? e.message : String(e) }),
  );
  const alOk = al.codigo === 0 && al.stdout.includes('"hola"');
  return {
    nombre: "Alineación de subtítulos", ok: alOk, detalle: alOk ? "py/alineacion.py responde" : (al.stderr || al.stdout).trim().slice(0, 200) || "no responde",
    arreglo: alOk ? undefined : ESCRITORIO ? PREPARAR : "Revisa que python3 funcione (py/geeper_py.py, sólo biblioteca estándar).",
  };
}

/**
 * Un chequeo por disco: los datos y las herramientas (modelos) suelen estar en el mismo, pero en la app
 * de escritorio o con GEEPER_DATA en otro disco pueden no estarlo.
 */
export async function chequeosDisco(rutas: string[], medir: typeof espacioLibre = espacioLibre): Promise<Chequeo[]> {
  const vistos = new Map<string, Chequeo>();
  for (const r of rutas) {
    const m = await medir(r).catch(() => null);
    if (!m) continue;
    const clave = `${m.disco}|${m.libre}|${m.total}`;
    if (vistos.has(clave)) continue;
    vistos.set(clave, { nombre: m.disco === "el disco" ? "Espacio en disco" : `Espacio en disco (${m.disco})`, ...estadoDisco(m) });
  }
  return [...vistos.values()];
}

/** Publicar en redes (PUBLICAR.md §6, §8): credenciales presentes, clave, VPN y cuentas. Nunca muestra secretos. */
async function diagnosticarRedes(): Promise<Chequeo[]> {
  const c: Chequeo[] = [];
  const ruta = rutaRedes();
  let config: ConfigRedes = {};
  try {
    config = leerConfig();
  } catch (e) {
    // Los permisos inseguros se informan abajo, en lenguaje simple y con su arreglo.
    // El mensaje de leerConfig sólo nombra los campos con problema, no sus valores.
    if (!(e instanceof ErrorArchivoPrivado)) {
      c.push({ nombre: "Credenciales de redes", ok: false, detalle: e instanceof Error ? e.message : String(e), arreglo: `Corrige ${ruta} (formato en src/servicios/redes/config.ts)` });
    }
  }
  const privados = revisarPrivados();
  const bloquean = privados.some((a) => a.problema);
  // Sin app propia, la red se conecta con la de Geeper por el puente (redes/puente.ts).
  const delPuente = await cargarAppsPuente();

  function revisarConexiones() {
    for (const id of REDES_IDS) {
      let nombre: string = id;
      try {
        nombre = obtenerRed(id).nombre;
      } catch {
        /* adaptador sin cargar: se usa el id */
      }
      const presente = !!config[id];
      if (bloquean) continue; // no es que falten: están sin proteger (ver abajo)
      const puente = !presente && !!delPuente[id];
      c.push({
        nombre: `Conexión con ${nombre}`, ok: presente || puente, aviso: !presente && !puente,
        detalle: presente ? `con tu app (${ruta})` : puente ? "con la app de Geeper (puente)" : "todavía no se puede: el puente no tiene esa app y no hay una propia",
        arreglo: presente || puente ? undefined : "Espera a que la app de Geeper esté lista, o carga una propia en Cuentas → «Apps de las redes».",
      });
    }
  }
  revisarConexiones();
  for (const a of privados.filter((x) => x.problema)) {
    c.push({
      nombre: a.nombre, ok: false, detalle: `${a.mensaje} (${a.ruta}${a.modo ? `, permisos ${a.modo}` : ""})`,
      arreglo: a.arreglable
        ? `Pulsa «Protegerlos ahora» en Sistema o en Cuentas (o: chmod 600 ${a.ruta})`
        : `Revísalo a mano: debe ser un archivo normal tuyo con permisos 600 (${a.ruta})`,
    });
  }

  const clave = existeClave();
  c.push({
    nombre: "Clave de cifrado de tokens", ok: clave, aviso: !clave,
    detalle: clave ? rutaClave() : `todavía no existe ${rutaClave()}`,
    arreglo: clave ? undefined : ESCRITORIO ? "Se crea sola al conectar la primera cuenta." : "Se crea sola al conectar la primera cuenta (o con `pnpm run setup`).",
  });

  try {
    const ajustes = await leerAjustes();
    // Con el VPN apagado verificarSalida no mide; aquí se mide igual para mostrar la IP de salida.
    const v = ajustes.vpn === "apagado" ? juzgar(ajustes, await salidaActual(true)) : await verificarSalida(true);
    const ok = v.estado === "activo" || v.estado === "apagado";
    c.push({
      nombre: "VPN (salida a las redes)", ok, aviso: v.estado === "sin_dato", detalle: v.detalle,
      arreglo: ok ? undefined
        : v.estado === "sin_dato" ? "Revisa la conexión a internet; si sigue, mide de nuevo en Cuentas."
        : v.estado === "sin_configurar" ? "Configura la IP o el país esperados en Cuentas → Ajustes del VPN."
        : "Enciende el túnel WireGuard en Windows (con «Block untunneled traffic») o corrige la IP o el país esperados en Cuentas.",
    });
  } catch (e) {
    c.push({ nombre: "VPN (salida a las redes)", ok: false, aviso: true, detalle: `no se pudo revisar: ${e instanceof Error ? e.message : String(e)}` });
  }

  try {
    const n = await db.cuenta.count({ where: { estado: "reconectar" } });
    if (n > 0) {
      c.push({ nombre: "Cuentas conectadas", ok: false, aviso: true, detalle: `${n} ${n === 1 ? "cuenta necesita" : "cuentas necesitan"} reconectarse`, arreglo: "Página Cuentas → «Reconectar»." });
    }
  } catch (e) {
    c.push({ nombre: "Cuentas conectadas", ok: false, aviso: true, detalle: `no se pudo leer la base: ${e instanceof Error ? e.message : String(e)}` });
  }
  return c;
}
