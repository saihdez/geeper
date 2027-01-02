/**
 * La tele virtual que instala Geeper en Windows, Linux y Mac con Apple Silicon: el emulador oficial de Android con la
 * imagen de Google TV. Corre oculto y se ve en el navegador (`tele-ver.ts`). Se baja de Google con un
 * clic, sin administrador, Java ni Android Studio, y todo queda en una sola carpeta. En Linux, si está el comando
 * `tele`, manda ese (`tele.ts`).
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, createWriteStream, existsSync, openSync } from "node:fs";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { correr, matarArbol } from "./proceso";
import { exe, SISTEMA, type Sistema } from "./plataforma";
import { ESTUDIO } from "./rutas";

const GOOGLE = "https://dl.google.com/android/repository/";
const IMG = `${GOOGLE}sys-img/google-tv/`;
const imagenDe = (abi: string) => ["system-images", "android-34", "google-tv", abi].join("/");

interface Paquete { url: string; bytes: number; sha256: string; raiz: string; destino: string }
interface Equipo { abi: string; paquetes: Paquete[] }
const equipo = (abi: string, ...[herramientas, emulador, imagen]: [string, number, string][]): Equipo => ({
  abi,
  paquetes: [
    { url: GOOGLE + herramientas![0], bytes: herramientas![1], sha256: herramientas![2], raiz: "platform-tools", destino: "platform-tools" },
    { url: GOOGLE + emulador![0], bytes: emulador![1], sha256: emulador![2], raiz: "emulator", destino: "emulator" },
    { url: IMG + imagen![0], bytes: imagen![1], sha256: imagen![2], raiz: abi === "x86" ? "x86" : "arm64", destino: imagenDe(abi) },
  ],
});
const X86: [string, number, string] = ["x86-34_r03.zip", 871_139_565, "6b57e6cddd254affffa9c7de378179fcff64dc0d250eca8e83639e530bdbe431"];
/** Versiones fijadas. Google publica SHA-1; estas SHA-256 son de los archivos que la cumplieron (2026-12-29). */
export const EQUIPOS: Record<string, Equipo> = {
  "windows-x64": equipo("x86",
    ["platform-tools_r37.0.3-win.zip", 8_188_601, "89d108360a3bf2924d3bea837239edaccc22fd6ff5befd3787c4348a9fe4f09d"],
    ["emulator-windows_x64-16970787.zip", 456_613_348, "d069eab462ea1da4a18e21b0887c4f95ea240ffba26a1760db056a6f1b0c0338"], X86),
  "linux-x64": equipo("x86",
    ["platform-tools_r37.0.3-linux.zip", 9_571_024, "214548146cadb2ca3508143d8a1d4be4c59de5bb837253e3ede89ed74cf450d1"],
    ["emulator-linux_x64-16970787.zip", 350_068_887, "a4405349d8a9c52136ab7861e5331dc40e85574bd91cb8889a298a2ff4c52e26"], X86),
  "mac-arm64": equipo("arm64-v8a",
    ["platform-tools_r37.0.3-darwin.zip", 16_597_626, "df21339b9371fef9b19264404338dc686f59a88a1dce634b963da344909001d6"],
    ["emulator-darwin_aarch64-16970787.zip", 420_629_851, "9824ef77c4319fe123e6446d9a8b88e49c51eea458ef85986f7fc309499ee3ac"],
    ["arm64-v8a-34_r03.zip", 869_585_766, "ea126b9a87cba793ce51416159bd5f1d6e42b1a439230eb60a5ae783177d7ebd"]),
};
/** Lo que se baja en esta computadora, o null donde el emulador de Google no sirve (Mac con Intel, Linux ARM…). */
export const ESTE_EQUIPO: Equipo | null = EQUIPOS[`${SISTEMA}-${process.arch}`] ?? null;
const FREE_MY_TV = { url: "https://github.com/simbasjungles/free-my-tv/releases/download/v2.1.0/FreeMyTV.apk", bytes: 1_894_644, sha256: "ec312ede2a089f67e189021cb7d3bfa5bd8f4927fc8e9e23e7ab01e9a72cb6d5" };

const NOMBRE = "geeper-tele";
const PUERTO = 5584;
const SERIE = `emulator-${PUERTO}`;
/** Un adb aparte del que la persona ya use con su teléfono: así apagar la tele no le corta nada. */
const PUERTO_ADB = "5238";
/** La imagen ocupa 8,6 GB ya abierta, y la tele guarda aparte las apps que instala la persona. */
const LIBRES = 20e9;

/** Dónde vive la tele y con qué se abre: las pruebas la arman en otra carpeta. */
export interface CasaTele { dir: string; abi: string; extra: string[] }
// Sin ventana ni sonido propios: se ve y se oye en el navegador. Sin ventana, «auto» dibujaría con el procesador: se pide la tarjeta.
export const CASA: CasaTele = { dir: path.join(ESTUDIO, "tele"), abi: ESTE_EQUIPO?.abi ?? "x86", extra: ["-no-window", "-no-audio", "-gpu", "host"] };

const sdk = (c: CasaTele) => path.join(c.dir, "sdk");
const avd = (c: CasaTele) => path.join(c.dir, "avd");
const entorno = (c: CasaTele) => ({ ANDROID_HOME: sdk(c), ANDROID_SDK_ROOT: sdk(c), ANDROID_AVD_HOME: avd(c), ANDROID_ADB_SERVER_PORT: PUERTO_ADB });
const emulador = (c: CasaTele) => path.join(sdk(c), "emulator", exe("emulator"));
const adbSolo = (c: CasaTele, args: string[], timeout = 10_000) => correr(path.join(sdk(c), "platform-tools", exe("adb")), args, { timeout, signal: null, permitirFallo: true, env: entorno(c) });
/** El adb de esta tele, para lo que sigue vivo mientras se la mira. */
export const lanzarAdb = (c: CasaTele, args: string[]) => spawn(path.join(sdk(c), "platform-tools", exe("adb")), ["-s", SERIE, ...args], { stdio: "ignore", windowsHide: true, env: { ...process.env, ...entorno(c) } });
const adb = (c: CasaTele, args: string[], timeout?: number) => adbSolo(c, ["-s", SERIE, ...args], timeout);
export const adbTele = adb;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const teleInstalada = (c = CASA) => existsSync(path.join(avd(c), `${NOMBRE}.ini`));

/** El aparato virtual, escrito a mano para no pedir Java (lo que haría avdmanager). */
export function ajustesTele(c: CasaTele, ramTotal: number, nucleos: number): string {
  return Object.entries({
    "avd.ini.encoding": "UTF-8", "abi.type": c.abi, "hw.cpu.arch": c.abi === "arm64-v8a" ? "arm64" : c.abi, "hw.cpu.ncore": Math.max(2, Math.min(4, nucleos - 2)),
    "image.sysdir.1": `${imagenDe(c.abi)}/`, "tag.id": "google-tv", "tag.display": "Google TV", target: "android-34", "PlayStore.enabled": "no",
    // En una computadora de 8 GB la tele no puede quedarse con 3.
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

const PY_ZIP = "import sys,zipfile,os\nz=zipfile.ZipFile(sys.argv[1])\nfor i in z.infolist():\n  p=z.extract(i,sys.argv[2]); m=i.external_attr>>16&0o777\n  if m and not i.is_dir(): os.chmod(p,m)";

/** Con lo que ya trae cada sistema: abre más de 4 GB sin cargarlos en memoria y conserva permisos (y en Mac, la firma). */
export async function descomprimir(zip: string, destino: string, sistema: Sistema = SISTEMA): Promise<void> {
  await fs.mkdir(destino, { recursive: true });
  const op = { timeout: 1_800_000, signal: null };
  // El tar de Mac y el de Windows también abren zip. En Mac, ditto no puede con archivos de más de 4 GB.
  if (sistema === "mac") return void (await correr("/usr/bin/tar", ["-xf", zip, "-C", destino], op));
  if (sistema === "windows") return void (await correr(path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe"), ["-xf", zip, "-C", destino], op));
  // No todo Linux trae unzip; Python sí.
  await correr("unzip", ["-q", "-o", zip, "-d", destino], op).catch((e: NodeJS.ErrnoException) => {
    if (e.code !== "ENOENT") throw e;
    return correr("python3", ["-c", PY_ZIP, zip, destino], op);
  });
}

async function instalar(c: CasaTele): Promise<void> {
  await fs.mkdir(c.dir, { recursive: true });
  const { bavail, bsize } = await fs.statfs(c.dir);
  if (bavail * bsize < LIBRES) throw new NoInstalo("espacio");
  const { paquetes } = ESTE_EQUIPO!;
  const total = paquetes.reduce((s, p) => s + p.bytes, 0);
  let listos = 0;
  for (const p of paquetes) {
    const destino = path.join(sdk(c), p.destino);
    // Lo que ya quedó entero en un intento anterior no se vuelve a bajar.
    if (!existsSync(destino)) {
      const tmp = await fs.mkdtemp(path.join(c.dir, ".bajando-"));
      try {
        const zip = path.join(tmp, "paquete.zip");
        await bajarComprobado(p, zip, (b) => { i.estado = { fase: "descargando", progreso: (listos + b) / total }; });
        i.estado = { fase: "preparando", progreso: (listos + p.bytes) / total };
        await descomprimir(zip, path.join(tmp, "x"));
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
  if (i.enCurso || !ESTE_EQUIPO || teleInstalada(c)) return;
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

/** ¿Está abierta? El emulador atiende en su puerto mientras vive; también puede cerrarse solo. */
export const teleAbierta = () => new Promise<boolean>((listo) => {
  const s = net.connect({ port: PUERTO, host: "127.0.0.1", timeout: 2000 });
  const fin = (si: boolean) => { s.destroy(); listo(si); };
  s.once("connect", () => fin(true)).once("error", () => fin(false)).once("timeout", () => fin(false));
});

export type NoAbrio = "virtualizacion" | "fallo";
let abriendo: Promise<NoAbrio | null> | null = null;

/** La enciende y vuelve cuando Android empieza a responder (null), o dice por qué no. En una computadora lenta tarda más de tres minutos. Sigue abierta aunque Geeper se cierre. */
export function abrirTele(c = CASA, espera = 240_000): Promise<NoAbrio | null> {
  return (abriendo ??= abrirConTarjeta(c, espera).finally(() => { abriendo = null; }));
}

/** Con la tarjeta de video; si el emulador se cierra enseguida porque no puede con ella, con lo que él elija. */
async function abrirConTarjeta(c: CasaTele, espera: number): Promise<NoAbrio | null> {
  const antes = Date.now();
  const motivo = await abrir(c, espera);
  if (motivo !== "fallo" || !c.extra.includes("host") || Date.now() - antes > 60_000) return motivo;
  return abrir({ ...c, extra: c.extra.map((x) => (x === "host" ? "auto" : x)) }, espera);
}

async function abrir(c: CasaTele, espera: number): Promise<NoAbrio | null> {
  // Una tele atascada conserva el aparato y no deja abrir otra: si no contesta en un rato, se cierra y se empieza de nuevo.
  if ((await teleAbierta()) || (await pidTele(c))) {
    if (await contesta(c)) return null;
    console.error("[tele] No contestaba: se cierra y se vuelve a encender");
    if (!(await cerrarTele(c, 5000))) return "fallo";
  }
  // Sin la virtualización del procesador, el emulador no arranca: se dice antes de esperar. En Mac siempre está.
  if (SISTEMA !== "mac" && (await correr(emulador(c), ["-accel-check"], { timeout: 30_000, signal: null, permitirFallo: true, env: entorno(c) })).codigo !== 0) return "virtualizacion";
  // El servicio de adb se queda con la salida de quien lo enciende: se enciende aparte, sin salida.
  await new Promise<void>((ok) => {
    spawn(path.join(sdk(c), "platform-tools", exe("adb")), ["start-server"], { stdio: "ignore", windowsHide: true, env: { ...process.env, ...entorno(c) } }).once("error", () => ok()).once("exit", () => ok());
  });
  const registro = openSync(path.join(c.dir, "tele.log"), "w");
  let cerrada = false;
  const p = spawn(emulador(c), ["-avd", NOMBRE, "-port", String(PUERTO), "-no-snapshot", "-no-boot-anim", "-no-metrics", ...c.extra], {
    detached: true, windowsHide: true, stdio: ["ignore", registro, registro], env: { ...process.env, ...entorno(c) },
  });
  closeSync(registro);
  p.once("error", () => { cerrada = true; });
  p.once("exit", () => { cerrada = true; });
  p.unref();
  if (p.pid) await fs.writeFile(path.join(c.dir, "tele.pid"), String(p.pid));
  for (const limite = Date.now() + espera; Date.now() < limite && !cerrada; await esperar(500)) {
    if ((await adb(c, ["get-state"])).stdout.trim() === "device") {
      void ponerFreeMyTv(c).catch((e: unknown) => console.error("[tele] Free My TV", e));
      void ponerHora(c).catch((e: unknown) => console.error("[tele] La hora", e));
      return null;
    }
  }
  if (!cerrada) matarArbol(p);
  // A veces el sistema dice que puede virtualizar y al arrancar no: tiene el mismo arreglo.
  return /failed to initialize (WHPX|KVM)/i.test(await fs.readFile(path.join(c.dir, "tele.log"), "utf8").catch(() => "")) ? "virtualizacion" : "fallo";
}

/** Vuelve cuando Android terminó de arrancar; `sigue` la corta antes. */
export async function esperarAndroid(c: CasaTele, espera: number, sigue: () => boolean = () => true): Promise<void> {
  const limite = Date.now() + espera;
  while (sigue() && (await adb(c, ["shell", "getprop", "sys.boot_completed"])).stdout.trim() !== "1") {
    if (Date.now() > limite) throw new Error("Android no terminó de arrancar");
    await esperar(1000);
  }
}

/** La zona horaria de esta computadora: Android adivina la suya por internet y su reloj sale con otras horas. */
export async function ponerHora(c: CasaTele, espera = 240_000, zona = Intl.DateTimeFormat().resolvedOptions().timeZone): Promise<void> {
  // Va a la línea de comandos de la tele: sólo un nombre de zona («America/Costa_Rica»).
  if (!/^[A-Za-z0-9_+-]+(\/[A-Za-z0-9_+-]+)*$/.test(zona)) return;
  await esperarAndroid(c, espera);
  await adb(c, ["shell", "settings", "put", "global", "auto_time_zone", "0"]);
  await adb(c, ["shell", "cmd", "alarm", "set-timezone", zona]);
}

/**
 * Android arranca muy bajito (3 de 15) y así su sonido llega con menos detalle: por dentro va al máximo y se regula en la página.
 * Va con el botón «subir volumen» (24): en Google TV la orden de poner un número no hace nada.
 */
export async function subirVolumen(c: CasaTele): Promise<void> {
  const { stdout } = await adb(c, ["shell", "cmd", "media_session", "volume", "--stream", "3", "--get"]);
  const [, hay, tope] = /volume is (\d+) in range \[\d+\.\.(\d+)\]/.exec(stdout) ?? [null, "0", "15"];
  const faltan = Number(tope) - Number(hay);
  if (faltan > 0) await adb(c, ["shell", "input", "keyevent", ...Array<string>(faltan).fill("24")]);
}

/** Los ajustes de Google TV. Se abren por su nombre: la tecla de ajustes del control no hace nada con otra pantalla de inicio. */
export async function abrirAjustes(c: CasaTele = CASA): Promise<{ ok: boolean }> {
  return { ok: (await adb(c, ["shell", "am", "start", "-a", "android.settings.SETTINGS"])).codigo === 0 };
}

const APP_INICIO = "io.freemytv";
const INICIO_GOOGLE = "com.google.android.apps.tv.launcherx";

/**
 * La primera vez deja Free My TV como pantalla de inicio: sin anuncios y sin pedir una cuenta. El inicio de Google se
 * apaga, no se borra (Free My TV lo devuelve con un botón). Si falla, la tele sirve igual y se intenta al volver a encenderla.
 */
export async function ponerFreeMyTv(c: CasaTele, espera = 240_000): Promise<void> {
  // No «free-my-tv»: esa la dejaban las versiones que no lo ponían de inicio, y a veces con la app perdida.
  const marca = path.join(c.dir, "inicio-listo");
  if (existsSync(marca)) return;
  await esperarAndroid(c, espera);
  const puesta = async () => (await adb(c, ["shell", "pm", "path", APP_INICIO])).stdout.startsWith("package:");
  if (!(await puesta())) {
    const apk = path.join(c.dir, "FreeMyTV.apk");
    await bajarComprobado(FREE_MY_TV, apk);
    // Play Protect puede preguntar en la pantalla de la tele: lo responde la persona, Geeper no lo salta.
    const r = await adb(c, ["install", "-r", apk], 600_000);
    await fs.rm(apk, { force: true });
    if (r.codigo !== 0) throw new Error(r.stderr || r.stdout);
  }
  // Sin su propio inicio puesto no se apaga el de Google: la tele se quedaría sin ninguno.
  if (!(await puesta())) throw new Error("Free My TV no quedó instalada");
  const r = await adb(c, ["shell", "cmd", "package", "set-home-activity", "--user", "0", `${APP_INICIO}/.HomeActivity`]);
  if (!/success/i.test(r.stdout)) throw new Error(r.stderr || r.stdout);
  await adb(c, ["shell", "pm", "disable-user", "--user", "0", INICIO_GOOGLE]);
  await adb(c, ["shell", "input", "keyevent", "HOME"]);
  // Android guarda en el disco cuando quiere: si la tele se corta antes, la app se pierde.
  if ((await adb(c, ["shell", "sync"], 60_000)).codigo !== 0) throw new Error("No se pudo guardar en el disco de la tele");
  await fs.writeFile(marca, "");
}

const vive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

/** El programa de la tele si sigue vivo, o 0. Tras reiniciar la computadora ese número puede ser de otro programa: se mira cuál es. */
async function pidTele(c: CasaTele): Promise<number> {
  const pid = Number(await fs.readFile(path.join(c.dir, "tele.pid"), "utf8").catch(() => 0));
  if (!pid || !vive(pid)) return 0;
  const [cmd, args, suyo] = SISTEMA === "windows"
    ? ["tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], /emulator|qemu/i] as const
    : ["ps", ["-ww", "-p", String(pid), "-o", "command="], new RegExp(`-avd ${NOMBRE}\\b`)] as const;
  const r = await correr(cmd, [...args], { timeout: 10_000, signal: null, permitirFallo: true }).catch(() => null);
  return r && suyo.test(r.stdout) ? pid : 0;
}

/** ¿Android contesta? Que el puerto esté abierto no basta: atascada, lo sigue teniendo. Recién encendida tarda unos segundos. */
async function contesta(c: CasaTele, espera = 20_000): Promise<boolean> {
  for (const limite = Date.now() + espera; Date.now() < limite; await esperar(500)) {
    const r = await adb(c, ["shell", "echo", "aqui"], 8000).catch(() => null);
    if (r?.stdout.trim() === "aqui") return true;
  }
  return false;
}

/** Corta el programa con sus hijos. Por las buenas, el emulador todavía guarda su disco. */
function cortar(pid: number, duro: boolean): void {
  if (SISTEMA === "windows") {
    spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }).on("error", () => {});
    return;
  }
  try { process.kill(-pid, duro ? "SIGKILL" : "SIGTERM"); } catch { /* ya terminó */ }
}

/** La apaga y vuelve cuando terminó del todo. `paciencia`: cuánto se le da para cerrarse sola antes de cortarla. */
export async function cerrarTele(c = CASA, paciencia = 30_000): Promise<boolean> {
  const pid = await pidTele(c);
  // El puerto se cierra antes que el programa: encenderla o borrarla en ese rato choca con el que se está cerrando.
  const cerrada = async (ms: number) => {
    for (const limite = Date.now() + ms; (pid && vive(pid)) || (await teleAbierta()); await esperar(500)) if (Date.now() > limite) return false;
    return true;
  };
  if (pid || (await teleAbierta())) {
    // Lo último que se instaló o guardó tiene que llegar al disco antes de cortar.
    await adb(c, ["shell", "sync"], 5000).catch(() => undefined);
    await adb(c, ["emu", "kill"]).catch(() => undefined);
    if (!(await cerrada(paciencia))) {
      if (!pid) return false;
      cortar(pid, false);
      if (!(await cerrada(15_000))) {
        cortar(pid, true);
        if (!(await cerrada(5000))) return false;
      }
    }
  }
  // Sin esto, en Windows adb.exe sigue en uso y la carpeta no se puede borrar.
  await adbSolo(c, ["kill-server"]).catch(() => undefined);
  return true;
}

/** Borra la tele entera, con las apps y cuentas que la persona puso en ella, para recuperar el espacio. */
export async function borrarTele(c = CASA): Promise<boolean> {
  if (i.enCurso || !(await cerrarTele(c))) return false;
  // Windows tarda un momento en soltar los archivos del programa que se acaba de cerrar.
  await fs.rm(c.dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
  return true;
}
