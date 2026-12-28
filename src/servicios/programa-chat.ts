/**
 * «Abrir X con asistente»: abre el programa de escritorio de una app Craft con su canal de control y, por cada
 * pedido, corre Claude Code o Codex (la suscripción de Claude o de ChatGPT de la persona) con sólo las
 * herramientas MCP de esa app abierta y, si está dentro de Geeper, viendo y usando su pantalla (pantalla-control.ts).
 * No tiene acceso a la computadora: ni terminal ni archivos fuera de la carpeta de programas.
 */
import { sinLecturasDeCache, tokensDeResultado } from "./shady/tokens";
import { anotarUso } from "./uso-modelos";
import { programaInstalado } from "@/lib/instalar-programa";
import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { versionesClaude } from "./claude-version";
import { APPS_CRAFT, type AppCraft } from "@/lib/craft-web";
import { otrasOpciones } from "@/lib/conocimiento";
import { guiaDe } from "@/lib/craft-wiki";
import { abrirEscritorio, cliEscritorio, ESCRITORIO_CRAFT, programa, versionEscritorio } from "@/lib/craft-escritorio";
import { argModeloCodex, entornoCodex, leerEventoCodex, rutaCodex, sinHerramientasCodex } from "./chatgpt-texto";
import { entornoDeCuenta, leerLista, ordenDeUso, TERMINAL, type TipoCuenta } from "./cuentas-lista";

/** La cuenta que se usa primero (src/servicios/cuentas-lista.ts): la conversación sigue en ella. */
const cuentaPrimera = (tipo: TipoCuenta) => entornoDeCuenta(tipo, ordenDeUso(leerLista()[tipo])[0] ?? TERMINAL);
import { argsApp, argsChat, argsChatCodex, argsMcp, CLAVE_PANTALLA, type Control, controlDe, instrucciones, mcpCodex, pantallaCodex } from "@/lib/programa-chat-texto";
import { type EventoShady, leerEventoClaude } from "./shady/texto";
import { correr } from "@/lib/proceso";
import { dirDatos, ESTUDIO } from "@/lib/rutas";
import { buscarPrograma } from "@/lib/programa-windows";
import { ControlPantalla, type EventoPantalla, servirControl } from "@/lib/pantalla-control";
import { type Donde, integradaAbierta, lanzarIntegrado, motivoSinIntegrar, pantallaDe } from "@/lib/ventana-integrada";

/**
 * Las apps que se pueden abrir con asistente. Fuera: Craft Anything (un taller con su propia IA). Las nocturnas y las
 * compiladas no publican el `<app>-cli` con el servidor de herramientas: el asistente las usa mirando su pantalla.
 */
export const appConChat = (app: string): AppCraft | null =>
  app === "craft-anything" ? null : (APPS_CRAFT.find((a) => a.app === app) ?? null);

/** La carpeta donde el asistente puede leer y guardar. */
export const carpetaProgramas = () => path.join(dirDatos(), "programas");

/** El Claude Code de la persona; una app abierta desde el menú no hereda el PATH de su terminal. */
export function rutaClaude(env = process.env, home = os.homedir()): string | null {
  const nvm = path.join(home, ".nvm", "versions", "node");
  const candidatos = [
    env.GEEPER_CLAUDE,
    buscarPrograma("claude", env, home),
    path.join(home, ".local", "bin", "claude"),
    ...(existsSync(nvm) ? readdirSync(nvm).sort().reverse().map((v) => path.join(nvm, v, "bin", "claude")) : []),
    ...(env.PATH ?? "").split(path.delimiter).map((d) => path.join(d, "claude")),
    programaInstalado("claude"),
  ];
  return candidatos.find((c): c is string => !!c && existsSync(c)) ?? null;
}

interface Abierto {
  /** null mientras el programa espera que se abra su vista dentro de Geeper. */
  proceso: ChildProcess | null;
  config: string;
  /** El servidor MCP del programa, para Codex (que no lee el mcp.json); null si sólo se usa mirando su pantalla. */
  mcp: { comando: string; args: string[] } | null;
  /** Ver y usar su pantalla; null si está en su propia ventana. */
  pantalla: { control: ControlPantalla; url: string; clave: string } | null;
  error: string;
  /** Puerto de la vista dentro de Geeper, o null si está en su propia ventana. */
  vista: number | null;
}
const g = globalThis as unknown as { __programasAbiertos?: Map<string, Abierto> };
const abiertos = (g.__programasAbiertos ??= new Map<string, Abierto>());

export function estaAbierto(app: string): boolean {
  const a = abiertos.get(app);
  if (!a) return false;
  return a.proceso ? a.proceso.exitCode === null : integradaAbierta(app) !== null;
}

/** Si el programa del asistente se ve dentro de Geeper, el puerto de su vista. */
export const vistaAbierta = (app: string) => (estaAbierto(app) ? (abiertos.get(app)?.vista ?? null) : null);

const puertoLibre = () =>
  new Promise<number>((ok, mal) => {
    const s = net.createServer().on("error", mal);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => ok(port));
    });
  });

/** Cómo se controla: lo dice `mcp --help`; algunos (GridCraft) sólo lo dicen en la ayuda general. */
async function controlDeApp(app: string): Promise<Control | null> {
  for (const args of [["mcp", "--help"], ["--help"]]) {
    const r = await correr(cliEscritorio(app), args, { permitirFallo: true, timeout: 20_000 });
    const c = controlDe(`${r.stdout}\n${r.stderr}`);
    if (c) return c;
  }
  return null;
}

/** Le da a la IA ojos y manos en el programa que está dentro de Geeper; se apagan con su pantalla. */
async function conectarPantalla(app: string): Promise<Abierto["pantalla"]> {
  const p = pantallaDe(app);
  if (!p) return null;
  const control = new ControlPantalla(p.socket);
  const { url, clave, cerrar } = await servirControl(control);
  p.alTocar(() => control.tocado());
  p.alCerrar(() => {
    control.cerrar();
    cerrar();
  });
  return { control, url, clave };
}

function guardarConfig(a: Abierto) {
  const servidores = {
    ...(a.mcp ? { programa: { command: a.mcp.comando, args: a.mcp.args } } : {}),
    ...(a.pantalla ? { pantalla: { type: "http", url: a.pantalla.url, headers: { Authorization: `Bearer ${a.pantalla.clave}` } } } : {}),
  };
  writeFileSync(a.config, JSON.stringify({ mcpServers: servidores }), { mode: 0o600 });
}

/** El asistente sólo mira y usa la pantalla: la app no trae canal de control, o ya estaba abierta y cerrarla perdería lo hecho. */
async function abrirMirando(a: AppCraft, donde: Donde, config: string): Promise<void> {
  if (donde === "ventana" || motivoSinIntegrar()) throw new Error(`Para usar el asistente, abre ${a.nombre} dentro de Geeper.`);
  const r = await abrirEscritorio(a, "dentro");
  if (r.donde !== "dentro") throw new Error(`Para usar el asistente, abre ${a.nombre} dentro de Geeper.`);
  const abierto: Abierto = { proceso: null, config, mcp: null, pantalla: await conectarPantalla(a.app), error: "", vista: r.puerto };
  guardarConfig(abierto);
  abiertos.set(a.app, abierto);
}

/** Abre la app con control (o deja la que ya está abierta). */
export async function abrirConControl(a: AppCraft, donde: Donde = "dentro"): Promise<void> {
  if (!ESCRITORIO_CRAFT || !(await versionEscritorio(a.app))) throw new Error(`${a.nombre} todavía no está instalada.`);
  if (estaAbierto(a.app)) return;
  const carpeta = carpetaProgramas();
  const privado = path.join(ESTUDIO, "asistente-programas", a.app);
  mkdirSync(carpeta, { recursive: true });
  mkdirSync(privado, { recursive: true, mode: 0o700 });
  const clave = path.join(privado, "clave");
  writeFileSync(clave, randomBytes(32).toString("hex"), { mode: 0o600 });
  const config = path.join(privado, "mcp.json");
  const control = a.nocturna || a.compilar || (donde === "dentro" && integradaAbierta(a.app) !== null) ? null : await controlDeApp(a.app);
  if (!control) return abrirMirando(a, donde, config);
  const puerto = await puertoLibre();
  const mcp = { comando: cliEscritorio(a.app), args: argsMcp(control, puerto, { clave, carpeta }) };
  const lanzar = (env: NodeJS.ProcessEnv) =>
    spawn(programa(a.app), argsApp(control, puerto, { clave, carpeta }), { cwd: carpeta, env, detached: true, stdio: ["ignore", "ignore", "pipe"], windowsHide: false });
  const abierto: Abierto = { proceso: null, config, mcp, pantalla: null, error: "", vista: null };
  const vigilar = (proceso: ChildProcess) => {
    abierto.proceso = proceso;
    proceso.on("error", (e) => (abierto.error = e.message));
    proceso.stderr?.on("data", (d: Buffer) => (abierto.error = (abierto.error + d.toString("utf8")).slice(-2000)));
    proceso.unref();
  };
  // Dentro de Geeper si se puede (y la persona no eligió su propia ventana): el programa arranca cuando la
  // vista se conecta. Si no, en su propia ventana.
  const integrado = donde === "dentro" && !motivoSinIntegrar() ? await lanzarIntegrado(a.app, lanzar) : null;
  abiertos.set(a.app, abierto);
  if (integrado) {
    abierto.vista = integrado.puerto;
    vigilar(integrado.proceso);
    abierto.pantalla = await conectarPantalla(a.app);
    guardarConfig(abierto);
    return;
  }
  guardarConfig(abierto);
  const proceso = lanzar(process.env);
  vigilar(proceso);
  // Si le falta una librería del sistema se cierra enseguida: mejor decirlo que dejar el chat sin programa.
  await new Promise((r) => setTimeout(r, 3000));
  if (proceso.exitCode !== null) {
    abiertos.delete(a.app);
    const libreria = /Library (\S+) could not be loaded|(\S+\.so[.\d]*): cannot open/.exec(abierto.error);
    throw new Error(libreria ? `${a.nombre} no pudo abrir: a esta computadora le falta ${libreria[1] ?? libreria[2]}.` : `${a.nombre} se cerró al abrir.`);
  }
}

/** La conversación de Codex que sigue cada sesión del chat (Codex pone su propio id al empezar). */
const hilos = ((globalThis as unknown as { __hilosCodex?: Map<string, string> }).__hilosCodex ??= new Map<string, string>());

export type EventoPrograma = EventoShady | EventoPantalla;

/** Los pasos en la pantalla los cuenta ella misma, en palabras: el nombre de la herramienta sobra. */
const DE_PANTALLA = /^(mcp__pantalla__|Usa (mirar|usar|terminar)$)/;
const sinPasosDePantalla = (eventos: EventoShady[]) => eventos.filter((e) => e.tipo !== "herramienta" || !DE_PANTALLA.test(e.texto));

/** Cómo ve la IA este programa, para sus instrucciones. */
const comoVe = (a: Abierto) => (!a.pantalla ? "no" : a.mcp ? "tambien" : "solo");

/** El «sí» o el «no» de la persona a una acción delicada. false si ya no esperaba respuesta. */
export const responderPermiso = (app: string, si: boolean) => abiertos.get(app)?.pantalla?.control.responder(si) ?? false;

/** Las manos en la pantalla empiezan con el pedido y se detienen con él. */
export function usarPantalla(app: string, avisar: (e: EventoPantalla) => void): { detener: () => { sinComprobar: boolean } } {
  const c = abiertos.get(app)?.pantalla?.control;
  c?.empezar(avisar);
  return { detener: () => c?.detener() ?? { sinComprobar: false } };
}

export interface PedidoEnCurso {
  proceso: ChildProcess;
  /** Una línea de la salida en pasos para la persona. */
  leer: (linea: string) => EventoPrograma[];
  /** Quién responde, para los mensajes de error. */
  quien: string;
}

/** Anota lo que gastó el pedido, cuando el programa lo informa al terminar. */
function contar(lugar: "claude" | "chatgpt", modelo: string, linea: string) {
  const tokens = tokensDeResultado(linea, lugar === "claude");
  if (tokens) anotarUso(lugar, modelo, { tokens: sinLecturasDeCache(tokens) });
}

/** Corre un pedido en Claude Code o, si se eligió ChatGPT (`chatgpt:<modelo>`), en Codex. */
export function pedirAlPrograma(a: AppCraft, pedido: string, sesion: string, nueva: boolean, modelo = "auto"): PedidoEnCurso {
  const abierto = abiertos.get(a.app);
  if (!abierto || !estaAbierto(a.app)) throw new Error(`${a.nombre} no está abierto. Vuelve a abrirlo.`);
  if (abierto.mcp && !abierto.proceso) throw new Error(`${a.nombre} todavía se está abriendo. Espera un momento y vuelve a pedirlo.`);
  if (modelo.startsWith("chatgpt:")) return pedirConCodex(a, abierto, pedido, sesion, nueva, modelo.slice("chatgpt:".length));
  const claude = rutaClaude();
  if (!claude) throw new Error("No encontré Claude Code en esta computadora. Instálalo e inicia sesión para usar el asistente.");
  const env: NodeJS.ProcessEnv = { ...process.env };
  // Entra con la sesión de la suscripción, no con claves ni variables heredadas de la app.
  for (const k of Object.keys(env)) if (k === "ELECTRON_RUN_AS_NODE" || k === "ANTHROPIC_API_KEY" || k.startsWith("CLAUDE")) delete env[k];
  env.PATH = `${path.dirname(claude)}${path.delimiter}${env.PATH ?? ""}`;
  env.MCP_TOOL_TIMEOUT = "280000"; // Una acción delicada espera a la persona.
  Object.assign(env, versionesClaude(env), cuentaPrimera("claude"));
  const proceso = spawn(claude, argsChat({ pedido, config: abierto.config, nombre: a.nombre, carpeta: carpetaProgramas(), sesion, nueva, modelo, guia: guiaDe(a.app, { pedido, max: 8000 }), otras: otrasOpciones(pedido, a.app), ve: comoVe(abierto) }), {
    cwd: path.dirname(abierto.config),
    env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  return { proceso, leer: (l) => { contar("claude", modelo, l); return sinPasosDePantalla(leerEventoClaude(l)); }, quien: "Claude Code" };
}

function pedirConCodex(a: AppCraft, abierto: Abierto, pedido: string, sesion: string, nueva: boolean, modelo: string): PedidoEnCurso {
  const codex = rutaCodex();
  if (!codex) throw new Error("No encontré Codex en esta computadora. Instálalo e inicia sesión con ChatGPT para usar el asistente.");
  if (nueva) hilos.delete(sesion);
  const hilo = hilos.get(sesion);
  const mcp = [...(abierto.mcp ? mcpCodex("programa", abierto.mcp.comando, abierto.mcp.args) : []), ...(abierto.pantalla ? pantallaCodex(abierto.pantalla.url) : [])];
  const env = { ...entornoCodex(codex, cuentaPrimera("chatgpt")), ...(abierto.pantalla ? { [CLAVE_PANTALLA]: abierto.pantalla.clave } : {}) };
  const proceso = spawn(
    codex,
    argsChatCodex({ mcp, sinHerramientas: sinHerramientasCodex(), modelo: argModeloCodex(modelo), hilo }),
    { cwd: path.dirname(abierto.config), env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true },
  );
  proceso.stdin?.on("error", () => {});
  proceso.stdin?.end(hilo ? pedido : `${instrucciones(a.nombre, carpetaProgramas(), guiaDe(a.app, { pedido, max: 8000 }), otrasOpciones(pedido, a.app), comoVe(abierto))}\n\nPedido de la persona: ${pedido}`);
  const leer = (linea: string) => {
    contar("chatgpt", modelo, linea);
    const r = leerEventoCodex(linea);
    if (r.hilo) hilos.set(sesion, r.hilo);
    return sinPasosDePantalla(r.eventos);
  };
  return { proceso, leer, quien: "Codex" };
}
