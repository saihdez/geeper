/**
 * Carcasa de escritorio de Geeper (Electron). No tiene lógica propia: arranca los mismos dos procesos
 * que `pnpm run dev:up` (el servidor de Next en modo standalone y el worker) con el Node de Electron
 * (ELECTRON_RUN_AS_NODE), les dice dónde viven los datos y las herramientas de este sistema, y abre una
 * ventana con la web en 127.0.0.1. Ver docs/ESCRITORIO.md.
 *
 * Estructura dentro de la app instalada (resources/app, sin asar: los hijos leen archivos reales):
 *   main.cjs, preparar-db.mjs, worker.mjs, puerta-web.mjs, vigia.mjs, esquema.sql
 *   standalone/            servidor de Next (server.js, .next, public)
 *   node_modules/          dependencias de los hijos (better-sqlite3 para Electron, hyperframes…)
 *   py/, docs/fuentes.json lo que lee el código en tiempo de ejecución
 *   recursos/ffmpeg/       ffmpeg y ffprobe de este sistema (verificados en el empaquetado)
 *   recursos/uv/           uv: crea los Python del estudio («Preparar el estudio», src/lib/estudio.ts)
 *   recursos/whisper/      whisper-cli (Windows: binario oficial; macOS: compilado en el empaquetado)
 */
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { app, BrowserWindow, dialog, Menu, session, shell, type MessageBoxOptions } from "electron";
import { AppImageUpdater, autoUpdater } from "electron-updater";
import { appDeMac, armadaAMano, CADA_CUANTO_MS, canalDe, cuadroListo, cuadroSinNovedad, hayTareasEnMarcha, macReemplazable, paginaActualizando, paqueteLinux, guionPaso, type PasoActualizando } from "./actualizar";
import { ActualizadorMac } from "./actualizar-mac";
import { abrirCarpeta as abrirEnExplorador } from "../src/lib/explorador";
import { abrirParaPersona } from "./navegador";
import { esInicioLogin, pasoLogin } from "./oauth";
import {
  archivoAutostart,
  AvisoArranque,
  coloresBarraTitulo,
  comoRematar,
  concederPermiso,
  entornoHijos,
  esDeGeeper,
  paginaAbriendo,
  permitirReinicio,
  PLAZO_APAGAR_MS,
  plantillaMenu,
  registrar,
  Relanzamiento,
  rotarRegistro,
  textoErrorArranque,
} from "./reglas";

const RAIZ = app.isPackaged ? path.join(process.resourcesPath, "app") : path.join(__dirname, "..", "escritorio-app");
const hijos: { nombre: string; p: ChildProcess }[] = [];
// Ubuntu 23.10+ (AppArmor) prohíbe los espacios de usuario sin permiso y el AppImage no puede traer el ayudante
// setuid del sandbox de Chromium: sin este interruptor la ventana no abre. Sólo se pone ahí: en WSL y en el resto
// de Linux el sandbox funciona, y con --no-sandbox los procesos de pantalla se caían y la ventana quedaba en negro
// (probado en WSLg el 2026-12-09). Sólo carga páginas de Geeper (127.0.0.1); el .deb sí trae el ayudante.
function sandboxBloqueado(): boolean {
  try {
    return fs.readFileSync("/proc/sys/kernel/apparmor_restrict_unprivileged_userns", "utf8").trim() === "1";
  } catch {
    return false;
  }
}
if (process.platform === "linux" && process.env.APPIMAGE && sandboxBloqueado()) app.commandLine.appendSwitch("no-sandbox");

let ventana: BrowserWindow | null = null;
let primeraVentana = true;
let saliendo = false;
/** Los hijos ya se detuvieron: `before-quit` deja cerrar la app. */
let cerrado = false;
let cerrando = false;
let url = "";
/** El servidor ya respondió: la ventana puede cargar Geeper. */
let listo = false;
/** Canal de actualizaciones de esta instalación (null: no se actualiza sola). */
let canal: string | null = null;
/** Versión nueva ya bajada. */
let versionLista: string | null = null;
/**
 * Quien baja e instala la versión nueva: electron-updater en Windows y Linux; en macOS, ActualizadorMac (misma
 * forma), porque el de electron-updater pide una firma de pago.
 */
let actualizador: typeof autoUpdater = autoUpdater;
/** Instalar la versión bajada al salir; `relanzar`: volver a abrir Geeper después. */
let instalarAlSalir: { relanzar: boolean } | null = null;
/** Cómo se instaló en Linux (null en Windows, macOS o si no se sabe). */
const paquete = process.platform === "linux" ? paqueteLinux(process.env.APPIMAGE, leerTipoPaquete()) : null;
/** Falló instalar la versión nueva al salir (p. ej. la persona canceló la contraseña del .deb). */
let falloInstalar = false;
/** Al cerrar Geeper se instala lo bajado. No con el .deb (pide la contraseña) ni con una armada a mano. */
let instalaAlCerrar = paquete !== "deb";
/** macOS: Geeper corre desde la descarga o el .dmg; para actualizarse hay que pasarlo a Aplicaciones. */
let faltaMover = false;
/** Lo que pasa con la versión nueva, para Configuración → Actualizaciones (por el control local). */
let fase: "quieto" | "buscando" | "bajando" | "lista" | "al-dia" | "fallo" = "quieto";
let versionNueva: string | null = null;
let progreso: number | null = null;
let revisado: string | null = null;
/** Control local que usa la web (sólo 127.0.0.1 y con esta clave): su dirección va en GEEPER_CONTROL_URL. */
const CLAVE_CONTROL = randomBytes(24).toString("hex");
let urlControl = "";

function leerTipoPaquete(): string | null {
  try {
    return fs.readFileSync(path.join(process.resourcesPath, "package-type"), "utf8");
  } catch {
    return null; // el AppImage no siempre lo trae
  }
}

const dirLogs = () => path.join(app.getPath("userData"), "logs");
/** Registro de un proceso, con cabecera de fecha y versión. Pasado de ~5 MB se guarda como .1 y empieza otro. */
function log(nombre: string): fs.WriteStream {
  fs.mkdirSync(dirLogs(), { recursive: true });
  const ruta = path.join(dirLogs(), `${nombre}.log`);
  rotarRegistro(ruta);
  const salida = fs.createWriteStream(ruta, { flags: "a" });
  // Un registro que no se puede escribir (disco lleno, permisos) no debe tumbar la app.
  salida.on("error", (e) => console.error(`registro ${nombre}: ${e.message}`));
  salida.write(`\n--- ${new Date().toISOString()} ${app.getVersion()} ---\n`);
  return salida;
}


/** Entorno de los hijos: dónde viven las cosas en este sistema (escritorio/reglas.ts, entornoHijos). */
function entorno(puerto: number): NodeJS.ProcessEnv {
  const env = entornoHijos(
    { raiz: RAIZ, documentos: app.getPath("documents"), appData: app.getPath("userData"), localAppData: process.env.LOCALAPPDATA, plataforma: process.platform, puerto },
    process.env,
  );
  return urlControl ? { ...env, GEEPER_CONTROL_URL: urlControl, GEEPER_CONTROL_CLAVE: CLAVE_CONTROL } : env;
}

/** Estado de las actualizaciones de la app, como lo lee Configuración. */
function estadoActualizacion() {
  return { version: app.getVersion(), sePuede: !!canal, fase, nueva: versionNueva ?? versionLista, progreso, revisado, mover: faltaMover, pideClave: paquete === "deb" };
}

// ---------- Abrirse al encender la computadora (Sistema → Computadoras) ----------

const AL_ENCENDER = "--al-encender";
const archivoInicioLinux = () => path.join(process.env.XDG_CONFIG_HOME || path.join(app.getPath("home"), ".config"), "autostart", "geeper.desktop");
const seAbreSolo = (): boolean => (process.platform === "linux" ? fs.existsSync(archivoInicioLinux()) : app.getLoginItemSettings({ args: [AL_ENCENDER] }).openAtLogin);

function abrirseSolo(si: boolean): void {
  if (process.platform !== "linux") return app.setLoginItemSettings({ openAtLogin: si, args: [AL_ENCENDER] });
  const archivo = archivoInicioLinux();
  if (!si) return fs.rmSync(archivo, { force: true });
  fs.mkdirSync(path.dirname(archivo), { recursive: true });
  // El AppImage corre desde una carpeta que cambia cada vez: APPIMAGE dice dónde está de verdad.
  fs.writeFileSync(archivo, archivoAutostart(process.env.APPIMAGE || process.execPath, AL_ENCENDER));
}

/** La abrió el sistema, no la persona: no se le pone delante. */
const abiertaPorElSistema = () => process.argv.includes(AL_ENCENDER) || (process.platform === "darwin" && app.getLoginItemSettings().wasOpenedAtLogin);

/**
 * Control local para la web (Configuración → Actualizaciones): GET /actualizacion, POST /actualizacion/buscar,
 * POST /actualizacion/instalar y POST /actualizacion/mover (macOS). Escucha sólo en 127.0.0.1, en un puerto libre, y pide la clave de este arranque.
 */
function abrirControl(): Promise<void> {
  const clave = Buffer.from(CLAVE_CONTROL);
  const servidor = http.createServer((req, res) => {
    const dada = Buffer.from(String(req.headers["x-geeper-clave"] ?? ""));
    const responder = (codigo: number, cuerpo: unknown) => {
      res.writeHead(codigo, { "content-type": "application/json" });
      res.end(JSON.stringify(cuerpo));
    };
    if (dada.length !== clave.length || !timingSafeEqual(dada, clave)) return responder(403, { error: "clave" });
    const ruta = (req.url ?? "").split("?")[0];
    if (req.method === "GET" && ruta === "/actualizacion") return responder(200, estadoActualizacion());
    if (req.method === "POST" && ruta === "/actualizacion/buscar") {
      if (canal && !versionLista && fase !== "buscando" && fase !== "bajando") {
        fase = "buscando";
        actualizador.checkForUpdates().catch(() => (fase = "fallo"));
      }
      return responder(200, estadoActualizacion());
    }
    if (req.method === "POST" && ruta === "/actualizacion/instalar") {
      if (!versionLista) return responder(409, { error: "Todavía no hay una versión nueva lista." });
      responder(200, { ...estadoActualizacion(), reiniciando: true });
      instalarAlSalir = { relanzar: true };
      setTimeout(() => app.quit(), 300);
      return;
    }
    if (req.method === "POST" && ruta === "/actualizacion/mover") {
      if (!faltaMover) return responder(409, { error: "Geeper ya está en Aplicaciones." });
      try {
        // Si sale bien, macOS cierra esta copia y abre la de Aplicaciones, que busca la versión nueva al abrir.
        if (!app.moveToApplicationsFolder()) return responder(409, { error: "No se pasó Geeper a Aplicaciones. Arrástralo tú a esa carpeta y ábrelo desde ahí." });
      } catch (e) {
        console.error(e);
        return responder(500, { error: "No se pudo pasar Geeper a Aplicaciones. Arrástralo tú a esa carpeta y ábrelo desde ahí." });
      }
      return responder(200, { ...estadoActualizacion(), reiniciando: true });
    }
    if (ruta === "/inicio" && req.method === "GET") return responder(200, { puesto: app.isPackaged ? seAbreSolo() : null });
    if ((ruta === "/inicio/si" || ruta === "/inicio/no") && req.method === "POST") {
      if (!app.isPackaged) return responder(200, { puesto: null });
      try {
        abrirseSolo(ruta === "/inicio/si");
      } catch (e) {
        console.error(e);
        return responder(500, { error: "No se pudo cambiar si Geeper se abre al encender la computadora." });
      }
      return responder(200, { puesto: seAbreSolo() });
    }
    responder(404, { error: "no existe" });
  });
  return new Promise((ok) => {
    servidor.once("error", () => ok());
    servidor.listen(0, "127.0.0.1", () => {
      const dir = servidor.address();
      if (dir && typeof dir === "object") urlControl = `http://127.0.0.1:${dir.port}`;
      ok();
    });
  });
}

function lanzar(nombre: string, script: string, env: NodeJS.ProcessEnv, cwd = RAIZ): ChildProcess {
  // Por vigia.mjs, con la entrada estándar abierta: al cerrarla (salir de Geeper, o si la carcasa se cae)
  // el proceso se apaga en orden, también en Windows (ESC-11).
  const p = spawn(process.execPath, [path.join(RAIZ, "vigia.mjs"), script], { cwd, env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  p.stdin?.on("error", () => {
    /* el proceso ya terminó */
  });
  registrar(p, log(nombre));
  p.on("exit", () => {
    if (saliendo || nombre === "puerta") return;
    if (nombre === "worker") {
      // Como dev-up: si el worker muere solo, se vuelve a lanzar (al arrancar marca lo interrumpido),
      // hasta 5 veces en 10 min. Si sigue cayendo, se avisa en vez de relanzarlo sin fin.
      if (!permitirReinicio(reiniciosWorker, Date.now())) {
        avisarWorkerCaido();
        return;
      }
      // Uno solo a la vez; detenerHijos() lo cancela (ESC-13: si no, al «Volver a intentar» quedaban dos).
      relanzoWorker.programar(() => {
        if (saliendo) return;
        const nuevo = lanzar(nombre, script, env, cwd);
        const i = hijos.findIndex((h) => h.nombre === nombre);
        if (i >= 0) hijos[i] = { nombre, p: nuevo };
        else hijos.push({ nombre, p: nuevo });
      }, 3000);
    } else if (listo) {
      // El servidor se cerró con la app abierta. Si cae al arrancar, lo atiende el cuadro de arrancar().
      void preguntarTrasError("Geeper se detuvo", "Geeper dejó de funcionar de repente.", "Volver a abrir").then((que) => {
        if (que === "reintentar") app.relaunch();
        app.quit();
      });
    }
  });
  return p;
}

/** Con rustyfiles si está instalado; si nada arranca, lo que use el sistema. */
const abrirCarpeta = (dir: string): Promise<unknown> => abrirEnExplorador(dir).catch(() => shell.openPath(dir));

const reiniciosWorker: number[] = [];
const relanzoWorker = new Relanzamiento();

/** El worker cayó 5 veces en 10 min: la web sigue abierta, pero los trabajos no avanzan. */
function avisarWorkerCaido(): void {
  const opciones = {
    type: "warning" as const,
    title: "Geeper no puede procesar trabajos",
    message: "Geeper no puede procesar trabajos.",
    detail: "Ciérralo y vuelve a abrirlo. Si vuelve a pasar, abre la carpeta de registros y mándasela a quien te ayuda.",
    buttons: ["Abrir la carpeta de registros", "Entendido"],
    defaultId: 1,
    cancelId: 1,
  };
  const r = ventana ? dialog.showMessageBox(ventana, opciones) : dialog.showMessageBox(opciones);
  void r.then(({ response }) => {
    if (response === 0) void abrirCarpeta(dirLogs());
  });
}

/**
 * Puerto en 127.0.0.1 (nunca expuesto a la red). Se prefiere 3300: es el que tienen registrado las apps
 * de OAuth de las redes (http://localhost:3300/api/cuentas/callback/<red>). Si está ocupado, uno libre.
 */
function puertoLibre(preferido = 3300): Promise<number> {
  const probar = (p: number) =>
    new Promise<number>((ok, mal) => {
      const s = net.createServer();
      s.unref();
      s.on("error", mal);
      s.listen(p, "127.0.0.1", () => {
        const a = s.address();
        s.close(() => (typeof a === "object" && a ? ok(a.port) : mal(new Error("sin puerto"))));
      });
    });
  return probar(preferido).catch(() => probar(0));
}

async function esperarServidor(u: string, ms = 60_000): Promise<void> {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    const web = hijos.find((h) => h.nombre === "web")?.p;
    if (web && web.exitCode !== null) throw new AvisoArranque("Geeper se cerró mientras arrancaba.");
    try {
      // Con tope: un pedido colgado no debe comerse el minuto de espera.
      const r = await fetch(`${u}/api/media`, { signal: AbortSignal.timeout(2000) });
      if (r.ok) return;
    } catch {
      /* todavía no */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new AvisoArranque("Geeper tardó demasiado en arrancar.");
}

function correrHasta(script: string, env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((ok, mal) => {
    const p = spawn(process.execPath, [script], { cwd: RAIZ, env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    registrar(p, log("preparar-db"));
    p.on("exit", (c) => (c === 0 ? ok() : mal(new AvisoArranque("No se pudo preparar la base de datos de Geeper."))));
  });
}

async function arrancar(): Promise<void> {
  const puerto = await puertoLibre();
  url = `http://127.0.0.1:${puerto}`;
  // Otro programa (o un Geeper viejo) tiene el 3300: se usa otro, y queda anotado para quien ayude.
  if (puerto !== 3300) {
    fs.mkdirSync(dirLogs(), { recursive: true });
    fs.appendFileSync(path.join(dirLogs(), "web.log"), `\n--- ${new Date().toISOString()} el puerto 3300 estaba ocupado; se usa el ${puerto} ---\n`);
  }
  const env = entorno(puerto);
  // Crea o pone al día las tablas antes de que los dos procesos abran la base.
  await correrHasta(path.join(RAIZ, "preparar-db.mjs"), env);
  hijos.push({ nombre: "web", p: lanzar("web", path.join(RAIZ, "standalone", "server.js"), env, path.join(RAIZ, "standalone")) });
  hijos.push({ nombre: "worker", p: lanzar("worker", path.join(RAIZ, "worker.mjs"), env) });
  // La puerta para Geeper en la web (docs/WEB.md): si no puede abrir, la app sigue igual.
  hijos.push({ nombre: "puerta", p: lanzar("puerta", path.join(RAIZ, "puerta-web.mjs"), env) });
  await esperarServidor(url);
}

/** Un enlace que sale de Geeper: a Zen si está; si no, al navegador del sistema (navegador.ts). */
const abrirAfuera = (destino: string) => abrirParaPersona(url, destino, (u) => void shell.openExternal(u), { casa: app.getPath("home") });

function crearVentana(): void {
  ventana = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 900,
    minHeight: 600,
    title: "Geeper",
    backgroundColor: "#0b0d12",
    show: false,
    // En Windows y Linux, Geeper dibuja su propia barra de título con el color del tema (la franja de arriba);
    // en Linux, además, evita la barra de WSLg, que cerraba la ventana al maximizar.
    ...(process.platform === "darwin" ? {} : { titleBarStyle: "hidden" as const, titleBarOverlay: coloresBarraTitulo(null), autoHideMenuBar: true }),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  const discreta = primeraVentana && abiertaPorElSistema();
  primeraVentana = false;
  ventana.once("ready-to-show", () => (discreta ? ventana?.minimize() : ventana?.show()));
  // La página avisa su color con <meta name="theme-color"> (src/components/tema.tsx): los botones lo siguen.
  ventana.webContents.on("did-change-theme-color", (_e, color) => {
    if (process.platform !== "darwin") ventana?.setTitleBarOverlay(coloresBarraTitulo(color));
  });
  // Lo que sale de Geeper (GitHub, redes, «en otra pestaña») se abre en Zen o en el navegador del sistema; la tele, en su propia ventana.
  ventana.webContents.setWindowOpenHandler(({ url: destino }) => {
    if (esDeGeeper(url, destino) && new URL(destino).pathname === "/tv/tele") {
      return { action: "allow", overrideBrowserWindowOptions: { useContentSize: true, minWidth: 480, minHeight: 340, backgroundColor: "#000000", autoHideMenuBar: true } };
    }
    if (esDeGeeper(url, destino) && !destino.includes("/craft/")) return { action: "allow" };
    abrirAfuera(destino);
    return { action: "deny" };
  });
  ventana.webContents.on("will-navigate", (e, destino) => {
    // «Conectar» una cuenta: el inicio de sesión de la red va en su propia ventana (ver abrirLogin).
    if (esInicioLogin(url, destino)) {
      e.preventDefault();
      abrirLogin(destino);
      return;
    }
    if (!esDeGeeper(url, destino)) {
      e.preventDefault();
      abrirAfuera(destino);
    }
  });
  // Mientras arranca el servidor, «Abriendo Geeper…»; al responder se carga la dirección (mostrarGeeper).
  void ventana.loadURL(url && listo ? url : paginaAbriendo());
  ventana.on("closed", () => (ventana = null));
}

/** El servidor ya responde: la ventana pasa de «Abriendo Geeper…» a Geeper. */
function mostrarGeeper(): void {
  listo = true;
  if (!ventana) crearVentana();
  else void ventana.loadURL(url);
}

/**
 * Inicio de sesión con una red (YouTube, TikTok, Meta) en una ventana de Geeper, con la misma sesión de
 * cookies que la principal: ahí vive la cookie firmada con el state y el verifier de PKCE que se validan
 * al volver. Si se abriera en el navegador del sistema, la vuelta llegaría sin esa cookie y fallaría.
 *
 * La red vuelve al redirect URI registrado (http://localhost:3300/…), pero la app corre en 127.0.0.1 y
 * quizá en otro puerto: esa vuelta se lleva a la dirección real de Geeper, con la misma ruta y parámetros.
 * Cuando Geeper termina y manda a /cuentas, la ventana se cierra y la principal muestra el resultado.
 */
function abrirLogin(inicio: string): void {
  const login = new BrowserWindow({
    parent: ventana ?? undefined,
    width: 560,
    height: 760,
    title: "Conectar cuenta",
    backgroundColor: "#ffffff",
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  const guiar = (e: { preventDefault: () => void }, destino: string) => {
    const paso = pasoLogin(url, destino);
    if (paso.tipo === "seguir") return;
    e.preventDefault();
    if (paso.tipo === "llevar") void login.loadURL(paso.a);
    else if (paso.tipo === "terminar") {
      void ventana?.loadURL(paso.a);
      login.close();
    }
  };
  login.webContents.on("will-navigate", guiar);
  login.webContents.on("will-redirect", guiar);
  login.webContents.setWindowOpenHandler(({ url: destino }) => {
    // Enlaces de ayuda o privacidad de la red: al navegador.
    if (destino.startsWith("https://")) abrirAfuera(destino);
    return { action: "deny" };
  });
  void login.loadURL(inicio);
}

function cuadro(opciones: MessageBoxOptions) {
  return ventana && !ventana.isDestroyed() ? dialog.showMessageBox(ventana, opciones) : dialog.showMessageBox(opciones);
}

/**
 * Actualizaciones sin reinstalar (escritorio/actualizar.ts): mira el canal al abrir y cada pocas horas, baja
 * la versión nueva en segundo plano; la interfaz avisa con «Actualizar» y, si no se toca, se instala al cerrar.
 * Los builds de GitHub traen canal.
 */
function prepararActualizaciones(): void {
  if (!app.isPackaged) return;
  if (paquete === "appimage") actualizador = new AppImageUpdater();
  try {
    const pkg: unknown = JSON.parse(fs.readFileSync(path.join(RAIZ, "package.json"), "utf8"));
    canal = canalDe(pkg, process.platform, paquete);
    if (armadaAMano(pkg)) instalaAlCerrar = false;
  } catch {
    canal = null;
  }
  // En macOS la app tiene que poder cambiarse: no si se abrió desde la descarga o desde el .dmg.
  const appMac = process.platform === "darwin" ? appDeMac(process.execPath) : null;
  if (canal && process.platform === "darwin" && !macReemplazable(appMac)) {
    faltaMover = true;
    canal = null;
  }
  if (!canal) return;
  const registro = log("actualizaciones");
  const anotar = (m: unknown) => registro.write(`${new Date().toISOString()} ${m instanceof Error ? m.message : String(m)}\n`);
  if (process.platform === "darwin" && appMac) {
    // Misma forma que electron-updater (escritorio/actualizar-mac.ts): el resto de este archivo no cambia.
    actualizador = new ActualizadorMac({ version: app.getVersion(), app: appMac, temporal: app.getPath("temp"), arch: process.arch, anotar }) as unknown as typeof autoUpdater;
  }
  actualizador.logger = { info: anotar, warn: anotar, error: anotar };
  actualizador.setFeedURL({ provider: "generic", url: canal });
  actualizador.autoDownload = true;
  // Bajar sólo los pedazos que cambiaron pide varios rangos en un pedido, y GitHub responde 501: se baja entero.
  actualizador.disableDifferentialDownload = true;
  actualizador.disableWebInstaller = true;
  // Se instala en before-quit, después de apagar el servidor y el worker en orden (no con el «quit» de Electron).
  actualizador.autoInstallOnAppQuit = false;
  actualizador.on("error", (e) => {
    anotar(e);
    if (cerrado) {
      falloInstalar = true;
      return;
    }
    if (fase === "buscando" || fase === "bajando") fase = "fallo";
    // Puede ser que la versión nueva se esté publicando justo ahora: se vuelve a mirar en 10 minutos.
    setTimeout(() => mirar(), 10 * 60_000).unref?.();
  });
  actualizador.on("checking-for-update", () => (fase = "buscando"));
  actualizador.on("update-available", (info) => {
    fase = "bajando";
    versionNueva = info.version;
    progreso = 0;
  });
  actualizador.on("update-not-available", () => {
    fase = "al-dia";
    revisado = new Date().toISOString();
  });
  actualizador.on("download-progress", (p) => (progreso = Math.round(p.percent)));
  actualizador.on("update-downloaded", (info) => {
    fase = "lista";
    progreso = 100;
    revisado = new Date().toISOString();
    versionLista = info.version;
    if (instalaAlCerrar) instalarAlSalir ??= { relanzar: false };
  });
  const mirar = () => {
    if (!versionLista) actualizador.checkForUpdates().catch(anotar);
  };
  mirar();
  setInterval(mirar, CADA_CUANTO_MS);
}

let aviso: BrowserWindow | null = null;

/** Ventanita con la barra de «Reiniciar y actualizar» (paginaActualizando); avanza con avanzarAviso. */
function mostrarActualizando(): void {
  try {
    aviso = new BrowserWindow({
      width: 460, height: 170, resizable: false, minimizable: false, maximizable: false, frame: false,
      alwaysOnTop: true, backgroundColor: "#141414", show: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    aviso.once("ready-to-show", () => aviso?.show());
    void aviso.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(paginaActualizando(versionLista))}`);
    ventana?.hide();
  } catch (e) {
    console.error(e);
    aviso = null;
  }
}

/** Pasa la barra a la etapa siguiente y espera a que se vea antes de seguir. */
async function avanzarAviso(paso: PasoActualizando, esperaMs = 600): Promise<void> {
  if (!aviso || aviso.isDestroyed()) return;
  try {
    await aviso.webContents.executeJavaScript(guionPaso(paso));
    await new Promise((r) => setTimeout(r, esperaMs));
  } catch {
    /* la barra es sólo para mirar: si falla, la actualización sigue */
  }
}

/** Desde el menú, con la versión nueva ya bajada: reiniciar ya o dejarla para después. */
async function avisarLista(version: string): Promise<void> {
  let enMarcha = true;
  try {
    const r = await fetch(`${url}/api/trabajos/activos`, { signal: AbortSignal.timeout(3000) });
    enMarcha = hayTareasEnMarcha(r.ok ? await r.json() : null);
  } catch {
    /* ante la duda, se recomienda esperar */
  }
  const { response } = await cuadro(cuadroListo(version, enMarcha, instalaAlCerrar));
  if (response === 0) {
    instalarAlSalir = { relanzar: true };
    app.quit();
  }
}

/** «Buscar actualizaciones» del menú Ayuda. */
async function buscarActualizaciones(): Promise<void> {
  if (!canal) return void cuadro(cuadroSinNovedad("sin-canal", app.getVersion()));
  if (versionLista) return avisarLista(versionLista);
  try {
    const r = await actualizador.checkForUpdates();
    // Si hay una, ya se está bajando: al terminar, la interfaz muestra el aviso flotante.
    if (r?.isUpdateAvailable) {
      void cuadro({ type: "info", title: "Actualizaciones", message: `Bajando la versión nueva (${r.updateInfo.version}).`, detail: "Te aviso cuando esté lista. Puedes seguir trabajando.", buttons: ["Entendido"], noLink: true });
    } else void cuadro(cuadroSinNovedad("al-dia", app.getVersion()));
  } catch {
    void cuadro(cuadroSinNovedad("fallo", app.getVersion()));
  }
}

function menu(): void {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate(
      plantillaMenu(process.platform === "darwin", {
        abrirProyectos: () => void abrirCarpeta(path.join(app.getPath("documents"), "Geeper")),
        abrirRegistros: () => void abrirCarpeta(dirLogs()),
        herramientasDesarrollo: () => ventana?.webContents.toggleDevTools(),
        buscarActualizaciones: process.platform === "win32" || process.platform === "darwin" || paquete ? () => void buscarActualizaciones() : undefined,
      }),
    ),
  );
}

/**
 * Cuadro de error con botones, en vez de una ruta que hay que buscar a mano. «Abrir la carpeta de
 * registros» no cierra el cuadro: lo vuelve a mostrar para que la persona elija qué hacer después.
 */
async function preguntarTrasError(titulo: string, detalle: string, reintentar: string): Promise<"reintentar" | "cerrar"> {
  for (;;) {
    const opciones = {
      type: "error" as const,
      title: titulo,
      message: titulo,
      detail: `${detalle}\n\nSi vuelve a pasar, abre la carpeta de registros y mándasela a quien te ayuda.`,
      buttons: [reintentar, "Abrir la carpeta de registros", "Cerrar"],
      defaultId: 0,
      cancelId: 2,
      noLink: true,
    };
    const { response } = ventana && !ventana.isDestroyed() ? await dialog.showMessageBox(ventana, opciones) : await dialog.showMessageBox(opciones);
    if (response === 0) return "reintentar";
    if (response === 2) return "cerrar";
    await abrirCarpeta(dirLogs());
  }
}

/**
 * Detiene el servidor y el worker y espera a que salgan (hasta 14 s: el worker se toma hasta 12 s, ver
 * PLAZO_APAGAR_MS). Se les cierra la entrada estándar (vigia.mjs lo toma como Ctrl+C: el worker marca lo
 * que corría como interrumpido y suelta la GPU); al que no salió a tiempo se lo remata, con sus hijos en
 * Windows.
 */
async function detenerHijos(): Promise<void> {
  relanzoWorker.cancelar();
  const vivos = hijos.splice(0).filter((h) => h.p.exitCode === null && h.p.signalCode === null);
  await Promise.all(
    vivos.map(
      (h) =>
        new Promise<void>((ok) => {
          const tope = setTimeout(() => {
            const r = comoRematar(process.platform, h.p.pid);
            if (r && "comando" in r) spawn(r.comando, r.args, { stdio: "ignore", windowsHide: true }).on("error", () => h.p.kill());
            else if (r) h.p.kill(r.senal);
            ok();
          }, PLAZO_APAGAR_MS);
          h.p.once("exit", () => {
            clearTimeout(tope);
            ok();
          });
          h.p.stdin?.end();
        }),
    ),
  );
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (ventana) {
      if (ventana.isMinimized()) ventana.restore();
      ventana.focus();
    }
  });
  // Ninguna ventana puede meter un <webview> (otra web con más poderes dentro de Geeper) (SEG-07).
  app.on("web-contents-created", (_e, wc) => {
    wc.on("will-attach-webview", (ev) => ev.preventDefault());
  });
  app.whenReady().then(async () => {
    // Electron concede por defecto todo permiso que una página pida: sólo los que usan Geeper y las apps
    // Craft, y sólo a sus páginas (SEG-07). Las ventanas de inicio de sesión de las redes no reciben ninguno.
    session.defaultSession.setPermissionRequestHandler((wc, permiso, responder, detalles) =>
      responder(concederPermiso(url, permiso, detalles.requestingUrl || wc.getURL())),
    );
    session.defaultSession.setPermissionCheckHandler((_wc, permiso, desde) => concederPermiso(url, permiso, desde));
    menu();
    // La ventana sale ya, con «Abriendo Geeper…»: el arranque puede tardar varios segundos.
    crearVentana();
    await abrirControl();
    for (;;) {
      try {
        await arrancar();
        mostrarGeeper();
        prepararActualizaciones();
        return;
      } catch (e) {
        // El detalle técnico, al registro; en el cuadro, sólo un texto pensado para la persona (ESC-13).
        console.error(e);
        log("carcasa").end(`No pudo abrir: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
        saliendo = true; // que los procesos que se detienen ahora no avisen ni se relancen
        await detenerHijos();
        saliendo = false;
        reiniciosWorker.length = 0;
        const que = await preguntarTrasError("Geeper no pudo abrir", textoErrorArranque(e), "Volver a intentar");
        if (que === "cerrar") {
          app.quit();
          return;
        }
      }
    }
  });
  app.on("activate", () => {
    if (!ventana && listo) crearVentana();
  });
  app.on("window-all-closed", () => app.quit());
  // Antes de cerrar se espera a que el servidor y el worker terminen (ESC-11): cerrar sin esperar dejaba
  // el worker cortado en seco en Windows y los trabajos «corriendo» hasta 90 s al volver a abrir.
  app.on("before-quit", (e) => {
    if (cerrado) return;
    e.preventDefault();
    if (cerrando) return;
    cerrando = true;
    saliendo = true;
    if (instalarAlSalir?.relanzar) mostrarActualizando();
    void detenerHijos().finally(async () => {
      cerrado = true;
      if (instalarAlSalir) {
        if (instalarAlSalir.relanzar) await avanzarAviso(process.platform === "win32" ? "instalandoWindows" : "instalando");
        // Con «Reiniciar y actualizar» el instalador de Windows muestra su barra de progreso y vuelve a abrir
        // Geeper; al cerrar sin más, corre en silencio. Si no llegara a cerrar la app, se cierra igual a los 10 s.
        try {
          // La ventanita va siempre encima: taparía la que pide la contraseña.
          if (paquete === "deb" && aviso && !aviso.isDestroyed()) aviso.setAlwaysOnTop(false);
          actualizador.quitAndInstall(!instalarAlSalir.relanzar, instalarAlSalir.relanzar);
          // En Linux el cambio ya se hizo (AppImage); en Mac lo termina un script en un segundo; en Windows sigue
          // la barra del instalador.
          if (instalarAlSalir.relanzar && process.platform !== "win32") await avanzarAviso("abriendo", 900);
          // En Linux instalar es inmediato: si no se pudo, se vuelve a abrir la versión de siempre.
          if (process.platform === "linux" && falloInstalar) {
            if (instalarAlSalir.relanzar) app.relaunch(process.env.APPIMAGE ? { execPath: process.env.APPIMAGE } : undefined);
            app.exit(0);
            return;
          }
          // En macOS el cambio lo hace un script que espera a que la app termine: se cierra ya.
          if (process.platform === "darwin") app.exit(0);
        } catch (e) {
          console.error(e);
        }
        setTimeout(() => app.exit(0), 10_000);
        return;
      }
      app.exit(0);
    });
  });
}
