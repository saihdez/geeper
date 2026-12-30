/**
 * «Abrir X con asistente»: abre el programa de escritorio de una app Craft con su canal de control y, por cada
 * pedido, corre Claude Code o Codex (la suscripción de Claude o de ChatGPT de la persona) con sólo las
 * herramientas MCP de esa app abierta y, si está dentro de Geeper, viendo y usando su pantalla (pantalla-control.ts).
 * Con un modelo de esta PC, Codex hace de agente y le habla por el puente de ShadyAI: nada sale de la computadora.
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
import { abrirEscritorio, cliEscritorio, ESCRITORIO_CRAFT, instalacionEscritorio, instalarEscritorio, programa, versionEscritorio } from "@/lib/craft-escritorio";
import { abrirAvnac, AVNAC, estadoAvnac, instalacionAvnac, instalarAvnac } from "@/lib/avnac";
import { abrirArtcraft, ARTCRAFT, instalacionArtcraft, instalarArtcraft, versionArtcraft } from "./artcraft";
import type { EstadoInstalacion } from "@/lib/instalar-craft";
import { abrirMotorProgramas, abrirPuente, argsPuente, type Puente } from "./shady/puente-codigo";
import { esModeloDeEstaPc } from "./shady/texto";
import { argModeloCodex, entornoCodex, leerEventoCodex, rutaCodex, sinHerramientasCodex } from "./chatgpt-texto";
import { entornoDeCuenta, leerLista, ordenDeUso, TERMINAL, type TipoCuenta } from "./cuentas-lista";

/** La cuenta que se usa primero (src/servicios/cuentas-lista.ts): la conversación sigue en ella. */
const cuentaPrimera = (tipo: TipoCuenta) => entornoDeCuenta(tipo, ordenDeUso(leerLista()[tipo])[0] ?? TERMINAL);
import { argsApp, argsChat, argsChatCodex, argsMcp, CLAVE_PANTALLA, type Control, controlDe, type DelPedido, instrucciones, mcpCodex, pantallaCodex, recordatorio } from "@/lib/programa-chat-texto";
import { type EventoShady, leerEventoClaude } from "./shady/texto";
import { correr } from "@/lib/proceso";
import { dirDatos, ESTUDIO } from "@/lib/rutas";
import { buscarPrograma } from "@/lib/programa-windows";
import type { OrdenDirecta } from "@/lib/programa-ordenes";
import { preguntarTelefono } from "@/servicios/telefono";
import { ControlPantalla, type EventoPantalla, servirControl } from "@/lib/pantalla-control";
import { type Apertura, type Donde, integradaAbierta, lanzarIntegrado, motivoSinIntegrar, pantallaDe } from "@/lib/ventana-integrada";

/** Un programa que se puede abrir con asistente. */
export interface ConChat {
  app: string;
  nombre: string;
  /** null = no está instalado. */
  version: () => Promise<string | null>;
  instalacion: () => EstadoInstalacion | null;
  instalar: () => EstadoInstalacion;
  abrir: (donde: Donde) => Promise<Apertura>;
  /** Su canal de control, si lo publica; sin él, el asistente lo usa mirando su pantalla. */
  conCanal: boolean;
}

/** Los que no siguen el molde de las apps Craft. */
const SUELTOS: ConChat[] = [
  { app: ARTCRAFT.id, nombre: ARTCRAFT.nombre, version: async () => versionArtcraft(), instalacion: instalacionArtcraft, instalar: instalarArtcraft, abrir: abrirArtcraft, conCanal: false },
  { app: AVNAC.id, nombre: AVNAC.nombre, version: async () => (await estadoAvnac()).instalada, instalacion: instalacionAvnac, instalar: instalarAvnac, abrir: abrirAvnac, conCanal: false },
];

const deCraft = (a: AppCraft): ConChat => ({
  app: a.app, nombre: a.nombre, version: () => versionEscritorio(a.app), instalacion: () => instalacionEscritorio(a), instalar: () => instalarEscritorio(a),
  abrir: (donde) => abrirEscritorio(a, donde),
  // Las nocturnas y las compiladas no publican su `<app>-cli`; Craft Anything lo usa para copiar webs, no para manejar su ventana.
  conCanal: !a.nocturna && !a.compilar && a.app !== "craft-anything",
});

export function appConChat(app: string): ConChat | null {
  const craft = APPS_CRAFT.find((a) => a.app === app);
  return craft ? deCraft(craft) : (SUELTOS.find((a) => a.app === app) ?? null);
}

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
  // Si lo cerró una señal (al apagarse su pantalla), exitCode queda en null.
  return a.proceso ? a.proceso.exitCode === null && a.proceso.signalCode === null : integradaAbierta(app) !== null;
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
  p.alTocar((punto) => control.tocado(punto));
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
async function abrirMirando(a: ConChat, donde: Donde, config: string): Promise<void> {
  if (donde === "ventana" || motivoSinIntegrar()) throw new Error(`Para usar el asistente, abre ${a.nombre} dentro de Geeper.`);
  const r = await a.abrir("dentro");
  if (r.donde !== "dentro") throw new Error(`Para usar el asistente, abre ${a.nombre} dentro de Geeper.`);
  const abierto: Abierto = { proceso: null, config, mcp: null, pantalla: await conectarPantalla(a.app), error: "", vista: r.puerto };
  guardarConfig(abierto);
  abiertos.set(a.app, abierto);
}

/** Abre la app con control (o deja la que ya está abierta). */
export async function abrirConControl(a: ConChat, donde: Donde = "dentro"): Promise<void> {
  if (!ESCRITORIO_CRAFT || !(await a.version())) throw new Error(`${a.nombre} todavía no está instalada.`);
  if (estaAbierto(a.app)) return;
  const carpeta = carpetaProgramas();
  const privado = path.join(ESTUDIO, "asistente-programas", a.app);
  mkdirSync(carpeta, { recursive: true });
  mkdirSync(privado, { recursive: true, mode: 0o700 });
  const clave = path.join(privado, "clave");
  writeFileSync(clave, randomBytes(32).toString("hex"), { mode: 0o600 });
  const config = path.join(privado, "mcp.json");
  const control = !a.conCanal || (donde === "dentro" && integradaAbierta(a.app) !== null) ? null : await controlDeApp(a.app);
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

/**
 * La conversación de Codex que sigue cada sesión del chat (Codex pone su propio id al empezar). ChatGPT y los modelos de
 * esta PC guardan las suyas en carpetas distintas: si la persona cambia de uno a otro, empieza una nueva.
 */
const hilos = ((globalThis as unknown as { __hilosCodex?: Map<string, string> }).__hilosCodex ??= new Map<string, string>());
/** Las sesiones que empezaron con Codex: Claude Code todavía no las conoce. */
const sinClaude = ((globalThis as unknown as { __sesionesSinClaude?: Set<string> }).__sesionesSinClaude ??= new Set<string>());

export type EventoPrograma = EventoShady | EventoPantalla;

/** Los pasos en la pantalla los cuenta ella misma, en palabras: el nombre de la herramienta sobra. */
const DE_PANTALLA = /^(mcp__pantalla__|Usa (mirar|usar|terminar)$)/;
const sinPasosDePantalla = (eventos: EventoShady[]) => eventos.filter((e) => e.tipo !== "herramienta" || !DE_PANTALLA.test(e.texto));

/** Cómo ve la IA este programa, para sus instrucciones. */
const comoVe = (a: Abierto) => (!a.pantalla ? "no" : a.mcp ? "tambien" : "solo");

/** Lo que el asistente le señaló a la persona y todavía no tocó. */
export const marcasDe = (app: string) => abiertos.get(app)?.pantalla?.control.marcas ?? [];

export function quitarMarcas(app: string): void {
  const c = abiertos.get(app)?.pantalla?.control;
  if (c) c.marcas = [];
}

/** Una orden de una sola tecla, sin IA. undefined si aquí no se puede (no se ve su pantalla o no hay qué repetir): va a la IA. */
export async function ordenarDirecto(app: string, orden: OrdenDirecta | "repetir"): Promise<boolean | undefined> {
  return (await abiertos.get(app)?.pantalla?.control.directo(orden)) ?? undefined;
}

/** El «sí» o el «no» de la persona a una acción delicada. false si ya no esperaba respuesta. */
export const responderPermiso = (app: string, si: boolean) => abiertos.get(app)?.pantalla?.control.responder(si) ?? false;

/** Las manos en la pantalla empiezan con el pedido y se detienen con él. */
export function usarPantalla(app: string, avisar: (e: EventoPantalla) => void, ensena = false): { detener: () => { sinComprobar: boolean } } {
  const c = abiertos.get(app)?.pantalla?.control;
  /** La misma pregunta, en el teléfono: vale la primera respuesta y la otra se retira. */
  let enTelefono: AbortController | null = null;
  c?.empezar((e) => {
    avisar(e);
    enTelefono?.abort();
    enTelefono = null;
    if (e.tipo !== "permiso") return;
    const { signal } = (enTelefono = new AbortController());
    void preguntarTelefono(`${appConChat(app)?.nombre ?? "El programa"}: ${e.texto}. ¿Lo apruebas?`, { si: "Sí, hazlo", no: "No", segundos: 235, signal })
      .then((si) => { if (si !== null && !signal.aborted) c.responder(si); });
  }, ensena);
  return { detener: () => c?.detener() ?? { sinComprobar: false } };
}

export interface PedidoEnCurso {
  proceso: ChildProcess;
  /** Una línea de la salida en pasos para la persona. */
  leer: (linea: string) => EventoPrograma[];
  /** Qué se le dice a la persona si se detiene sin explicar por qué. */
  alFallar: string;
}

/** Anota lo que gastó el pedido, cuando el programa lo informa al terminar. */
function contar(lugar: "claude" | "chatgpt", modelo: string, linea: string) {
  const tokens = tokensDeResultado(linea, lugar === "claude");
  if (tokens) anotarUso(lugar, modelo, { tokens: sinLecturasDeCache(tokens) });
}

const sinSesion = (quien: string) => `${quien} no pudo responder. Revisa que tengas la sesión iniciada.`;

interface Pedido extends DelPedido { texto: string; sesion: string; nueva: boolean; modelo: string }

/**
 * Corre un pedido en Claude Code o en Codex, con ChatGPT (`chatgpt:<modelo>`) o con un modelo de esta PC (`basalt:`, `lms:`).
 * `aviso` cuenta lo que se espera mientras ese modelo carga; `signal` lo cancela.
 */
export async function pedirAlPrograma(a: ConChat, { texto: pedido, sesion, nueva, modelo, ...delPedido }: Pedido, op: { signal: AbortSignal; aviso: (t: string) => void }): Promise<PedidoEnCurso> {
  const abierto = abiertos.get(a.app);
  if (!abierto || !estaAbierto(a.app)) throw new Error(`${a.nombre} no está abierto. Vuelve a abrirlo.`);
  if (abierto.mcp && !abierto.proceso) throw new Error(`${a.nombre} todavía se está abriendo. Espera un momento y vuelve a pedirlo.`);
  const local = esModeloDeEstaPc(modelo);
  if (local || modelo.startsWith("chatgpt:")) {
    if (nueva) sinClaude.add(sesion);
    if (!local) return pedirConCodex(a, abierto, { ...delPedido, texto: pedido, sesion, nueva, modelo: modelo.slice("chatgpt:".length) });
    if (!rutaCodex()) throw new Error(SIN_CODEX);
    const motor = await abrirMotorProgramas(modelo, op.signal, op.aviso, a.nombre);
    const puente = await abrirPuente(motor).catch(async (e: unknown) => { await motor.cerrar(); throw e; });
    try {
      op.signal.throwIfAborted();
      const p = pedirConCodex(a, abierto, { ...delPedido, texto: pedido, sesion, nueva, modelo }, puente);
      // El modelo ocupa la tarjeta: se suelta apenas termina el pedido.
      p.proceso.once("close", () => void puente.cerrar().catch(console.warn));
      p.proceso.once("error", () => void puente.cerrar().catch(console.warn));
      return p;
    } catch (e) {
      await puente.cerrar();
      throw e;
    }
  }
  const claude = rutaClaude();
  if (!claude) throw new Error("No encontré Claude Code en esta computadora. Instálalo e inicia sesión para usar el asistente.");
  const env: NodeJS.ProcessEnv = { ...process.env };
  // Entra con la sesión de la suscripción, no con claves ni variables heredadas de la app.
  for (const k of Object.keys(env)) if (k === "ELECTRON_RUN_AS_NODE" || k === "ANTHROPIC_API_KEY" || k.startsWith("CLAUDE")) delete env[k];
  env.PATH = `${path.dirname(claude)}${path.delimiter}${env.PATH ?? ""}`;
  env.MCP_TOOL_TIMEOUT = "280000"; // Una acción delicada espera a la persona.
  Object.assign(env, versionesClaude(env), cuentaPrimera("claude"));
  const proceso = spawn(claude, argsChat({ ...delPedido, pedido, config: abierto.config, nombre: a.nombre, carpeta: carpetaProgramas(), sesion, nueva: nueva || sinClaude.delete(sesion), modelo, guia: guiaDe(a.app, { pedido, max: 8000 }), otras: otrasOpciones(pedido, a.app), ve: comoVe(abierto) }), {
    cwd: path.dirname(abierto.config),
    env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  return { proceso, leer: (l) => { contar("claude", modelo, l); return sinPasosDePantalla(leerEventoClaude(l)); }, alFallar: sinSesion("Claude Code") };
}

/** Con qué sigue un pedido si a la IA elegida se le acabó el uso. Un modelo de esta PC nunca pasa a la nube. */
export function relevoPrograma(modelo: string): string | null {
  if (esModeloDeEstaPc(modelo)) return null;
  if (modelo.startsWith("chatgpt:")) return rutaClaude() ? "auto" : null;
  return rutaCodex() ? "chatgpt:gpt-6.3-astra" : null;
}

const SIN_CODEX = "No encontré Codex en esta computadora. Instálalo en Apps para usar el asistente con este modelo.";

/** Lo que el programa mande a la tarjeta espera a que este modelo la suelte: si se queda mirando, no termina nunca. */
const OCUPA_TARJETA = " Mientras trabajas ocupas la tarjeta de video: lo que el programa mande a crear con IA empieza cuando termines. Déjalo pedido, dilo y termina, sin esperarlo.";

/** `puente`: Codex habla con un modelo de esta PC, sin la cuenta de ChatGPT. */
function pedirConCodex(a: ConChat, abierto: Abierto, { texto: pedido, sesion, nueva, modelo, ...delPedido }: Pedido, puente?: Puente): PedidoEnCurso {
  const codex = rutaCodex();
  if (!codex) throw new Error(SIN_CODEX);
  const clave = `${puente ? "local" : "chatgpt"}:${sesion}`;
  if (nueva) hilos.delete(clave);
  const hilo = hilos.get(clave);
  const casa = path.join(ESTUDIO, "asistente-programas", "codex-local");
  if (puente) mkdirSync(casa, { recursive: true, mode: 0o700 });
  const mcp = [...(abierto.mcp && !delPedido.ensena ? mcpCodex("programa", abierto.mcp.comando, abierto.mcp.args) : []), ...(abierto.pantalla ? pantallaCodex(abierto.pantalla.url) : [])];
  const env = { ...entornoCodex(codex, puente ? { CODEX_HOME: casa, SHADY_PUENTE: puente.clave } : cuentaPrimera("chatgpt")), ...(abierto.pantalla ? { [CLAVE_PANTALLA]: abierto.pantalla.clave } : {}) };
  const proceso = spawn(
    codex,
    argsChatCodex({ mcp, sinHerramientas: sinHerramientasCodex(), modelo: puente ? argsPuente(puente, modelo) : argModeloCodex(modelo), hilo }),
    { cwd: path.dirname(abierto.config), env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true },
  );
  proceso.stdin?.on("error", () => {});
  proceso.stdin?.end(hilo ? `${recordatorio(delPedido, comoVe(abierto))}\n\nPedido de la persona: ${pedido}` : `${instrucciones(a.nombre, carpetaProgramas(), guiaDe(a.app, { pedido, max: 8000 }), otrasOpciones(pedido, a.app), comoVe(abierto), delPedido)}${puente ? OCUPA_TARJETA : ""}\n\nPedido de la persona: ${pedido}`);
  const leer = (linea: string) => {
    if (!puente) contar("chatgpt", modelo, linea);
    const r = leerEventoCodex(linea);
    if (r.hilo) hilos.set(clave, r.hilo);
    return sinPasosDePantalla(r.eventos);
  };
  return { proceso, leer, alFallar: puente ? "El modelo de esta PC se detuvo sin terminar. Vuelve a pedirlo o elige otro." : sinSesion("Codex") };
}
