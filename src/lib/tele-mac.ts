/**
 * La tele virtual en una Mac con Apple Silicon: el emulador oficial de Android con la imagen de Google TV, en su propia
 * ventana (usa la tarjeta y el sonido de la Mac). Se baja de Google con un clic, sin administrador, Java ni Android
 * Studio, y todo queda en una sola carpeta. En Linux la tele es otra cosa: `tele.ts`.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, openSync, closeSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { correr } from "./proceso";
import { ESTUDIO } from "./rutas";

const GOOGLE = "https://dl.google.com/android/repository/";
const IMAGEN = path.join("system-images", "android-34", "google-tv", "arm64-v8a");

/** Versiones fijadas. Google publica SHA-1; estas SHA-256 son de los archivos que la cumplieron (2026-12-29). */
export const PAQUETES = [
  { url: `${GOOGLE}platform-tools_r37.0.3-darwin.zip`, bytes: 16_597_626, sha256: "df21339b9371fef9b19264404338dc686f59a88a1dce634b963da344909001d6", raiz: "platform-tools", destino: "platform-tools" },
  { url: `${GOOGLE}emulator-darwin_aarch64-16970787.zip`, bytes: 420_629_851, sha256: "9824ef77c4319fe123e6446d9a8b88e49c51eea458ef85986f7fc309499ee3ac", raiz: "emulator", destino: "emulator" },
  { url: `${GOOGLE}sys-img/google-tv/arm64-v8a-34_r03.zip`, bytes: 869_585_766, sha256: "ea126b9a87cba793ce51416159bd5f1d6e42b1a439230eb60a5ae783177d7ebd", raiz: "arm64", destino: IMAGEN },
];
const FREE_MY_TV = { url: "https://github.com/simbasjungles/free-my-tv/releases/download/v2.1.0/FreeMyTV.apk", bytes: 1_894_644, sha256: "ec312ede2a089f67e189021cb7d3bfa5bd8f4927fc8e9e23e7ab01e9a72cb6d5" };

const NOMBRE = "geeper-tele";
const PUERTO = "5570";
const SERIE = `emulator-${PUERTO}`;
/** La imagen ocupa 8,6 GB ya abierta, y la tele guarda aparte las apps que instala la persona. */
const LIBRES = 20e9;

/** Dónde vive la tele y con qué se abre: las pruebas la arman en otra carpeta y sin ventana. */
export interface CasaTele { dir: string; imagen: string; abi: string; extra: string[] }
export const CASA: CasaTele = { dir: path.join(ESTUDIO, "tele"), imagen: IMAGEN, abi: "arm64-v8a", extra: ["-gpu", "host"] };

const sdk = (c: CasaTele) => path.join(c.dir, "sdk");
const avd = (c: CasaTele) => path.join(c.dir, "avd");
const adb = (c: CasaTele, args: string[], timeout = 10_000) => correr(path.join(sdk(c), "platform-tools", "adb"), ["-s", SERIE, ...args], { timeout, signal: null, permitirFallo: true });
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const sirveEnEstaMac = () => process.platform === "darwin" && process.arch === "arm64";
export const instaladaEnMac = (c = CASA) => existsSync(path.join(avd(c), `${NOMBRE}.ini`));

/** El aparato virtual, escrito a mano para no pedir Java (lo que haría avdmanager). */
export function ajustesTele(c: CasaTele, ramTotal: number, nucleos: number): string {
  return Object.entries({
    "avd.ini.encoding": "UTF-8", "abi.type": c.abi, "hw.cpu.arch": c.abi === "arm64-v8a" ? "arm64" : c.abi, "hw.cpu.ncore": Math.max(2, Math.min(4, nucleos - 2)),
    "image.sysdir.1": `${c.imagen}/`, "tag.id": "google-tv", "tag.display": "Google TV", target: "android-34", "PlayStore.enabled": "no",
    // En una Mac de 8 GB la tele no puede quedarse con 3.
    "hw.ramSize": ramTotal < 12e9 ? 2048 : 3072, "vm.heapSize": "384M", "disk.dataPartition.size": "12G",
    "hw.lcd.width": 1920, "hw.lcd.height": 1080, "hw.lcd.density": 320, "hw.initialOrientation": "landscape",
    "hw.keyboard": "yes", "hw.dPad": "yes", "hw.mainKeys": "yes", "hw.gpu.enabled": "yes", "hw.gpu.mode": "auto",
    "hw.audioOutput": "yes", "hw.audioInput": "no", "hw.camera.back": "none", "hw.camera.front": "none", showDeviceFrame: "no",
  }).map(([k, v]) => `${k}=${v}`).join("\n") + "\n";
}

export async function crearAparato(c: CasaTele): Promise<void> {
  const dir = path.join(avd(c), `${NOMBRE}.avd`);
  await fs.mkdir(dir, { recursive: true });
  // El emulador sólo reconoce como SDK una carpeta que tenga «platforms».
  await fs.mkdir(path.join(sdk(c), "platforms"), { recursive: true });
  await fs.writeFile(path.join(dir, "config.ini"), ajustesTele(c, os.totalmem(), os.cpus().length));
  // Al final: con este archivo la tele cuenta como instalada.
  await fs.writeFile(path.join(avd(c), `${NOMBRE}.ini`), `avd.ini.encoding=UTF-8\npath=${dir}\ntarget=android-34\n`);
}

/** Por qué no se pudo instalar; la pantalla lo dice con sus palabras. */
export type MotivoInstalar = "espacio" | "red" | "archivo" | "fallo";
export type Instalacion = { fase: "inactiva" | "descargando" | "preparando" | "error"; progreso: number; motivo?: MotivoInstalar };
class NoInstalo extends Error {
  constructor(readonly motivo: MotivoInstalar, causa?: unknown) {
    super(motivo, { cause: causa });
  }
}

/** Baja al disco (la imagen pesa 870 MB: no se guarda en memoria) y comprueba la huella. Un corte de red se reintenta. */
export async function bajarComprobado(p: { url: string; sha256: string }, destino: string, avance: (bytes: number) => void = () => {}, intentos = 3): Promise<void> {
  for (let n = 1; ; n++) {
    const hash = createHash("sha256");
    let bytes = 0;
    try {
      const r = await fetch(p.url);
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
      const cuerpo = Readable.fromWeb(r.body as import("node:stream/web").ReadableStream<Uint8Array>);
      cuerpo.on("data", (d: Buffer) => { hash.update(d); avance(bytes += d.length); });
      await pipeline(cuerpo, createWriteStream(destino));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOSPC") throw new NoInstalo("espacio", e);
      if (n >= intentos) throw new NoInstalo("red", e);
      await esperar(2000 * n);
      continue;
    }
    if (hash.digest("hex") !== p.sha256) throw new NoInstalo("archivo");
    return;
  }
}

// En globalThis: Next carga cada ruta por separado y el avance tiene que ser uno solo.
const g = globalThis as unknown as { __instaladorTele?: { estado: Instalacion; enCurso: boolean } };
const i = (g.__instaladorTele ??= { estado: { fase: "inactiva", progreso: 0 }, enCurso: false });
export const estadoInstalacion = () => i.estado;

async function instalar(c: CasaTele): Promise<void> {
  await fs.mkdir(c.dir, { recursive: true });
  const { bavail, bsize } = await fs.statfs(c.dir);
  if (bavail * bsize < LIBRES) throw new NoInstalo("espacio");
  const total = PAQUETES.reduce((s, p) => s + p.bytes, 0);
  let listos = 0;
  for (const p of PAQUETES) {
    const destino = path.join(sdk(c), p.destino);
    // Lo que ya quedó entero en un intento anterior no se vuelve a bajar.
    if (!existsSync(destino)) {
      const tmp = await fs.mkdtemp(path.join(c.dir, ".bajando-"));
      try {
        const zip = path.join(tmp, "paquete.zip");
        await bajarComprobado(p, zip, (b) => { i.estado = { fase: "descargando", progreso: (listos + b) / total }; });
        i.estado = { fase: "preparando", progreso: (listos + p.bytes) / total };
        // ditto viene con macOS, abre archivos de más de 4 GB y conserva los permisos y la firma de Google.
        await correr("/usr/bin/ditto", ["-x", "-k", zip, path.join(tmp, "x")], { timeout: 1_200_000, signal: null });
        await fs.mkdir(path.dirname(destino), { recursive: true });
        await fs.rename(path.join(tmp, "x", p.raiz), destino);
      } finally {
        await fs.rm(tmp, { recursive: true, force: true });
      }
    }
    listos += p.bytes;
  }
  await crearAparato(c);
}

/** Arranca la instalación (si no hay otra en curso) y vuelve enseguida. */
export function instalarTele(c = CASA): void {
  if (i.enCurso || instaladaEnMac(c)) return;
  i.enCurso = true;
  i.estado = { fase: "descargando", progreso: 0 };
  void instalar(c)
    .then(() => { i.estado = { fase: "inactiva", progreso: 1 }; })
    .catch((e: unknown) => {
      console.error("[tele]", e);
      i.estado = { fase: "error", progreso: 0, motivo: e instanceof NoInstalo ? e.motivo : "fallo" };
    })
    .finally(() => { i.enCurso = false; });
}

/** Se le pregunta al sistema: la persona también la cierra desde su ventana. */
export const encendidaEnMac = () => correr("pgrep", ["-f", `avd ${NOMBRE} `], { timeout: 10_000, signal: null, permitirFallo: true }).then((r) => r.codigo === 0, () => false);

/** Abre la ventana y vuelve cuando Android empieza a responder; sigue abierta aunque Geeper se cierre. */
export async function encenderEnMac(c = CASA, espera = 60_000): Promise<boolean> {
  if (await encendidaEnMac()) return true;
  const registro = openSync(path.join(c.dir, "tele.log"), "w");
  let cerrada = false;
  const p = spawn(path.join(sdk(c), "emulator", "emulator"), ["-avd", NOMBRE, "-port", PUERTO, "-no-snapshot", "-no-boot-anim", "-no-metrics", ...c.extra], {
    detached: true, windowsHide: true, stdio: ["ignore", registro, registro],
    env: { ...process.env, ANDROID_HOME: sdk(c), ANDROID_SDK_ROOT: sdk(c), ANDROID_AVD_HOME: avd(c) },
  });
  closeSync(registro);
  p.once("error", () => { cerrada = true; });
  p.once("exit", () => { cerrada = true; });
  p.unref();
  for (const limite = Date.now() + espera; Date.now() < limite && !cerrada; await esperar(500)) {
    if ((await adb(c, ["get-state"])).stdout.trim() === "device") {
      void ponerFreeMyTv(c).catch((e: unknown) => console.error("[tele] Free My TV", e));
      return true;
    }
  }
  if (!cerrada) await apagarEnMac(c);
  return false;
}

/** La primera vez deja instalado Free My TV (un inicio sin anuncios). Si falla, la tele sirve igual y se intenta al volver a encenderla. */
export async function ponerFreeMyTv(c: CasaTele, espera = 240_000): Promise<void> {
  const marca = path.join(c.dir, "free-my-tv");
  if (existsSync(marca)) return;
  const limite = Date.now() + espera;
  while ((await adb(c, ["shell", "getprop", "sys.boot_completed"])).stdout.trim() !== "1") {
    if (Date.now() > limite) throw new Error("Android no terminó de arrancar");
    await esperar(2000);
  }
  const apk = path.join(c.dir, "FreeMyTV.apk");
  await bajarComprobado(FREE_MY_TV, apk);
  const r = await adb(c, ["install", "-r", apk], 120_000);
  await fs.rm(apk, { force: true });
  if (r.codigo !== 0) throw new Error(r.stderr || r.stdout);
  await fs.writeFile(marca, "");
}

export async function apagarEnMac(c = CASA): Promise<boolean> {
  // Lo último que se instaló o guardó tiene que llegar al disco antes de cortar.
  await adb(c, ["shell", "sync"], 5000).catch(() => undefined);
  await adb(c, ["emu", "kill"]).catch(() => undefined);
  for (let n = 0; n < 30; n++) {
    if (!(await encendidaEnMac())) return true;
    if (n === 20) await correr("pkill", ["-f", `avd ${NOMBRE} `], { timeout: 10_000, signal: null, permitirFallo: true });
    await esperar(500);
  }
  return false;
}

/** Borra la tele entera, con las apps y cuentas que la persona puso en ella, para recuperar el espacio. */
export async function quitarDeMac(c = CASA): Promise<boolean> {
  if (i.enCurso || !(await apagarEnMac(c))) return false;
  await fs.rm(c.dir, { recursive: true, force: true });
  return true;
}
