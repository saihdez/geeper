/**
 * La pantalla donde se dibuja un programa abierto dentro de Geeper (Linux y WSL): un Xvnc por programa, con
 * Openbox para que la ventana llene el marco, y un puente que lo sirve como página (noVNC) en 127.0.0.1.
 * Sirve para cualquier programa con ventana, no sólo los de GTK. Dibuja con el procesador, sin la tarjeta.
 *
 * Las piezas (TigerVNC, Openbox y noVNC) salen de los repositorios de Ubuntu/Debian con `apt-get download`, que
 * comprueba su suma, y se descomprimen en <herramientas>/pantalla: no se instala nada en el sistema ni pide clave.
 */
import { createHash } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import fs from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { SISTEMA } from "./plataforma";
import { correr } from "./proceso";
import { ESTUDIO } from "./rutas";

/** Cada pieza, con los nombres que tuvo en distintas versiones (Ubuntu 24.04 sumó «t64» a algunas). */
const PIEZAS = [
  ["tigervnc-standalone-server"], ["novnc"], ["openbox"], ["libobrender32v5"], ["libobt2v5"], ["libstartup-notification0"],
  ["libpangoxft-1.0-0"], ["libxft2"], ["libimlib2t64", "libimlib2"], ["libxcb-util1"], ["libxkbcommon-x11-0"], ["libxcb-xkb1"],
];
/** Lo que necesitan los programas (no Openbox) para leer el teclado: va aparte para no mezclarles otras bibliotecas. */
const TECLADO = /^lib(xkbcommon-x11|xcb-xkb)\.so/;

const dirPiezas = () => path.join(ESTUDIO, "pantalla");
const xvnc = () => path.join(dirPiezas(), "usr", "bin", "Xtigervnc");
const openbox = () => path.join(dirPiezas(), "usr", "bin", "openbox");
const novnc = () => path.join(dirPiezas(), "usr", "share", "novnc");
const bibliotecas = () => path.join(dirPiezas(), "bibliotecas");
const teclado = () => path.join(dirPiezas(), "teclado");

export const piezasListas = () => existsSync(path.join(dirPiezas(), "completa"));
const enPath = (nombre: string) => (process.env.PATH ?? "").split(path.delimiter).some((d) => d && existsSync(path.join(d, nombre)));
/** Si están las piezas o se pueden bajar solas en esta computadora. */
export const hayPantalla = () => SISTEMA === "linux" && (piezasListas() || (enPath("apt-get") && enPath("dpkg-deb")));

const CONFIG_OPENBOX = `<?xml version="1.0"?>
<openbox_config xmlns="http://openbox.org/3.4/rc">
<theme><name>Clearlooks</name></theme><desktops><number>1</number></desktops>
<keyboard><keybind key="A-F4"><action name="Close"/></keybind></keyboard>
<applications><application type="normal"><decor>no</decor><maximized>yes</maximized><focus>yes</focus></application></applications>
</openbox_config>
`;

const g = globalThis as unknown as { __piezasPantalla?: Promise<void> };

/** Baja las piezas la primera vez (unos 3 MB); si ya están, vuelve enseguida. */
export function prepararPiezas(): Promise<void> {
  if (piezasListas()) return Promise.resolve();
  g.__piezasPantalla ??= bajarPiezas().finally(() => {
    g.__piezasPantalla = undefined;
  });
  return g.__piezasPantalla;
}

async function bajarPiezas(): Promise<void> {
  await fs.mkdir(ESTUDIO, { recursive: true });
  const tmp = await fs.mkdtemp(path.join(ESTUDIO, ".pantalla-"));
  try {
    const debs = path.join(tmp, "debs");
    const x = path.join(tmp, "x");
    await fs.mkdir(debs);
    await fs.mkdir(x);
    // Todas de una vez; si este sistema usa otros nombres, una por una con cada nombre conocido.
    const juntas = (await correr("apt-get", ["download", ...PIEZAS.map((p) => p[0]!)], { cwd: debs, permitirFallo: true, timeout: 120_000 })).codigo === 0;
    for (const nombres of juntas ? [] : PIEZAS) {
      let lista = false;
      for (const n of nombres) {
        lista = (await correr("apt-get", ["download", n], { cwd: debs, permitirFallo: true, timeout: 120_000 })).codigo === 0;
        if (lista) break;
      }
      if (!lista) throw new Error(`No se pudo bajar ${nombres[0]}`);
    }
    for (const d of await fs.readdir(debs)) await correr("dpkg-deb", ["-x", path.join(debs, d), x], { timeout: 60_000 });
    await fs.mkdir(path.join(x, "bibliotecas"));
    await fs.mkdir(path.join(x, "teclado"));
    const dentro = (await Promise.all(["lib", path.join("usr", "lib")].map((d) => fs.readdir(path.join(x, d), { withFileTypes: true, recursive: true }).catch(() => [])))).flat();
    for (const e of dentro) {
      if (e.isDirectory() || !/^lib.+\.so/.test(e.name)) continue;
      await fs.cp(path.join(e.parentPath, e.name), path.join(x, TECLADO.test(e.name) ? "teclado" : "bibliotecas", e.name), { dereference: true });
    }
    for (const b of ["Xtigervnc", "openbox"]) {
      const r = await correr("ldd", [path.join(x, "usr", "bin", b)], { env: { ...process.env, LD_LIBRARY_PATH: path.join(x, "bibliotecas") }, permitirFallo: true });
      if (r.codigo !== 0 || r.stdout.includes("not found")) throw new Error(`A ${b} le faltan bibliotecas`);
    }
    await fs.writeFile(path.join(x, "openbox.xml"), CONFIG_OPENBOX);
    await fs.writeFile(path.join(x, "completa"), "");
    await fs.rm(dirPiezas(), { recursive: true, force: true });
    await fs.rename(x, dirPiezas());
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

/** Entorno para que un programa dibuje en la pantalla `n`, por software y nunca en el escritorio (función pura). */
export function entornoPantalla(base: NodeJS.ProcessEnv, n: number, dirTeclado = teclado()): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...base, DISPLAY: `:${n}`, XDG_SESSION_TYPE: "x11", GDK_BACKEND: "x11", QT_QPA_PLATFORM: "xcb", LIBGL_ALWAYS_SOFTWARE: "1",
    WEBKIT_DISABLE_DMABUF_RENDERER: "1", LD_LIBRARY_PATH: [dirTeclado, base.LD_LIBRARY_PATH].filter(Boolean).join(":"),
  };
  delete env.WAYLAND_DISPLAY;
  delete env.WAYLAND_SOCKET;
  return env;
}

// ---- El puente: la página con noVNC y su WebSocket ----

const PAGINA = `<!doctype html><html lang="es"><meta charset="utf-8"><title>Geeper</title>
<style>html,body,#p{margin:0;height:100%;overflow:hidden;background:#1b1b1b}#m{position:fixed;inset:0;display:none;place-items:center;color:#aaa;font:14px system-ui}</style>
<div id="p"></div><div id="m">El programa se cerró.</div>
<script type="module">
import RFB from "./core/rfb.js";
const rfb = new RFB(document.getElementById("p"), "ws://" + location.host + "/ws");
rfb.resizeSession = true; rfb.scaleViewport = false; rfb.background = "#1b1b1b";
rfb.addEventListener("connect", () => rfb.focus());
rfb.addEventListener("disconnect", () => { document.getElementById("m").style.display = "grid"; });
let ultimo = "";
rfb.addEventListener("clipboard", (e) => { ultimo = e.detail.text; navigator.clipboard?.writeText(ultimo).catch(() => {}); });
const pegar = () => navigator.clipboard?.readText().then((t) => { if (t && t !== ultimo) { ultimo = t; rfb.clipboardPasteFrom(t); } }).catch(() => {});
addEventListener("focus", pegar);
</script></html>`;

const TIPOS: Record<string, string> = { ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };

/** Un mensaje binario del servidor al navegador (función pura). */
export function trama(datos: Buffer, codigo = 2): Buffer {
  const n = datos.length;
  const cab = n < 126 ? Buffer.from([0x80 | codigo, n]) : n < 65536 ? Buffer.alloc(4) : Buffer.alloc(10);
  if (n >= 126) {
    cab[0] = 0x80 | codigo;
    cab[1] = n < 65536 ? 126 : 127;
    if (n < 65536) cab.writeUInt16BE(n, 2);
    else cab.writeBigUInt64BE(BigInt(n), 2);
  }
  return Buffer.concat([cab, datos]);
}

/** Lo más que se acepta en un mensaje del navegador (teclas, ratón y portapapeles). */
const MAX_TRAMA = 16 * 1024 * 1024;

/** Lee los mensajes del navegador, que llegan en trozos. null si no respetan el protocolo. */
export function lectorTramas(): (trozo: Buffer) => { codigo: number; datos: Buffer }[] | null {
  let resto = Buffer.alloc(0);
  return (trozo) => {
    resto = Buffer.concat([resto, trozo]);
    const salen: { codigo: number; datos: Buffer }[] = [];
    while (resto.length >= 2) {
      let n = resto[1]! & 0x7f;
      let i = 2;
      if (!(resto[1]! & 0x80)) return null; // El navegador siempre enmascara.
      if (n === 126) {
        if (resto.length < 4) break;
        n = resto.readUInt16BE(2);
        i = 4;
      } else if (n === 127) {
        if (resto.length < 10) break;
        n = Number(resto.readBigUInt64BE(2));
        i = 10;
      }
      if (n > MAX_TRAMA) return null;
      if (resto.length < i + 4 + n) break;
      const mascara = resto.subarray(i, i + 4);
      const datos = Buffer.from(resto.subarray(i + 4, i + 4 + n));
      for (let k = 0; k < n; k++) datos[k]! ^= mascara[k & 3]!;
      salen.push({ codigo: resto[0]! & 0x0f, datos });
      resto = resto.subarray(i + 4 + n);
    }
    return salen;
  };
}

/** Si un mensaje de la vista es la persona usando el programa: una tecla o un botón apretado, no el ratón de paso (función pura). */
export const esToque = (d: Buffer): boolean =>
  (d[0] === 5 && d.length >= 6 && d[1] !== 0) || (d[0] === 4 && d.length >= 8 && d[1] === 1) || (d[0] === 255 && d.length >= 12 && d[1] === 0 && d[3] === 1);

/** Sirve la vista en un puerto libre de 127.0.0.1. Sólo su propia página puede conectarse: ningún otro sitio web. */
export async function abrirPuente(socketVnc: string, dirWeb = novnc(), alTocar?: (punto?: { x: number; y: number }) => void): Promise<{ puerto: number; cerrar: () => void }> {
  const abiertos = new Set<net.Socket>();
  let puerto = 0;
  const servidor = http.createServer((req, res) => {
    if (req.headers.host !== `127.0.0.1:${puerto}`) return void res.writeHead(403).end();
    const ruta = new URL(req.url ?? "/", "http://x").pathname;
    if (ruta === "/") return void res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(PAGINA);
    if (!/^\/(core|vendor)\/[\w./-]+$/.test(ruta) || ruta.includes("..")) return void res.writeHead(404).end();
    fs.readFile(path.join(dirWeb, ruta)).then(
      (b) => res.writeHead(200, { "content-type": TIPOS[path.extname(ruta)] ?? "application/octet-stream" }).end(b),
      () => res.writeHead(404).end(),
    );
  });
  servidor.on("connection", (s) => {
    abiertos.add(s);
    s.once("close", () => abiertos.delete(s));
  });
  servidor.on("upgrade", (req, cruda) => {
    const s = cruda as net.Socket;
    s.on("error", () => s.destroy());
    const clave = req.headers["sec-websocket-key"];
    if (req.url !== "/ws" || !clave || req.headers.host !== `127.0.0.1:${puerto}` || req.headers.origin !== `http://127.0.0.1:${puerto}`) {
      s.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      return;
    }
    const acepta = createHash("sha1").update(`${clave}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
    s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acepta}\r\n\r\n`);
    s.setNoDelay(true);
    const vnc = net.connect(socketVnc);
    const leer = lectorTramas();
    vnc.on("data", (d) => {
      if (!s.write(trama(d))) vnc.pause();
    });
    s.on("drain", () => vnc.resume());
    vnc.on("error", () => vnc.destroy());
    vnc.once("close", () => s.end(trama(Buffer.alloc(0), 8)));
    s.once("close", () => vnc.destroy());
    s.on("data", (d: Buffer) => {
      const tramas = leer(d);
      if (!tramas) return void s.destroy();
      for (const t of tramas) {
        if (t.codigo === 8) return void s.end(trama(Buffer.alloc(0), 8));
        if (t.codigo === 9) s.write(trama(t.datos, 10));
        else if (t.codigo === 0 || t.codigo === 2) {
          if (esToque(t.datos)) alTocar?.(t.datos[0] === 5 ? { x: t.datos.readUInt16BE(2), y: t.datos.readUInt16BE(4) } : undefined);
          vnc.write(t.datos);
        }
      }
    });
  });
  await new Promise<void>((ok, mal) => {
    servidor.once("error", mal);
    servidor.listen(0, "127.0.0.1", ok);
  });
  puerto = (servidor.address() as net.AddressInfo).port;
  return {
    puerto,
    cerrar: () => {
      servidor.close();
      // Un respiro para que la página reciba el cierre y diga que el programa se cerró.
      setTimeout(() => abiertos.forEach((s) => s.destroy()), 500).unref();
    },
  };
}

// ---- La pantalla completa ----

export interface Pantalla {
  puerto: number;
  numero: number;
  /** El socket privado de la pantalla, para verla y usarla desde el servidor (pantalla-control.ts). */
  socket: string;
  /** Avisa cada vez que la persona usa el programa desde la vista y, con el ratón, dónde. */
  alTocar: (f: (punto?: { x: number; y: number }) => void) => void;
  viva: () => boolean;
  /** Avisa una vez cuando la pantalla se apaga. */
  alCerrar: (f: () => void) => void;
  cerrar: () => void;
}

/** Pantallas :40 a :79, lejos de la de WSLg (:0) y de pruebas a mano. */
const PRIMERA = 40;
const ULTIMA = 79;
/**
 * Más grande que cualquier monitor: algunos programas (Avnac) toman la pantalla con la que arrancan como su tamaño
 * máximo y después no crecen. La página la ajusta al marco apenas se conecta.
 */
const TAMANO_INICIAL = "5120x2160";
/** Si nadie mira el programa en este tiempo se cierra: así no quedan copias olvidadas ocupando memoria. */
const SIN_MIRAR_S = 12 * 60 * 60;

/** Si el número de pantalla quedó para este proceso: dos programas que se abren a la vez pueden pedir el mismo. */
function esSuya(n: number, pid: number | undefined): boolean {
  try {
    return Number(readFileSync(`/tmp/.X${n}-lock`, "utf8")) === pid;
  } catch {
    return false;
  }
}

async function esperarSocket(ruta: string, proc: ChildProcess, n: number): Promise<boolean> {
  for (let i = 0; i < 100 && proc.exitCode === null; i++) {
    if (existsSync(ruta) && esSuya(n, proc.pid)) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}

/** Enciende una pantalla nueva. Las piezas ya tienen que estar (`prepararPiezas`). */
export async function encenderPantalla(): Promise<Pantalla> {
  const dir = mkdtempSync(path.join(os.tmpdir(), "geeper-pantalla-"));
  const socket = path.join(dir, "vnc.sock");
  let x: ChildProcess | null = null;
  let numero = 0;
  for (let n = PRIMERA; n <= ULTIMA && !x; n++) {
    if (existsSync(`/tmp/.X${n}-lock`)) continue;
    const p = spawn(xvnc(), [`:${n}`, "-geometry", TAMANO_INICIAL, "-depth", "24", "-SecurityTypes", "None", "-rfbunixpath", socket, "-rfbunixmode", "0600", "-rfbport", "-1",
      "-nolisten", "tcp", "-AlwaysShared", "-MaxDisconnectionTime", String(SIN_MIRAR_S)], { windowsHide: true, stdio: "ignore", detached: true });
    p.on("error", () => {});
    if (await esperarSocket(socket, p, n)) {
      x = p;
      numero = n;
    } else p.kill();
  }
  if (!x) {
    rmSync(dir, { recursive: true, force: true });
    throw new Error("No se pudo encender la pantalla");
  }
  const xviva = x;
  xviva.unref();
  const ob = spawn(openbox(), ["--config-file", path.join(dirPiezas(), "openbox.xml")], {
    windowsHide: true, stdio: "ignore", detached: true, env: { ...entornoPantalla(process.env, numero), LD_LIBRARY_PATH: bibliotecas(), XDG_DATA_DIRS: `${path.join(dirPiezas(), "usr", "share")}:/usr/share` },
  });
  ob.on("error", () => {});
  ob.unref();
  const toques: ((punto?: { x: number; y: number }) => void)[] = [];
  let puente: Awaited<ReturnType<typeof abrirPuente>>;
  try {
    puente = await abrirPuente(socket, novnc(), (p) => toques.forEach((f) => f(p)));
  } catch (e) {
    xviva.kill();
    throw e;
  }
  const avisos: (() => void)[] = [];
  const apagar = () => xviva.kill();
  process.once("exit", apagar);
  xviva.once("exit", () => {
    process.removeListener("exit", apagar);
    puente.cerrar();
    rmSync(dir, { recursive: true, force: true });
    avisos.forEach((f) => f());
  });
  return { puerto: puente.puerto, numero, socket, alTocar: (f) => void toques.push(f), viva: () => xviva.exitCode === null && xviva.signalCode === null, alCerrar: (f) => void avisos.push(f), cerrar: apagar };
}
