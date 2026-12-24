/**
 * ShadyAI: el servicio que corre en Linux (WSL), donde están los repos, git, pnpm, Claude Code y Codex
 * (docs/DECISIONES.md §39). Geeper (Windows o Linux) lo muestra en /shady por /api/shady.
 *
 *   pnpm run shady        (escucha en 127.0.0.1:3322; pide la clave de ~/.config/geeper/shady.token)
 *
 * Cada cambio va en un worktree aparte (`~/.local/share/shady/worktrees`), en la rama `shady/<id>`. Nada
 * se integra sin el «sí» de la persona y nada se sube.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { recuperarTokensClaude, recuperarTokensCodex } from "./tokens";
import { sumarTokens, tokensDeResultado, type Tokens } from "../../src/servicios/shady/tokens";
import { contextoCodex } from "../../src/servicios/chatgpt-texto";
import { entradaClaude, type Contexto } from "../../src/servicios/shady/contexto";
import { z } from "zod";
import { mkdtempSync, rmSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { guiaDelPedido } from "../../src/lib/marketing/guias";
import { tomarGpu } from "../../src/lib/gpu";
import { abrirMotorCodigo, abrirPuente, argsPuente, type Puente } from "../../src/servicios/shady/puente-codigo";
import { DEEPSEEK_LIBRE, ESPERA_DEEPSEEK, llamaDisponible, preguntarLlama } from "../../src/servicios/llama-local";
import { errorLegible, recortarCharla, TEXTO_ERROR_CONTEXTO } from "../../src/servicios/shady/charla";
import { claveNvidia, preguntarNemotron } from "../../src/servicios/nemotron";
import { correr } from "../../src/lib/proceso";
import { rutaBaseDatos } from "../../src/lib/rutas";
import { backup, DatabaseSync } from "node:sqlite";
import { escribirPrivado, leerPrivado, noExiste } from "../../src/servicios/redes/archivo-privado";
import { dirConfig } from "../../src/servicios/redes/config";
import {
  argsClaude, argsCodex, ayudantesEnLinea, esModeloDeEstaPc, esModeloLibre, contextoEnLinea, ladoDe, sirveParaCodigo, type ModeloClaude, NombreRepo, type Permisos, instruccionesCodex, leerEventoClaude, mcpParaTareas, Pedido, PedidoCambio, PedidoCharla,
  pedidoCodexConSkill, promptCharla, PUERTO_SHADY, sistemaConSkill, skillDelMensaje, VERSION_SHADY, type EventoShady, type ModeloCambio,
} from "../../src/servicios/shady/texto";
import { necesitaRepos } from "../../src/servicios/shady/ahorro";
import { contextoLocal } from "../../src/servicios/shady/harness-contexto";
import { estadoHarness } from "../../src/servicios/deepseek-harness";
import { configurarHarness } from "../../src/servicios/harness-config";
import { cambiarPacks, dePack, estadoPacks, prepararPack } from "../../src/servicios/shady/packs-disco";
import { leerSkill } from "../../src/servicios/shady/complementos";
import { mediana, MUESTRAS } from "../../src/servicios/shady/tiempos";
import { atenderProgramadas, iniciarProgramadas } from "./programadas";
import { instruccionesPc, REPO_PC } from "../../src/servicios/shady/pc";
import { atenderPublicacion } from "./rutas-publicar";
import { integrarEncima } from "./integrar";
import { copiaDelPr, flujoPr, leerPr, olvidar, refBasePr } from "./prs";
import { PedidoAccionPr, PedidoPr, pedidoAjustePlan, pedidoPlan, type ConQuien, type PrTarea } from "../../src/servicios/shady/prs";
import { conReposPropios, elegidoParaMapas, impedimentoGit, impedimentoTarea, reposParaMapas } from "./repos";
import { iniciarArreglo, siguienteLote, type ArregloMapa } from "./arreglo-mapa";
import { comprobarCopia, actualizarMapaTrasIntegrar, atenderMapas, servirPaginaMapa, servirVisorArchify, vigilarMapas } from "./mapas";
import { versionesClaude } from "../../src/servicios/claude-version";
import { modelosChatgpt, modelosClaude, modelosLocales, rutaDe } from "../../src/servicios/modelos-ia";
import { sinRedundancias } from "../../src/servicios/shady/duenos";
import { atenderCatalogo, nuevosCatalogo, opcionesCatalogo } from "./catalogo";
import { calificar, esNegativa, leerRendimiento, ordenarPorRendimiento, registrar, resumenRendimiento, votar } from "../../src/servicios/shady/rendimiento";
import { AUTO_SIN_CENSURA, clasificar, razonDe, rutaAutomatica, rutaSinCensura } from "../../src/servicios/shady/enrutador";
import { preguntarClaude, sesionClaude } from "../../src/servicios/claude-texto";
import { cuentaConMargen, cuentaParaSeguir } from "../../src/servicios/cuentas-elegir";
import { entornoDeCuenta, esSinUso, leerLista, otrasCuentas, TERMINAL } from "../../src/servicios/cuentas-lista";
import { argModeloCodex, haySuscripcionChatgpt, leerEventoCodex, preguntarChatgpt, rutaCodex, sesionChatgpt, sinHerramientasCodex } from "../../src/servicios/chatgpt-texto";
import { comoAbrir, programaClaude } from "../../src/lib/programa-windows";

const DATOS = path.join(os.homedir(), ".local", "share", "shady");
const RUTA_CLAVE = path.join(dirConfig(), "shady.token");

function clave(): string {
  try {
    return leerPrivado(RUTA_CLAVE).toString("utf8").trim();
  } catch (e) {
    if (!noExiste(e)) throw e;
    const nueva = randomBytes(32).toString("hex");
    escribirPrivado(RUTA_CLAVE, `${nueva}\n`);
    return nueva;
  }
}
const CLAVE = clave();

/** Lo que la persona cambió a mano en la lista de repos: ~/.config/geeper/shady.json ({"repos": {"nombre": "ruta"}, "quitados": ["nombre"]}). */
interface ConfigRepos { repos?: Record<string, string>; quitados?: string[] }
const RUTA_CONFIG_REPOS = () => path.join(dirConfig(), "shady.json");
function leerConfigRepos(): ConfigRepos {
  try {
    return JSON.parse(readFileSync(RUTA_CONFIG_REPOS(), "utf8")) as ConfigRepos;
  } catch {
    return {};
  }
}
function guardarConfigRepos(c: ConfigRepos) {
  mkdirSync(dirConfig(), { recursive: true });
  writeFileSync(RUTA_CONFIG_REPOS(), `${JSON.stringify(c, null, 2)}\n`);
}
const esRepo = (r: string) => existsSync(path.join(r, ".git"));
/** «Mi Repo_2» → «mi-repo-2», como lo pide NombreRepo. */
const nombreDeCarpeta = (r: string) => path.basename(r).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^[^a-z]+|-+$/g, "").slice(0, 41);

/** Los repos de git en las carpetas de trabajo de siempre (un nivel): los productos y ~/dev. */
function encontrados(conExternos: boolean): Record<string, string> {
  const dev = path.join(os.homedir(), "dev");
  const carpetas = [path.join(dev, "dimerso", "products"), path.join(dev, "dimerso"), dev, ...(conExternos ? [path.join(dev, "externos")] : [])];
  const out: Record<string, string> = {};
  for (const c of carpetas) {
    let hijos: string[] = [];
    try { hijos = readdirSync(c); } catch { continue; }
    for (const h of hijos) {
      const r = path.join(c, h);
      const n = nombreDeCarpeta(r);
      if (!h.startsWith(".") && NombreRepo.safeParse(n).success && !(n in out) && esRepo(r)) out[n] = r;
    }
  }
  return out;
}

function rutaGeeper() {
  return process.env.GEEPER_ESCRITORIO === "1" ? undefined : path.resolve(__dirname, "..", "..");
}

/** Repos disponibles para consulta: Geeper, los productos y ~/dev, más los que agregues; menos los que quites. */
function repos(c = leerConfigRepos()): Record<string, string> {
  // En la app instalada el servicio va empaquetado (sin __dirname) y la carpeta de la app no es un repo.
  const geeper = rutaGeeper();
  const propio: Record<string, string> = geeper ? { geeper } : {};
  const base: Record<string, string> = { ...encontrados(false), ...propio, ...(c.repos ?? {}) };
  for (const q of c.quitados ?? []) delete base[q];
  return Object.fromEntries(Object.entries(base).filter(([, r]) => esRepo(r)));
}

/** Los repos activos y los que se pueden sumar (también los clonados en ~/dev/externos). */
async function listaRepos() {
  const c = leerConfigRepos();
  const disponibles = repos(c);
  const todos = { ...encontrados(true), ...disponibles };
  const geeper = rutaGeeper();
  const propios = await conReposPropios(todos, {}, geeper);
  const elegidos = { ...propios, ...c.repos };
  const activos = Object.entries(disponibles).filter(([n, r]) => elegidoParaMapas(n, r, elegidos, geeper));
  const rutasActivas = new Set(activos.map(([, ruta]) => ruta));
  const candidatos = Object.fromEntries(Object.entries(todos).filter(([, ruta]) => !rutasActivas.has(ruta)));
  const sugeridos = await reposParaMapas(candidatos, propios, geeper);
  return {
    activos: await Promise.all(activos.map(async ([nombre, ruta]) => ({
      nombre, ruta, manual: !elegidoParaMapas(nombre, ruta, propios, geeper), bloqueo: await impedimentoGit(ruta),
    }))),
    sugeridos: Object.entries(sugeridos).map(([nombre, ruta]) => ({ nombre, ruta })),
  };
}

async function agregarRepo(d: unknown) {
  const { ruta, nombre } = (d ?? {}) as { ruta?: unknown; nombre?: unknown };
  if (typeof ruta !== "string" || !ruta.trim()) throw new ErrorPedido("Falta la carpeta del repo.");
  const casa = os.homedir();
  const r = path.resolve(ruta.trim().replace(/^~(?=$|\/)/, casa));
  if (r !== casa && !r.startsWith(`${casa}${path.sep}`)) throw new ErrorPedido("El repo tiene que estar dentro de tu carpeta personal.");
  if (!esRepo(r)) throw new ErrorPedido("Esa carpeta no es un repo de git (no tiene .git).");
  const n = typeof nombre === "string" && nombre.trim() ? nombre.trim().toLowerCase() : nombreDeCarpeta(r);
  if (!NombreRepo.safeParse(n).success) throw new ErrorPedido("El nombre va en minúsculas, con letras, números y guiones.");
  const problema = await impedimentoGit(r);
  if (problema) throw new ErrorPedido(problema);
  const c = leerConfigRepos();
  const otro = repos(c)[n];
  if (otro && otro !== r) throw new ErrorPedido(`Ya hay un repo «${n}» en ${otro}. Ponle otro nombre.`);
  guardarConfigRepos({ ...c, repos: { ...(c.repos ?? {}), [n]: r }, quitados: (c.quitados ?? []).filter((q) => q !== n) });
}

function quitarRepo(d: unknown) {
  const { nombre } = (d ?? {}) as { nombre?: unknown };
  if (typeof nombre !== "string" || !(nombre in repos())) throw new ErrorPedido("No conozco ese repo.");
  const abiertas = [...tareas.values()].filter((t) => t.repo === nombre && (t.estado === "trabajando" || t.estado === "lista" || t.estado === "error"));
  if (abiertas.length) throw new ErrorPedido(`«${nombre}» tiene ${abiertas.length} cambio(s) sin integrar ni descartar. Termínalos antes de quitarlo.`);
  const c = leerConfigRepos();
  const propios = { ...(c.repos ?? {}) };
  delete propios[nombre];
  // Sólo sale de la lista: la carpeta no se toca.
  // Los que vienen solos (Geeper, productos, ~/dev) se anotan como quitados; los sumados a mano sólo se borran.
  const porDefecto = nombre === "geeper" || nombre in encontrados(false);
  guardarConfigRepos({ ...c, repos: propios, quitados: porDefecto ? [...new Set([...(c.quitados ?? []), nombre])] : (c.quitados ?? []) });
}

interface Tarea {
  cola?: PedidoCambio[];
  arreglo?: ArregloMapa;
  antecedente?: string;
  commitIntegrado?: string;
  publicacion?: { destino: string; commit: string; url: string };
  id: string;
  repo: string;
  rama: string;
  worktree: string;
  /** Trabaja directo en la PC (modo «Esta PC»): sin copia, rama ni cambios que integrar. */
  pc?: boolean;
  /** Instalando las dependencias de la copia: el agente todavía no empezó (si se corta, empieza de cero). */
  preparando?: boolean;
  base: string;
  ramaBase: string;
  sesion: string;
  modelo: ModeloCambio;
  nivel?: Contexto["nivel"];
  rapido?: boolean;
  ultracode?: boolean;
  permisos?: Permisos;
  /** Ayudantes (subagentes) trabajando ahora, por el id de su herramienta. No se guarda. */
  ayudantes?: string[];
  /** Cuántos ayudantes lanzó en total. */
  ayudantesTotal?: number;
  /** Cuándo empezó la vuelta en curso (ISO). */
  inicio?: string;
  /** Lo que tardó cada vuelta terminada, en segundos. */
  duraciones?: number[];
  /** La conversación de Codex (la pone Codex al empezar); sólo si cambia ChatGPT. */
  hilo?: string;
  /** La cuenta de Claude o ChatGPT con la que empezó (src/servicios/cuentas-lista.ts): la conversación sólo sigue en ella. */
  cuenta?: string;
  /** Cuánto ocupa su conversación y cuánto cabe en el modelo (tokens), si se sabe. */
  contexto?: { usado: number; tope: number };
  tokens?: Tokens;
  /** Total anterior al hilo actual, por si se cambia de modelo o cuenta. */
  tokensAnteriores?: Tokens;
  pedidos: string[];
  estado: "trabajando" | "lista" | "error" | "integrada" | "descartada";
  eventos: EventoShady[];
  creada: string;
  /** Al terminar de resolver conflictos, se integra sola. */
  integrarAlTerminar?: boolean;
  /** Termina un PR del tablero de mejoras: se sube a su rama y se integra en GitHub, no en la carpeta local. */
  pr?: PrTarea;
}
const tareas = new Map<string, Tarea>();
type Registro = Pick<Tarea, "repo" | "id" | "estado" | "rama" | "ramaBase" | "commitIntegrado" | "publicacion"> & { sinConversacion: true };
const registros = new Map<string, Registro>();
/** Un PR del tablero se integra en GitHub: no deja nada pendiente de publicar en la carpeta local. */
const cambiosPublicables = () => [...[...tareas.values()].filter((t) => !t.pr), ...registros.values()];

function guardarCambio(t: Tarea | Registro) {
  // Si se borró el chat durante una publicación, nunca volver a escribir el texto.
  const registro = registros.get(t.id);
  if (registro) {
    registro.publicacion = t.publicacion;
    registro.estado = t.estado;
    writeFileSync(rutaTarea(t.id), JSON.stringify(registro), { mode: 0o600 });
  } else if (!("sinConversacion" in t)) guardar(t);
}
const procesos = new Map<string, ChildProcess>();
/** Tareas que esperan su modelo (Nemotron o uno de esta PC) antes de empezar: para poder detenerlas. */
const preparandoModelo = new Map<string, AbortController>();
const puentes = new Set<Puente>();
/** La carpeta de Codex para las tareas con Nemotron o modelos de esta PC: sin ninguna cuenta, así nunca gasta una. */
const CASA_LIBRE = path.join(DATOS, "codex-libre");

async function consumoHilo(t: Tarea) {
  if (ladoDe(t.modelo) === "claude") {
    const casa = entornoDeCuenta("claude", t.cuenta ?? TERMINAL).CLAUDE_CONFIG_DIR ?? process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), ".claude");
    return recuperarTokensClaude(casa, t.sesion, t.worktree);
  }
  if (!t.hilo || ladoDe(t.modelo) !== "chatgpt") return;
  const casa = entornoDeCuenta("chatgpt", t.cuenta ?? TERMINAL).CODEX_HOME ?? process.env.CODEX_HOME ?? path.join(os.homedir(), ".codex");
  return recuperarTokensCodex(casa, t.hilo, t.worktree);
}

// Sólo al abrir una tarea antigua. No recorre las sesiones al refrescar la barra lateral.
async function recuperarConsumo(t: Tarea) {
  if (t.tokens || t.estado === "trabajando") return;
  const sesion = t.sesion;
  const uso = await consumoHilo(t);
  if (uso && !t.tokens && t.sesion === sesion && !procesos.has(t.id)) {
    t.tokens = { ...uso, parcial: true };
  }
}

const rutaTarea = (id: string) => path.join(DATOS, "tareas", `${id}.json`);
function cancelarCola(t: Tarea) {
  if (!t.cola?.length) return;
  for (const d of t.cola) t.eventos.push({ tipo: "aviso", texto: `Sin enviar: ${textoVisible(d)}` });
  delete t.cola;
}

function guardar(t: Tarea) {
  if (tareas.get(t.id) !== t) return;
  if (t.estado === "error") { delete t.arreglo; cancelarCola(t); }
  mkdirSync(path.dirname(rutaTarea(t.id)), { recursive: true });
  writeFileSync(rutaTarea(t.id), JSON.stringify(t), { mode: 0o600 });
}

/** Guarda lo que va haciendo cada pocos segundos, para que un corte (se cierra Geeper, se reinicia la PC) no borre los pasos. */
const pendientes = new Map<string, NodeJS.Timeout>();
function guardarPronto(t: Tarea) {
  if (pendientes.has(t.id)) return;
  pendientes.set(t.id, setTimeout(() => {
    pendientes.delete(t.id);
    guardar(t);
  }, 2000));
}

async function git(cwd: string, args: string[]) {
  return correr("git", args, { cwd, permitirFallo: true, timeout: 120_000, signal: null });
}

/** ¿Está Claude Code en esta computadora? Si no está (otra PC), ShadyAI sigue con lo demás. */
async function hayClaudeCode(): Promise<boolean> {
  const a = comoAbrir(programaClaude(), ["--version"], {} as Record<string, string>);
  return correr(a.cmd, a.args, { env: a.env, permitirFallo: true, timeout: 20_000, signal: null }).then((r) => r.codigo === 0, () => false);
}

/** El entorno de Claude Code y de Codex sin claves de otros servicios (sus sesiones están en ~/.claude y ~/.codex). */
function entornoClaude(): NodeJS.ProcessEnv {
  return <NodeJS.ProcessEnv>{ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL/i.test(k) || k === "PATH")), ...versionesClaude() };
}

/** Suma pasos; el resultado final de Claude Code repite su último texto: se muestra una vez. */
function agregar(t: Tarea, nuevos: EventoShady[]) {
  for (const e of nuevos) {
    const ultimo = t.eventos.at(-1);
    // Codex avisa el mismo fallo dos veces (al pasar y al cerrar la vuelta).
    if (e.tipo === "error" && ultimo?.tipo === "error" && ultimo.texto === e.texto) continue;
    if ((e.tipo === "fin" || e.tipo === "error") && ultimo?.tipo === "texto" && ultimo.texto.trim() === e.texto.trim()) t.eventos[t.eventos.length - 1] = e;
    else t.eventos.push(e);
  }
}

/** Lo que se le pide al agente cuando el servicio se apagó a mitad de una tarea (se cerró Geeper, se reinició la PC). */
const SEGUIR = "Te interrumpieron a mitad del trabajo (se cerró el programa). Sigue exactamente donde quedaste con el mismo pedido: revisa con git status y git diff lo que ya cambiaste, no repitas lo hecho y termina lo que falta.";

function vuelta(t: Tarea, pedido: string, nueva: boolean, imagenes: Contexto["imagenes"], seguir = false, anotado = false) {
  t.estado = "trabajando";
  t.preparando = undefined;
  if (anotado) {
    // El pedido ya quedó anotado al crear la tarea (mientras se instalaban las dependencias).
  } else if (seguir) {
    t.eventos.push({ tipo: "aviso", texto: "Geeper se cerró mientras trabajaba; sigo donde quedé." });
  } else {
    t.pedidos.push(pedido);
    t.eventos.push({ tipo: "aviso", texto: `Tú: ${pedido}` });
  }
  guardar(t);
  if (!esModeloLibre(t.modelo)) return correrAgente(t, pedido, nueva, imagenes);
  const corte = new AbortController();
  preparandoModelo.set(t.id, corte);
  const aviso = (texto: string) => { t.eventos.push({ tipo: "aviso", texto }); guardar(t); };
  prepararPuente(t, imagenes, corte.signal, aviso)
    .then((puente) => correrAgente(t, pedido, nueva, undefined, puente))
    .catch((e: unknown) => {
      t.eventos.push({ tipo: "error", texto: corte.signal.aborted ? "Detenida." : e instanceof Error ? e.message : String(e) });
      t.estado = "error";
      guardar(t);
    })
    .finally(() => preparandoModelo.delete(t.id));
}

/** Deja listo el modelo elegido (Nemotron o uno de esta PC) y el puente por el que Codex le habla. */
async function prepararPuente(t: Tarea, imagenes: Contexto["imagenes"], signal: AbortSignal, aviso: (t: string) => void): Promise<Puente> {
  if (imagenes?.length) throw new Error("Este modelo no ve imágenes: elige Claude o ChatGPT abajo para usarlas.");
  if (!rutaCodex()) throw new Error("Para cambiar código con este modelo falta Codex: instálalo en «Cuentas» → ChatGPT (no hace falta iniciar sesión).");
  const motor = await abrirMotorCodigo(t.modelo, signal, aviso);
  if (signal.aborted) {
    await motor.cerrar();
    throw new Error("cancelado");
  }
  const puente = await abrirPuente(motor, (usado) => { t.contexto = { usado, tope: motor.contexto }; });
  puentes.add(puente);
  return puente;
}

/** Corre una vuelta con Claude Code o con Codex; `puente`, cuando Codex habla con Nemotron o un modelo de esta PC. */
function correrAgente(t: Tarea, pedido: string, nueva: boolean, imagenes: Contexto["imagenes"], puente?: Puente) {
  const contexto = { nivel: t.nivel, rapido: t.rapido, ultracode: t.ultracode, imagenes };
  const usaCodex = ladoDe(t.modelo) !== "claude";
  const codex = usaCodex ? rutaCodex() : null;
  if (usaCodex && !codex) {
    t.eventos.push({ tipo: "error", texto: "No encontré Codex en esta computadora." });
    t.estado = "error";
    guardar(t);
    return;
  }
  t.ayudantes = [];
  t.inicio = new Date().toISOString();
  const anterior = t.tokens;
  let informado = false;
  function leer(l: string): EventoShady[] {
    const uso = tokensDeResultado(l, !codex);
    if (uso) {
      informado = true;
      t.tokens = sumarTokens(anterior, uso);
    }
    if (!codex) {
      const c = contextoEnLinea(l);
      const usado = c.usado ?? t.contexto?.usado;
      // Cuánto cabe lo dice Claude Code al terminar la vuelta; hasta entonces, el millón de los modelos de hoy.
      if (usado) t.contexto = { usado, tope: c.tope ?? t.contexto?.tope ?? 1_000_000 };
      const a = ayudantesEnLinea(l);
      if (a.empiezan.length || a.terminan.length) {
        t.ayudantes = [...(t.ayudantes ?? []).filter((id) => !a.terminan.includes(id)), ...a.empiezan];
        t.ayudantesTotal = (t.ayudantesTotal ?? 0) + a.empiezan.length;
      }
      return leerEventoClaude(l);
    }
    const r = leerEventoCodex(l);
    if (r.hilo && r.hilo !== t.hilo) {
      t.hilo = r.hilo;
      guardar(t);
    }
    return r.eventos;
  }

  const quien = codex ? "Codex" : "Claude Code";
  const dir = codex && imagenes?.length ? mkdtempSync(path.join(os.tmpdir(), "shady-")) : undefined;
  const limpiar = () => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    if (puente) void puente.cerrar().catch((e: unknown) => console.warn("[shady] no pude cerrar el modelo", e)).finally(() => puentes.delete(puente));
  };
  // comoAbrir: en Windows, un .cmd de npm se corre sin pasar el pedido por la consola.
  const abrir = (a: { cmd: string; args: string[]; env: NodeJS.ProcessEnv }) =>
    spawn(a.cmd, a.args, { cwd: t.worktree, env: a.env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  // El historial conserva el texto original. El perfil de packs vive junto al servicio.
  const comando = skillDelMensaje(pedido);
  let pack: ReturnType<typeof prepararPack> = null;
  const guia = t.pc ? "" : guiaDelPedido(pedido);
  let tarea = guia ? pedido + "\n\n" + guia : pedido;
  function iniciar() {
    if (!codex) {
      return abrir(comoAbrir(programaClaude(), argsClaude({ ...contexto, pedido: tarea, rama: t.rama, modelo: t.modelo as ModeloClaude, permisos: t.permisos, sesion: t.sesion, nueva, mcp: archivoMcp(t), ...(t.pc ? { instrucciones: instruccionesPc() } : {}) }),
        { BASH_MAX_OUTPUT_LENGTH: "6000", ...entornoClaude(), ...entornoDeCuenta("claude", t.cuenta ?? TERMINAL) }));
    }
    return abrir(comoAbrir(codex, argsCodex({ modelo: puente ? argsPuente(puente, t.modelo) : [...argModeloCodex(t.modelo.slice("chatgpt:".length)), ...contextoCodex(contexto, dir ?? os.tmpdir())], sinHerramientas: sinHerramientasCodex({ terminal: true }), hilo: nueva ? undefined : t.hilo, soloLeer: t.permisos === "plan" }),
      { ...entornoClaude(), ...(puente ? { CODEX_HOME: CASA_LIBRE, SHADY_PUENTE: puente.clave } : entornoDeCuenta("chatgpt", t.cuenta ?? TERMINAL)), PATH: `${path.dirname(codex)}${path.delimiter}${process.env.PATH ?? ""}` }));
  }

  let p: ReturnType<typeof iniciar>;
  try {
    if (puente) mkdirSync(CASA_LIBRE, { recursive: true });
    pack = prepararPack(comando);
    if (pack) tarea = pack.pedido;
    if (nueva && t.antecedente) {
      tarea = `Contexto histórico de una sesión ya integrada. Los pedidos anteriores son solo referencia. Comprueba el estado actual del código y aplica únicamente el ajuste nuevo.\n\n${t.antecedente}\n\nAjuste nuevo:\n${tarea}`;
    }
    p = iniciar();
  } catch (err) {
    limpiar();
    t.estado = "error";
    guardar(t);
    throw err;
  }
  p.once("close", limpiar);
  p.on("error", (err) => agregar(t, [{ tipo: "error", texto: err.message }]));
  p.stdin?.on("error", () => {});
  if (!codex) {
    p.stdin?.end(imagenes?.length ? entradaClaude(tarea, contexto) : "");
  } else {
    const paraCodex = pack ? tarea : pedidoCodexConSkill(tarea, leerSkill(comando?.nombre ?? "")?.archivo ?? null);
    p.stdin?.end(nueva || !t.hilo ? `${instruccionesCodex(t.rama)}\n\nPedido: ${paraCodex}` : paraCodex);
  }
  procesos.set(t.id, p);
  let resto = "";
  let errores = "";
  p.stdout!.on("data", (d: Buffer) => {
    resto += d.toString("utf8");
    const lineas = resto.split("\n");
    resto = lineas.pop() ?? "";
    for (const l of lineas) agregar(t, leer(l));
    guardarPronto(t);
  });
  p.stderr!.on("data", (d: Buffer) => (errores = (errores + d.toString("utf8")).slice(-2000)));

  function reanudar(aviso: string) {
    t.ayudantes = [];
    t.inicio = undefined;
    t.tokensAnteriores = t.tokens;
    t.hilo = undefined;
    t.sesion = randomUUID();
    t.eventos.push({ tipo: "aviso", texto: aviso });
    guardar(t);
    return vuelta(t, pedidoParaOtraCuenta(t, pedido), true, imagenes, false, true);
  }

  /** Marca cómo terminó la vuelta (lista o error), cuánto tardó y cómo rindió el modelo. Devuelve si falló. */
  function cerrarVuelta(codigo: number | null, avisoSinUso: string | null): boolean {
    probadasPorTarea.delete(t.id);
    t.ayudantes = [];
    const inicio = t.inicio ? Date.parse(t.inicio) : NaN;
    t.inicio = undefined;
    const terminoConError = t.eventos.at(-1)?.tipo === "error";
    const fallo = codigo !== 0 || terminoConError;
    if (codigo !== 0 && !terminoConError) t.eventos.push({ tipo: "error", texto: `${quien} terminó con código ${codigo}. ${errores.trim().split("\n").slice(-3).join(" ")}` });
    t.estado = fallo ? "error" : "lista";
    if (avisoSinUso) t.eventos.push({ tipo: "aviso", texto: avisoSinUso });
    const medido = Number.isFinite(inicio);
    // Sólo las vueltas que terminaron bien sirven para estimar las próximas.
    if (!fallo && medido) t.duraciones = [...(t.duraciones ?? []), Math.round((Date.now() - inicio) / 1000)].slice(-MUESTRAS);
    registrar(rendimiento, { motor: t.modelo, clave: "repo", resultado: fallo ? "fallo" : "ok", ...(medido ? { ms: Date.now() - inicio } : {}) });
    guardarRendimiento();
    return fallo;
  }

  /** Arreglo de Archify por lotes: sigue con el próximo lote (true) o se pausa si la persona escribió algo. */
  async function seguirArreglo(): Promise<boolean> {
    if (!t.arreglo) return false;
    if (!t.cola?.length && await avanzarMapa(t, false)) return true;
    if (t.cola?.length) {
      delete t.arreglo;
      t.eventos.push({ tipo: "aviso", texto: "Se pausan los lotes de Archify para atender tu mensaje." });
    }
    return false;
  }

  /** Lo que la persona escribió mientras trabajaba va en la vuelta siguiente, sin publicar «lista» entre medio. */
  async function seguirCola(cola: PedidoCambio[]) {
    t.estado = "trabajando";
    guardar(t);
    try { await continuarTarea(t, cola[0]!, true); }
    catch (e) {
      if (tareas.get(t.id) !== t || (t.estado as Tarea["estado"]) === "descartada") return;
      t.estado = "error";
      t.eventos.push({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
      guardar(t);
    }
  }

  function integrarSiToca() {
    if (!t.integrarAlTerminar) return;
    t.integrarAlTerminar = false;
    if (t.estado !== "lista") return void guardar(t);
    integrar(t).then(
      (m) => { t.eventos.push({ tipo: "aviso", texto: m }); guardar(t); },
      (e: unknown) => { t.eventos.push({ tipo: "error", texto: e instanceof Error ? e.message : String(e) }); guardar(t); },
    );
  }

  async function finalizar(codigo: number | null, avisoSinUso: string | null) {
    const fallo = cerrarVuelta(codigo, avisoSinUso);
    if (!fallo && await seguirArreglo()) return;
    // No publicar «lista» entre vueltas: nadie debe integrar una tarea a medias.
    if (!fallo && t.cola?.length) return seguirCola(t.cola);
    if (!fallo && t.pr && esDePr(t)) return prs.alTerminar(t, ultimoTexto(t));
    guardar(t);
    integrarSiToca();
  }

  function problemaDeCuenta() {
    const detalle = `${t.eventos.at(-1)?.texto ?? ""} ${errores}`;
    const sinUso = !puente && esSinUso(detalle);
    const sinSesion = !puente && !sinUso && SIN_SESION.test(detalle);
    return { sinUso, sinSesion };
  }

  function avisoCuenta(sinUso: boolean, sinSesion: boolean) {
    if (sinUso) {
      return codex
        ? "Tus cuentas de ChatGPT se quedaron sin uso. Para seguir ahora, elige abajo un modelo de Claude y pídele que continúe."
        : "Tus cuentas de Claude se quedaron sin uso. Para seguir ahora, elige abajo un modelo de ChatGPT y pídele que continúe.";
    }
    if (sinSesion) return "Esa cuenta ya no tiene la sesión iniciada. Entra otra vez en «Cuentas» o elige otro modelo abajo, y pídele que continúe.";
    return null;
  }

  /** Suma lo que gastó la vuelta; si el agente no lo informó, lo saca del registro del hilo y lo marca parcial. */
  async function cerrarConsumo() {
    if (resto) agregar(t, leer(resto));
    // En una reanudación el registro acumulado evita sumar dos veces los turnos previos.
    // También permite recuperar pasos facturados antes de un error sin turn.completed.
    if (!informado || (codex && !nueva)) {
      const acumulado = await consumoHilo(t);
      if (acumulado) {
        t.tokens = sumarTokens(t.tokensAnteriores, acumulado);
        if (anterior?.parcial || !informado) t.tokens.parcial = true;
        informado = true;
      }
    }
    if (!informado && t.tokens) t.tokens = { ...t.tokens, parcial: true };
  }

  /**
   * La vuelta falló: si fue la cuenta o la conversación, sigue con otra cuenta o una conversación nueva
   * y devuelve `undefined` (ya se encargó); si no, el aviso para la persona (o null).
   */
  async function recuperarFallo(): Promise<string | null | undefined> {
    const { sinUso, sinSesion } = problemaDeCuenta();
    const otra = sinUso || sinSesion ? await otraCuentaConSesion(t, codex ? "chatgpt" : "claude") : null;
    if (t.estado !== "trabajando" || procesos.has(t.id)) return undefined;
    // La conversación a retomar no existe (la vuelta que la iba a crear se cortó antes): se empieza otra que
    // retoma lo hecho en la carpeta, una sola vez por vuelta.
    if (!nueva && !otra && SIN_CONVERSACION.test(`${t.eventos.at(-1)?.texto ?? ""} ${errores}`)) {
      await reanudar("No encontré la conversación anterior: empiezo una nueva que sigue donde quedó la tarea.");
      return undefined;
    }
    if (otra) {
      t.cuenta = otra;
      await reanudar(sinSesion ? "Esa cuenta ya no tiene la sesión iniciada: sigo con otra cuenta donde quedó." : "Esa cuenta se quedó sin uso: sigo con otra cuenta donde quedó.");
      return undefined;
    }
    return avisoCuenta(sinUso, sinSesion);
  }

  async function alCerrar(codigo: number | null) {
    await cerrarConsumo();
    procesos.delete(t.id);
    if (t.estado !== "trabajando") return;
    if (p.killed) {
      t.estado = "error";
      t.eventos.push({ tipo: "aviso", texto: "Detenida." });
      guardar(t);
      return;
    }
    let avisoSinUso: string | null = null;
    if (codigo !== 0 || t.eventos.at(-1)?.tipo === "error") {
      const aviso = await recuperarFallo();
      if (aviso === undefined) return;
      avisoSinUso = aviso;
    }
    await finalizar(codigo, avisoSinUso);
  }

  p.on("close", alCerrar);
}

/** La cuenta de la tarea perdió la sesión (la desconectaron o venció). */
const SIN_SESION = /not logged in|please run \/login|invalid authentication|token (has )?(expired|been revoked)|401 unauthorized/i;

/** Claude Code o Codex no encuentran la conversación que se les pidió retomar. */
const SIN_CONVERSACION = /no conversation found|(session|thread|conversation)[^.\n]{0,40}not found/i;

/** Las cuentas que ya se quedaron sin uso en la vuelta actual de cada tarea. */
const probadasPorTarea = new Map<string, Set<string>>();

/** La siguiente cuenta con sesión para una tarea cuya cuenta se quedó sin uso (null si no hay otra). */
async function otraCuentaConSesion(t: Tarea, tipo: "claude" | "chatgpt"): Promise<string | null> {
  const probadas = probadasPorTarea.get(t.id) ?? new Set<string>();
  probadas.add(t.cuenta ?? TERMINAL);
  probadasPorTarea.set(t.id, probadas);
  for (const id of otrasCuentas(leerLista()[tipo], probadas)) {
    probadas.add(id);
    if (await (tipo === "claude" ? sesionClaude(id) : sesionChatgpt(id))) return id;
  }
  return null;
}

/** El pedido para retomar con otra cuenta: lo que se pidió y que mire lo que ya está hecho en la carpeta. */
function pedidoParaOtraCuenta(t: Tarea, pedido: string): string {
  const original = t.pedidos.length > 1 && pedido !== t.pedidos[0] ? `Pedido inicial de la tarea: ${t.pedidos[0]}\n\nÚltimo pedido: ${pedido}` : `Pedido: ${pedido}`;
  return `Retoma una tarea que empezó otra sesión (otro modelo u otra cuenta). Lo que ya hizo está en esta carpeta: revísalo con git status y git diff antes de seguir, no lo rehagas desde cero, y termina lo que falte.\n\n${original}`;
}

/** La cuenta con margen para ese modelo; Nemotron y los de esta PC no usan ninguna. */
async function cuentaPara(modelo: string): Promise<string | undefined> {
  const lado = ladoDe(modelo);
  return lado === "libre" ? undefined : cuentaConMargen(lado);
}

/** Una tarea en la PC: sin copia ni rama, en la carpeta de la persona y con permisos en automático. */
async function nuevaTareaPc(d: PedidoCambio): Promise<Tarea> {
  if (ladoDe(d.modelo) !== "claude") throw new ErrorPedido("«Esta PC» trabaja con Claude Code: elige un modelo de Claude.");
  const id = randomBytes(5).toString("hex");
  const cuenta = await cuentaConMargen("claude");
  const t: Tarea = { id, repo: REPO_PC, rama: "", worktree: os.homedir(), base: "", ramaBase: "", pc: true, sesion: randomUUID(), cuenta, modelo: d.modelo, nivel: d.nivel, rapido: d.rapido, ultracode: d.ultracode, permisos: "auto", pedidos: [], estado: "trabajando", eventos: [], creada: new Date().toISOString() };
  tareas.set(id, t);
  vuelta(t, d.pedido, true, d.imagenes);
  return t;
}

async function reposParaCambios() {
  const c = leerConfigRepos();
  const disponibles = repos(c);
  const elegidos = await conReposPropios(disponibles, c.repos ?? {}, rutaGeeper());
  return reposParaMapas(disponibles, elegidos, rutaGeeper());
}

async function destinoCambio(nombre: string, tarea?: Tarea) {
  const c = leerConfigRepos();
  const activos = repos(c);
  const raiz = Object.hasOwn(activos, nombre) ? activos[nombre] : undefined;
  const elegidos = await conReposPropios(raiz ? { [nombre]: raiz } : {}, c.repos ?? {}, rutaGeeper());
  if (!raiz || !elegidoParaMapas(nombre, raiz, elegidos, rutaGeeper())) {
    throw new ErrorPedido(`«${nombre}» no está habilitado para cambios. Revisa Administrar repos.`);
  }
  const problema = await impedimentoGit(raiz) ?? (tarea && !tarea.pr && await impedimentoTarea(raiz, tarea));
  if (problema) throw new ErrorPedido(problema);
  return raiz;
}

/** Conserva las decisiones y la respuesta final sin reenviar comandos, trazas ni adjuntos. */
function contextoIntegrado(t: Tarea): string {
  const turnos = t.eventos.flatMap(e => {
    if (e.tipo === "aviso" && e.texto.startsWith("Tú: ")) return [e.texto.slice(0, 2000)];
    if (e.tipo === "texto" || (e.tipo === "fin" && e.texto !== "Terminado.")) return [`Asistente: ${e.texto}`];
    return [];
  });
  const inicial = turnos[0]?.startsWith("Tú: ") ? turnos.shift() : "";
  return [t.antecedente?.slice(-1800), inicial, turnos.join("\n").slice(-8000)].filter(Boolean).join("\n");
}

async function nuevaTarea(d: PedidoCambio, origen?: Tarea): Promise<Tarea> {
  const raiz = await destinoCambio(d.repo);
  const id = randomBytes(5).toString("hex");
  const rama = `shady/${id}`;
  const worktree = path.join(DATOS, "worktrees", `${d.repo}-${id}`);
  const base = (await git(raiz, ["rev-parse", "HEAD"])).stdout.trim();
  const ramaBase = (await git(raiz, ["rev-parse", "--abbrev-ref", "HEAD"])).stdout.trim();
  if (origen) {
    const referencia = origen.commitIntegrado ?? `refs/heads/${origen.rama}`;
    if (ramaBase !== origen.ramaBase || (await git(raiz, ["merge-base", "--is-ancestor", referencia, base])).codigo !== 0) {
      throw new ErrorPedido(`Para continuar, vuelve a la rama ${origen.ramaBase} con los cambios integrados.`);
    }
  }
  mkdirSync(path.dirname(worktree), { recursive: true });
  const r = await git(raiz, ["worktree", "add", "-b", rama, worktree, base]);
  if (r.codigo !== 0) throw new Error(`No pude crear la copia aparte: ${r.stderr.trim()}`);
  // La cuenta con margen al empezar; las vueltas siguientes siguen en la misma (ahí está la conversación).
  const cuenta = await cuentaPara(d.modelo);
  const t: Tarea = { id, repo: d.repo, rama, worktree, base, ramaBase, sesion: randomUUID(), cuenta, modelo: d.modelo, nivel: d.nivel, rapido: d.rapido, ultracode: d.ultracode, permisos: d.permisos, pedidos: [], estado: "trabajando", eventos: [], creada: new Date().toISOString() };
  if (d.arreglarMapa && d.permisos !== "plan") t.arreglo = iniciarArreglo();
  if (origen) {
    t.antecedente = contextoIntegrado(origen);
    t.eventos.push({ tipo: "aviso", texto: `Continuación de la sesión integrada ${origen.id} en ${ramaBase}.` });
  }
  t.pedidos.push(d.pedido);
  t.eventos.push({ tipo: "aviso", texto: `Tú: ${textoVisible(d)}` });
  t.preparando = true;
  tareas.set(id, t);
  guardar(t);
  // Primero las dependencias, sin modelo (no gasta tokens); después el agente. La respuesta no espera la instalación.
  void prepararCopia(t).finally(() => arrancar(t, d.imagenes));
  return t;
}

const esDePr = (t: Tarea): t is Tarea & { pr: PrTarea } => !!t.pr;
const prs = flujoPr<Tarea>({ viva: (t) => tareas.get(t.id) === t, raiz: (t) => repos()[t.repo], guardar, confirmar: confirmarCopia });
/** La última respuesta del agente (el plan o lo que hizo). */
const ultimoTexto = (t: Tarea) => t.eventos.findLast((e) => e.tipo === "texto" || (e.tipo === "fin" && e.texto !== "Terminado."))?.texto ?? "";
/** El modelo más capaz planea y el normal implementa. */
const modeloPr = (con: ConQuien, planea: boolean) => (con === "chatgpt" ? "chatgpt:auto" : planea ? "opus" : "sonnet") satisfies ModeloCambio;

const abriendoPr = new Set<string>();
/** Abre un PR del tablero: la IA lo revisa en una copia aparte, sin cambiar nada, y escribe el plan. */
async function abrirPr(cuerpo: unknown): Promise<Respuesta> {
  const { producto, numero, con } = PedidoPr.parse(cuerpo);
  const previa = [...tareas.values()].find((t) => t.pr?.producto === producto && t.pr.numero === numero && t.estado !== "integrada" && t.estado !== "descartada");
  if (previa) return [200, resumen(previa)];
  const clavePr = `${producto}-${numero}`;
  if (abriendoPr.has(clavePr)) return [409, { error: "Ya estoy abriendo ese PR." }];
  abriendoPr.add(clavePr);
  try {
    const raiz = await destinoCambio(producto);
    const id = randomBytes(5).toString("hex");
    const rama = `shady/${id}`;
    const worktree = path.join(DATOS, "worktrees", `${producto}-pr${numero}-${id}`);
    mkdirSync(path.dirname(worktree), { recursive: true });
    const { datos, sha } = await copiaDelPr(raiz, id, rama, worktree, { producto, numero });
    const modelo = modeloPr(con, true);
    const pedido = `Terminar el PR #${numero}: ${datos.title}`;
    const t: Tarea = {
      id, repo: producto, rama, worktree, base: sha, ramaBase: datos.baseRefName, sesion: randomUUID(), cuenta: await cuentaPara(modelo), modelo, permisos: "plan",
      pedidos: [pedido], estado: "trabajando", eventos: [{ tipo: "aviso", texto: pedido }], creada: new Date().toISOString(),
      pr: { producto, numero, titulo: datos.title, cabeza: datos.headRefName, base: datos.baseRefName, sha, fase: "plan" },
    };
    tareas.set(id, t);
    vuelta(t, pedidoPlan(numero, datos, refBasePr(id)), true, undefined, false, true);
    return [202, resumen(t)];
  } finally {
    abriendoPr.delete(clavePr);
  }
}

/** Aprobar el plan, pedir un ajuste o que arregle lo que falló: otra vuelta de la IA sobre el mismo PR. */
async function seguirPr(t: Tarea & { pr: PrTarea }, accion: "aprobar" | "pedir" | "arreglar", texto: string | undefined, con: ConQuien): Promise<Respuesta> {
  const { pr } = t;
  if (!["plan", "implementar", "revisar"].includes(pr.fase)) return [409, { error: "Espera a que termine este paso." }];
  if (accion === "aprobar" && (pr.fase !== "plan" || !pr.plan || t.estado !== "lista")) return [409, { error: "Todavía no hay un plan para aprobar." }];
  if (accion === "pedir" && !texto) return [400, { error: "Escribe qué quieres ajustar." }];
  const raiz = await destinoCambio(t.repo, t);
  const planea = pr.fase === "plan" && accion !== "aprobar";
  const venia = t.estado;
  t.estado = "trabajando";
  let d: PedidoCambio;
  try {
    const pedido = !planea ? await prs.prepararCambios(t, texto)
      : pr.plan ? pedidoAjustePlan(texto ?? "Revísalo de nuevo con el código de ahora.") : pedidoPlan(pr.numero, await leerPr(raiz, pr), refBasePr(t.id));
    const visible = texto ?? (accion === "aprobar" ? "Plan aprobado: hazlo." : "Sigue y arregla lo que falta.");
    // Pudo detenerse o descartarse mientras se preparaba.
    if ((t.estado as Tarea["estado"]) !== "trabajando" || tareas.get(t.id) !== t) return [200, resumen(t)];
    if (!planea) Object.assign(pr, { fase: "implementar", problema: undefined, arreglable: undefined, fallos: undefined, sinPruebas: undefined });
    d = PedidoCambio.parse({ modo: "cambiar", repo: t.repo, tarea: t.id, pedido, visible, modelo: modeloPr(con, planea), cambiarModelo: true, permisos: planea ? "plan" : "auto" });
  } catch (e) {
    if (t.estado === "trabajando") t.estado = venia;
    guardar(t);
    throw e;
  }
  // En la cola queda guardado: si el servicio se apaga instalando, al volver lo hace igual.
  t.cola = [d];
  guardar(t);
  // La respuesta no espera la instalación.
  void (planea ? Promise.resolve() : prepararCopia(t)).then(() => continuarTarea(t, d, true)).catch((e: unknown) => {
    if (tareas.get(t.id) !== t || t.estado !== "trabajando") return;
    t.estado = "error";
    t.eventos.push({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    guardar(t);
  });
  return [202, resumen(t)];
}

/** /prs (abrir uno) y /prs/<id>/<aprobar|pedir|arreglar|integrar>. */
async function atenderPrs({ partes, metodo, cuerpo }: Entrada): Promise<Respuesta | null> {
  if (partes[0] !== "prs" || metodo !== "POST") return null;
  if (partes.length === 1) return abrirPr(await cuerpo());
  const t = tareas.get(partes[1] ?? "");
  if (!t || !esDePr(t)) return [404, { error: "No existe esa tarea." }];
  const { texto, con, sinPruebas } = PedidoAccionPr.parse(await cuerpo());
  if (t.estado !== "lista" && t.estado !== "error") return [409, { error: "Espera a que termine este paso." }];
  const accion = partes[2];
  if (accion === "integrar") {
    if (t.pr.fase !== "revisar" || t.estado !== "lista") return [409, { error: "Todavía no está listo para integrar." }];
    prs.integrar(t, sinPruebas);
    return [202, resumen(t)];
  }
  if (accion === "aprobar" || accion === "pedir" || accion === "arreglar") return seguirPr(t, accion, texto, con);
  return null;
}

const comprobaciones = new Map<string, AbortController>();

/** Devuelve true cuando arrancó otra vuelta o se interrumpió la tarea. */
async function avanzarMapa(t: Tarea, primera: boolean, imagenes?: Contexto["imagenes"]): Promise<boolean> {
  const estado = t.arreglo;
  if (!estado) return false;
  t.estado = "trabajando";
  const corte = new AbortController();
  comprobaciones.set(t.id, corte);
  t.eventos.push({ tipo: "aviso", texto: "Archify está comprobando la copia de trabajo…" });
  guardar(t);
  try {
    const lista = await comprobarCopia(t.worktree, t.repo, corte.signal);
    if (corte.signal.aborted || tareas.get(t.id) !== t) return true;
    if (!primera && t.cola?.length) return false;
    const lote = siguienteLote(estado, lista, t.modelo);
    t.eventos.push({ tipo: lote.regresion ? "error" : "aviso", texto: lote.aviso });
    if (lote.regresion) {
      t.integrarAlTerminar = false;
      t.estado = "error";
      guardar(t);
      return true;
    }
    if (lote.pedido) {
      vuelta(t, lote.pedido, primera, imagenes, false, true);
      return true;
    }
    delete t.arreglo;
    t.preparando = undefined;
    t.estado = "lista";
    guardar(t);
    return false;
  } catch (e) {
    if (corte.signal.aborted || tareas.get(t.id) !== t) return true;
    t.estado = "error";
    t.eventos.push({ tipo: "error", texto: e instanceof Error ? e.message : "No pude medir el avance con Archify." });
    guardar(t);
    return true;
  } finally {
    comprobaciones.delete(t.id);
  }
}

function arrancar(t: Tarea, imagenes?: Contexto["imagenes"]) {
  if (t.estado !== "trabajando" || !t.preparando) return;
  if (t.arreglo) return void avanzarMapa(t, true, imagenes);
  try {
    vuelta(t, t.pedidos[0] ?? "", true, imagenes, false, true);
  } catch (e) {
    t.eventos.push({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    t.estado = "error";
    guardar(t);
  }
}

/** Lee un JSON; null si no está o no se entiende. */
function leerJson(ruta: string): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(ruta, "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

const RUTA_MCP = (id: string) => path.join(DATOS, "mcp", `${id}.json`);

/**
 * Los conectores de la tarea en un archivo privado (pueden llevar claves): los de la persona, los del repo y los de
 * su carpeta, menos los que no sirven para código. Si no se pueden leer, la tarea usa los de siempre.
 */
function archivoMcp(t: Tarea): string | undefined {
  const usuario = leerJson(path.join(os.homedir(), ".claude.json"));
  if (!usuario) return undefined;
  const raiz = repos()[t.repo];
  const proyectos = (usuario?.projects ?? {}) as Record<string, { mcpServers?: Record<string, unknown> }>;
  const delRepo = leerJson(path.join(t.worktree, ".mcp.json"))?.mcpServers as Record<string, unknown> | undefined;
  const config = mcpParaTareas(usuario?.mcpServers as Record<string, unknown> | undefined, raiz ? proyectos[raiz]?.mcpServers : undefined, delRepo);
  try {
    mkdirSync(path.dirname(RUTA_MCP(t.id)), { recursive: true, mode: 0o700 });
    writeFileSync(RUTA_MCP(t.id), JSON.stringify(config), { mode: 0o600 });
    return RUTA_MCP(t.id);
  } catch (e) {
    console.warn("[shady] no pude escribir los conectores de la tarea", e instanceof Error ? e.message : e);
    return undefined;
  }
}

/** Instala las dependencias de la copia aparte con pnpm o npm (reusa lo ya bajado). Si falla, el agente lo intenta. */
async function prepararCopia(t: Tarea) {
  const hay = (f: string) => existsSync(path.join(t.worktree, f));
  const instalar = hay("node_modules") ? null
    : hay("pnpm-lock.yaml") ? ["pnpm", "install", "--frozen-lockfile", "--prefer-offline", "--reporter=silent"]
    : hay("package-lock.json") ? ["npm", "ci", "--prefer-offline", "--no-audit", "--no-fund", "--silent"] : null;
  if (!instalar) return;
  t.eventos.push({ tipo: "aviso", texto: "Preparando la copia aparte…" });
  guardar(t);
  await correr(instalar[0]!, instalar.slice(1), { cwd: t.worktree, permitirFallo: true, timeout: 600_000, signal: null })
    .catch((e: unknown) => console.warn("[shady] no pude instalar las dependencias de la copia", e instanceof Error ? e.message : e));
}

async function diff(t: Tarea): Promise<string> {
  await git(t.worktree, ["add", "-A", "--intent-to-add"]);
  const r = await git(t.worktree, ["diff", t.base]);
  return r.stdout.length > 200_000 ? `${r.stdout.slice(0, 200_000)}\n[…recortado]` : r.stdout;
}

/** Si alguien hace un commit justo mientras se calcula, se vuelve a intentar un par de veces. */
async function integrarEncimaConReintento(raiz: string, rama: string, mensaje: string) {
  let r = await integrarEncima(raiz, rama, mensaje);
  for (let i = 0; i < 2 && !r.ok && r.motivo === "movido"; i++) r = await integrarEncima(raiz, rama, mensaje);
  return r;
}

/** Lo que se le pide al agente cuando su rama choca con cambios nuevos del repo. */
const RESOLVER = (rama: string) => `Mientras trabajabas, ${rama} recibió otros cambios y ahora chocan con los tuyos: ya empecé a mezclar ${rama} en tu copia y quedaron conflictos (git status los muestra). Resuélvelos conservando lo que ya está en ${rama} y sumando lo tuyo; si los dos hacen lo mismo, quédate con lo de ${rama} y agrega sólo lo que falte. Comprueba que compile (pnpm typecheck si existe) y termina el merge con git commit --no-edit. No cambies nada más.`;

/** Los hooks pueden imprimir código o secretos. Muestra la causa sin volcar su salida. */
function motivoCommit(salida: string): string {
  if (/commit-msg|invalid commit message|commitlint/i.test(salida)) return "El repositorio rechazó el formato del mensaje del commit.";
  if (/identity unknown|auto-detect email/i.test(salida)) return "Revisa el nombre y el correo de Git en el repositorio.";
  if (/index\.lock/i.test(salida)) return "El índice de Git está bloqueado. Comprueba si hay otra operación en curso.";
  if (/pre-commit|lint-staged|eslint|prettier/i.test(salida)) return "Fallaron las validaciones previas al commit del repositorio.";
  if (/failed to sign|gpg failed/i.test(salida)) return "Git no pudo firmar el commit. Revisa la configuración de firma.";
  if (/permission denied|read-only file system/i.test(salida)) return "Git no tiene permiso de escritura en la copia de la tarea.";
  return "Git no pudo guardar los cambios.";
}

/** Guarda en la rama de la copia lo que el agente dejó sin commit. */
async function confirmarCopia(t: Tarea, mensaje: string) {
  const sucio = await git(t.worktree, ["status", "--porcelain"]);
  if (sucio.codigo !== 0) throw new ErrorPedido("No pude revisar la copia de la tarea.");
  // Un merge resuelto puede no dejar diferencias y aun así falta cerrarlo.
  if (sucio.stdout.trim() || (await git(t.worktree, ["rev-parse", "-q", "--verify", "MERGE_HEAD"])).codigo === 0) {
    const agregar = await git(t.worktree, ["add", "-A"]);
    if (agregar.codigo !== 0) throw new ErrorPedido("No pude preparar los cambios de la tarea. La copia sigue disponible.");
    // El pedido puede empezar en mayúscula, incluir adjuntos o contener datos privados.
    const guardar = await git(t.worktree, ["commit", "-m", mensaje]);
    if (guardar.codigo !== 0) {
      const motivo = motivoCommit(guardar.stderr + "\n" + guardar.stdout);
      throw new ErrorPedido(`${motivo} Los cambios siguen en la copia de la tarea.`);
    }
  }
}

/**
 * Integra la rama de la tarea en el repo. Si choca con cambios nuevos, mezcla primero esos cambios en la copia
 * aparte; si hay conflictos, la IA los resuelve y la tarea se integra sola al terminar. Devuelve qué pasó.
 */
async function integrar(t: Tarea): Promise<string> {
  const raiz = await destinoCambio(t.repo, t);
  await confirmarCopia(t, `chore(shady): aplica los cambios de la tarea ${t.id}`);
  const rama = (await git(raiz, ["rev-parse", "--abbrev-ref", "HEAD"])).stdout.trim();
  if (rama !== t.ramaBase) throw new ErrorPedido(`El repo ahora está en la rama ${rama}, no en ${t.ramaBase}. Vuelve a ${t.ramaBase} para integrar; los cambios siguen en ${t.rama}.`);
  const m = await git(raiz, ["merge", "--no-ff", "--no-edit", t.rama]);
  if (m.codigo === 0) return terminarIntegracion(t, raiz);
  const salida = `${m.stdout}\n${m.stderr}`;
  if (/CONFLICT|conflict/.test(salida)) await git(raiz, ["merge", "--abort"]);
  else {
    // Otra sesión tiene sin guardar los mismos archivos: se integra como lo haría otra sesión de VS Code,
    // poniendo lo de la tarea encima de lo suyo (y lo suyo sigue sin guardar).
    const e = await integrarEncimaConReintento(raiz, t.rama, `Merge branch '${t.rama}'`);
    if (e.ok) {
      const msg = await terminarIntegracion(t, raiz);
      return e.mezclados.length ? `${msg} Se juntó con lo que otra sesión tenía sin guardar en ${e.mezclados.length} archivo(s); eso sigue sin guardar.` : msg;
    }
    if (e.motivo === "choque") throw new ErrorPedido(`No pude integrar: lo que otra sesión tiene sin guardar choca línea a línea con esta tarea en ${e.archivos.slice(0, 3).join(", ")}${e.archivos.length > 3 ? "…" : ""}. Cuando esa sesión guarde, vuelve a pulsar «Integrar».`);
    if (e.motivo === "movido") throw new ErrorPedido("El repo cambió mientras integraba. Vuelve a pulsar «Integrar».");
    // «conflicto»: choca con lo ya guardado; sigue como un merge con conflictos.
  }
  // Choca con cambios nuevos: se traen a la copia aparte.
  const traer = await git(t.worktree, ["merge", "--no-edit", t.ramaBase]);
  if (traer.codigo === 0) {
    const otra = await git(raiz, ["merge", "--no-ff", "--no-edit", t.rama]);
    if (otra.codigo === 0) return terminarIntegracion(t, raiz);
    if (/CONFLICT|conflict/.test(`${otra.stdout}\n${otra.stderr}`)) await git(raiz, ["merge", "--abort"]);
    else if ((await integrarEncimaConReintento(raiz, t.rama, `Merge branch '${t.rama}'`)).ok) return terminarIntegracion(t, raiz);
    throw new ErrorPedido(`No se pudo integrar. Los cambios quedan en la rama ${t.rama}.`);
  }
  t.integrarAlTerminar = true;
  vuelta(t, RESOLVER(t.ramaBase), false, undefined);
  t.eventos.push({ tipo: "aviso", texto: "Chocaba con cambios nuevos: estoy juntando las dos versiones y la integro sola al terminar." });
  guardar(t);
  return "Chocaba con cambios nuevos de Geeper. La IA está juntando las dos versiones y la integra sola al terminar.";
}

async function terminarIntegracion(t: Tarea, raiz: string): Promise<string> {
  pararPrueba(t.id);
  await git(raiz, ["worktree", "remove", "--force", t.worktree]);
  const commit = await git(raiz, ["rev-parse", "--verify", `refs/heads/${t.rama}`]);
  if (commit.codigo === 0) t.commitIntegrado = commit.stdout.trim();
  t.estado = "integrada";
  guardar(t);
  actualizarMapaTrasIntegrar(t.repo, raiz);
  // Integrar es la mejor señal de que el cambio salió bien; descartarlo, de que no.
  calificar(rendimiento, t.modelo, "repo", 1);
  guardarRendimiento();
  return `Integrado en ${t.ramaBase}. No se subió nada.`;
}

/** «Probar ahora»: Geeper con los cambios de la tarea, en otro puerto y con una copia de los datos. Una a la vez. */
const PUERTO_PRUEBA = 3330;
let prueba: { id: string; proceso: ChildProcess; url: string } | null = null;

function pararPrueba(id?: string) {
  if (!prueba || (id && prueba.id !== id)) return;
  try { process.kill(-prueba.proceso.pid!, "SIGTERM"); } catch { /* ya terminó */ }
  prueba = null;
}

async function probar(t: Tarea): Promise<string> {
  if (t.repo !== "geeper") throw new ErrorPedido("«Probar ahora» sólo está para Geeper por ahora.");
  if (!existsSync(t.worktree)) throw new ErrorPedido("Ya no está la copia aparte de esta tarea.");
  if (prueba?.id === t.id) return prueba.url;
  pararPrueba();
  // Lo que necesita para arrancar (rápido: pnpm reusa lo ya bajado).
  const instalar = await correr("pnpm", ["install", "--frozen-lockfile", "--prefer-offline"], { cwd: t.worktree, permitirFallo: true, timeout: 600_000, signal: null });
  if (instalar.codigo !== 0) throw new ErrorPedido(`No pude preparar la prueba: ${instalar.stderr.trim().split("\n").slice(-2).join(" ").slice(0, 300)}`);
  // Una copia de tus datos: lo que hagas en la prueba no cambia tus proyectos.
  const datos = path.join(DATOS, "prueba");
  rmSync(datos, { recursive: true, force: true });
  mkdirSync(datos, { recursive: true });
  const db = path.join(datos, "geeper.db");
  if (existsSync(rutaBaseDatos())) { const origen = new DatabaseSync(rutaBaseDatos(), { readOnly: true }); try { await backup(origen, db); } finally { origen.close(); } }
  const entorno = { ...process.env, GEEPER_DATA: datos, GEEPER_DB: db, GPU_LOCK: path.join(datos, "gpu.lock"), GEEPER_ARTCRAFT_SIN_PUERTA: "1" };
  await correr("pnpm", ["exec", "prisma", "db", "push", "--skip-generate", "--accept-data-loss"], { cwd: t.worktree, env: entorno, permitirFallo: true, timeout: 120_000, signal: null });
  const proceso = spawn("pnpm", ["exec", "next", "dev", "--hostname", "127.0.0.1", "--port", String(PUERTO_PRUEBA)], {
    cwd: t.worktree, env: entorno, stdio: "ignore", detached: true,
  });
  proceso.unref();
  const url = `http://127.0.0.1:${PUERTO_PRUEBA}`;
  prueba = { id: t.id, proceso, url };
  proceso.once("exit", () => { if (prueba?.proceso === proceso) prueba = null; });
  for (let i = 0; i < 180; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    if (prueba?.proceso !== proceso) throw new ErrorPedido("La prueba se cerró al arrancar. Pídele a la IA que revise que Geeper arranque con sus cambios.");
    try {
      const r = await fetch(`${url}/api/trabajos/activos`, { signal: AbortSignal.timeout(60_000) });
      if (r.status < 500) return url;
    } catch { /* todavía arrancando */ }
  }
  pararPrueba(t.id);
  throw new ErrorPedido("La prueba tardó demasiado en arrancar.");
}

function pararAgente(t: Tarea) {
  comprobaciones.get(t.id)?.abort();
  delete t.arreglo;
  cancelarCola(t);
  t.integrarAlTerminar = false;
  if (esDePr(t)) prs.soltar(t);
  if (t.estado === "trabajando" && !procesos.has(t.id) && !preparandoModelo.has(t.id)) {
    t.estado = "error";
    t.eventos.push({ tipo: "aviso", texto: "Detenida." });
  }
  guardar(t);
  preparandoModelo.get(t.id)?.abort();
  procesos.get(t.id)?.kill("SIGTERM");
}

async function descartar(t: Tarea) {
  pararAgente(t);
  pararPrueba(t.id);
  // Una tarea en la PC no tiene copia ni rama: nunca se borra su carpeta (es la de la persona).
  const raiz = t.pc ? undefined : repos()[t.repo];
  if (raiz) {
    await git(raiz, ["worktree", "remove", "--force", t.worktree]);
    await git(raiz, ["branch", "-D", t.rama]);
    if (t.pr) await olvidar(raiz, t.id);
  }
  const venia = t.estado;
  t.estado = "descartada";
  guardar(t);
  if (venia === "lista") { calificar(rendimiento, t.modelo, "repo", -1); guardarRendimiento(); }
}

/** Borra la tarea de la lista; si no estaba integrada, también su copia aparte y su rama. */
async function borrar(t: Tarea) {
  if (t.estado !== "integrada" && t.estado !== "descartada") await descartar(t);
  if (t.estado === "integrada" && !t.pc && !t.pr && !t.publicacion) {
    const { id, repo, rama, ramaBase, estado, commitIntegrado } = t;
    const registro: Registro = { sinConversacion: true, id, repo, rama, ramaBase, estado, commitIntegrado };
    writeFileSync(rutaTarea(id), JSON.stringify(registro), { mode: 0o600 });
    registros.set(id, registro);
  } else rmSync(rutaTarea(t.id), { force: true });
  tareas.delete(t.id);
  clearTimeout(pendientes.get(t.id));
  pendientes.delete(t.id);
  rmSync(RUTA_MCP(t.id), { force: true });
}

/** Lo que sabe la charla con Claude de los repos que puede leer. */
function sistemaRepos(leer: Record<string, string>): string {
  const lista = Object.entries(leer).map(([n, r]) => `${n}: ${r}`).join("\n");
  return "Puedes leer (sólo leer) estos repos del dueño con Grep, Glob y Read. Si la pregunta es sobre su código, búscalo antes de responder " +
    "y cita archivo y línea; no adivines. Para ahorrar, busca primero con Grep/Glob y lee sólo las partes que necesitas. " +
    "Para cambiar algo, sugiere el modo «Cambiar un repo».\n" + lista;
}

/** Una respuesta con un modelo concreto (no «auto»). */
async function responderCon(motor: string, d: PedidoCharla, sistema: string, prompt: string): Promise<{ texto: string; motor: string }> {
  const { claude, chatgpt } = rutaDe(motor, { ollama: "" });
  if (claude) {
    // Claude puede buscar y leer (sólo leer) en los repos: responde con el código real, no de memoria.
    const disponibles = repos();
    const leer = necesitaRepos(d.mensajes, disponibles) ? disponibles : {};
    return { texto: await preguntarClaude(prompt, claude, { sistema: Object.keys(leer).length ? `${sistema}\n\n${sistemaRepos(leer)}` : sistema, json: false, nivel: d.nivel, rapido: d.rapido, imagenes: d.imagenes, leer: Object.values(leer) }), motor };
  }
  if (chatgpt) return { texto: await preguntarChatgpt(prompt, chatgpt, { sistema, json: false, nivel: d.nivel, rapido: d.rapido, imagenes: d.imagenes }), motor };
  if (d.imagenes?.length || d.nivel) throw new ErrorPedido("Elige Claude o ChatGPT para usar imágenes o ajustar el nivel.");
  if (motor.startsWith("nvidia:")) {
    return { texto: await preguntarNemotron(prompt, "pensar", { sistema, modelo: motor.slice("nvidia:".length) }), motor };
  }
  if (motor === "nemotron-ultra" || motor === "nemotron-lightning") {
    return { texto: await preguntarNemotron(prompt, motor === "nemotron-ultra" ? "pensar" : "rapido", { sistema }), motor };
  }
  // «local» usa el de siempre; si no, el modelo elegido de esta PC.
  const modelo = rutaDe(motor, { ollama: "" }).gguf ?? undefined;
  if (!modelo && !llamaDisponible()) throw new ErrorPedido("No hay IA local en esta computadora (llama.cpp) ni conexión con Nemotron.");
  const candado = await tomarGpu("ShadyAI: charla", { esperar: false });
  if (!candado) throw new ErrorPedido("La tarjeta de video está ocupada con otro trabajo. Prueba con Nemotron o espera un poco.");
  try {
    const extra = contextoLocal(d.mensajes.at(-1)?.texto ?? "");
    const texto = await preguntarLlama([sistema, extra, prompt].filter(Boolean).join("\n\n"), { timeout: modelo === DEEPSEEK_LIBRE ? ESPERA_DEEPSEEK : 300_000, modelo, json: false });
    if (!texto) throw new ErrorPedido("La IA de esta computadora no respondió. Prueba otra vez; si la charla ya es larga, empieza una charla nueva.");
    return { texto, motor: modelo ? motor : "local" };
  } finally {
    candado.liberar();
  }
}

/** Los modelos que hay hoy, para el automático (los mismos de `/estado`). */
async function disponibles() {
  const [claude, chatgpt, locales] = await Promise.all([modelosClaude(), modelosChatgpt(), modelosLocales()]);
  return { modelos: sinRedundancias([...claude, ...chatgpt, ...locales]).map((m) => m.id), nube: !!claveNvidia(), local: llamaDisponible() };
}

// Cómo rinde cada modelo (src/servicios/shady/rendimiento.ts): se guarda en un archivo y el Automático aprende de él.
const RUTA_RENDIMIENTO = path.join(DATOS, "rendimiento.json");
const rendimiento = leerRendimiento(existsSync(RUTA_RENDIMIENTO) ? readFileSync(RUTA_RENDIMIENTO, "utf8") : null);
function guardarRendimiento() {
  try {
    mkdirSync(DATOS, { recursive: true });
    writeFileSync(RUTA_RENDIMIENTO, JSON.stringify(rendimiento));
  } catch (e) {
    console.warn("[shady] no pude guardar el rendimiento", e);
  }
}

/** Responde con un modelo y anota cómo le fue (tiempo, fallo o negativa). */
async function medir(motor: string, clave: string, d: PedidoCharla, sistema: string, prompt: string) {
  const inicio = Date.now();
  try {
    const r = await responderCon(motor, d, sistema, prompt);
    const negativa = esNegativa(r.texto);
    const id = randomUUID();
    registrar(rendimiento, { motor: r.motor, clave, resultado: negativa ? "negativa" : "ok", ms: Date.now() - inicio, id });
    guardarRendimiento();
    return { ...r, negativa, rid: negativa ? undefined : id };
  } catch (e) {
    registrar(rendimiento, { motor, clave, resultado: "fallo" });
    guardarRendimiento();
    throw e;
  }
}

async function charlar(d: PedidoCharla): Promise<{ texto: string; motor: string; razon?: string; rid?: string }> {
  // Aunque la ventana ya recorta, la charla que llega se vuelve a ajustar para que quepa en el modelo.
  const mensajes = recortarCharla(d.mensajes).mensajes;
  const armado = promptCharla(mensajes);
  const { prompt } = armado;
  // «/nombre» al empezar: el modelo recibe las instrucciones de esa skill (los de charla no las cargan solos).
  const delaPersona = mensajes.at(-1);
  const pedida = delaPersona?.rol === "persona" ? skillDelMensaje(delaPersona.texto) : null;
  const pack = pedida && dePack(pedida.nombre);
  const skill = pack ?? (pedida ? leerSkill(pedida.nombre) : null);
  const sistema = skill ? sistemaConSkill(armado.sistema, skill) : armado.sistema;
  const c = clasificar(mensajes, d.imagenes?.length ?? 0);
  const clave = `${c.nivel}:${c.tipo}`;
  if (d.motor !== "auto" && d.motor !== AUTO_SIN_CENSURA) {
    const { negativa: _n, ...r } = await medir(d.motor, clave, d, sistema, prompt);
    void _n;
    return r;
  }
  // Automático: elige por pedido, en el orden que fue aprendiendo; si el elegido falla o se niega, salta al siguiente.
  const sinCensura = d.motor === AUTO_SIN_CENSURA;
  if (sinCensura) c.privado = false; // todo queda en esta PC: no hace falta avisarlo.
  if (sinCensura && c.imagenes) throw new ErrorPedido("Los modelos sin censura no ven imágenes: quita la imagen o elige Claude o ChatGPT.");
  const base = sinCensura ? rutaSinCensura(c, await disponibles(), d.evitar ?? []) : rutaAutomatica(c, await disponibles(), d.evitar ?? [], prompt.length);
  if (!base.length) {
    throw new ErrorPedido(sinCensura ? "No hay modelos sin censura en esta computadora: se agregan en LM Studio."
      : c.imagenes ? "Para ver imágenes conecta Claude o ChatGPT en «Cuentas»." : "No hay ningún modelo disponible: conecta una cuenta o prende la IA de esta computadora.");
  }
  const { ruta, aprendido, probando } = ordenarPorRendimiento(base, rendimiento, `${sinCensura ? "libre:" : ""}${clave}`);
  guardarRendimiento();
  const nota = [sinCensura ? "sin censura" : null, null, aprendido ? "por cómo ha rendido" : null, probando ? "probando otro para aprender" : null];
  async function probarMotores() {
    let ultimo: unknown;
    let negada: { texto: string; motor: string } | null = null;
    for (const [i, motor] of ruta.entries()) {
      try {
        // El nivel que eligió la persona sólo vale para Claude y ChatGPT; a los demás no se les pasa.
        const pedido = motor.startsWith("claude:") || motor.startsWith("chatgpt:") ? d : { ...d, nivel: undefined };
        const r = await medir(motor, clave, pedido, sistema, prompt);
        // Si se negó y hay otro, se le pregunta al siguiente; si todos se niegan, se muestra la primera negativa.
        if (r.negativa && i < ruta.length - 1) { negada ??= r; continue; }
        nota[1] = razonDe(c, i);
        return { texto: r.texto, motor: r.motor, rid: r.rid, razon: [...nota, negada ? "el anterior se negó" : null].filter(Boolean).join(" · ") };
      } catch (e) {
        ultimo = e;
        console.warn(`[shady] automático: ${motor} falló, sigo con el siguiente`, e instanceof Error ? e.message : e);
      }
    }
    if (negada) return { ...negada, razon: "todos se negaron" };
    throw ultimo instanceof Error ? ultimo : new ErrorPedido("Ningún modelo pudo responder.");
  }

  return probarMotores();
}

class ErrorPedido extends Error {}

/** Cuánto suele tardar una vuelta con este modelo (las últimas de todas sus tareas); si no hay, con cualquiera. */
function estimado(modelo: string): number | undefined {
  const de = (f: (t: Tarea) => boolean) => [...tareas.values()].filter(f).sort((a, b) => a.creada.localeCompare(b.creada)).flatMap((t) => t.duraciones ?? []).slice(-20);
  return mediana(de((t) => t.modelo === modelo)) ?? mediana(de(() => true));
}

const resumen = (t: Tarea) => ({ id: t.id, repo: t.repo, pc: !!t.pc, rama: t.rama, estado: t.estado, pedido: t.pedidos[0] ?? "", creada: t.creada, eventos: t.eventos.length, modelo: t.modelo, nivel: t.nivel, rapido: !!t.rapido, ultracode: !!t.ultracode, permisos: t.permisos ?? "edits", ayudantes: t.estado === "trabajando" ? (t.ayudantes?.length ?? 0) : 0, ayudantesTotal: t.ayudantesTotal ?? 0,
  ...(t.estado === "trabajando" ? { inicio: t.inicio, estimado: estimado(t.modelo) } : {}), prueba: prueba?.id === t.id ? prueba.url : undefined,
  ...(t.cola?.length ? { enCola: t.cola.map(d => textoVisible(d).slice(0, 180)) } : {}),
  ...(t.publicacion ? { urlPr: t.publicacion.url } : {}),
  ...(t.pr ? { pr: { ...t.pr, plan: undefined, resumen: undefined } } : {}),
  ...(t.tokens ? { tokens: t.tokens } : {}),
  ...(t.contexto ? { contexto: t.contexto } : {}) });

async function leerCuerpo(req: http.IncomingMessage): Promise<unknown> {
  let s = "";
  req.setEncoding("utf8");
  for await (const c of req) {
    s += c;
    if (s.length > 18_200_000) throw new ErrorPedido("Pedido demasiado largo.");
  }
  return s ? JSON.parse(s) : {};
}

function autorizado(req: http.IncomingMessage): boolean {
  if (req.headers.origin) return false; // Sólo el servidor de Geeper, nunca un navegador directo.
  const dada = Buffer.from(String(req.headers["x-shady-token"] ?? ""));
  const buena = Buffer.from(CLAVE);
  return dada.length === buena.length && timingSafeEqual(dada, buena);
}

type Respuesta = [number, unknown];
/** Lo que se sabe de un pedido ya leído: lo atiende la primera ruta que lo reconoce y, si ninguna, responde `null`. */
interface Entrada { url: URL; partes: string[]; metodo: string; cuerpo: () => Promise<unknown> }

async function atenderEstado(): Promise<Respuesta> {
  const [claude, chatgpt, locales, conCodex] = await Promise.all([modelosClaude(), modelosChatgpt(), modelosLocales(), haySuscripcionChatgpt()]);
  return [200, {
    version: VERSION_SHADY, trabajando: [...tareas.values()].some((t) => t.estado === "trabajando"),
    repos: Object.keys(await reposParaCambios()), nube: !!claveNvidia(), local: llamaDisponible(),
    modelos: [...claude, ...chatgpt, ...locales, ...opcionesCatalogo().filter((o) => !o.id.startsWith("claude:") || claude.length > 0)],
    nuevosModelos: nuevosCatalogo(),
    claude: await hayClaudeCode(),
    codex: conCodex,
    codigo: rutaCodex() ? [...(claveNvidia() ? ["nemotron-ultra", "nemotron-lightning", ...opcionesCatalogo().map(m => m.id).filter(id => id.startsWith("nvidia:"))] : []), ...locales.map((m) => m.id).filter(sirveParaCodigo)] : [],
    rendimiento: resumenRendimiento(rendimiento),
  }];
}

async function atenderVoto(cuerpo: () => Promise<unknown>): Promise<Respuesta> {
  const v = z.object({ rid: z.string().uuid(), voto: z.union([z.literal(1), z.literal(-1), z.literal(0)]) }).parse(await cuerpo());
  if (!votar(rendimiento, v.rid, v.voto)) return [404, { error: "Esa respuesta ya no se puede votar." }];
  guardarRendimiento();
  return [200, { ok: true }];
}

async function atenderCharla(cuerpo: () => Promise<unknown>): Promise<Respuesta> {
  const pedido = PedidoCharla.parse(await cuerpo());
  try {
    return [200, await charlar(pedido)];
  } catch (e) {
    // «Contexto excedido» de cualquier modelo llega como una frase que dice qué hacer, no como JSON crudo.
    if (e instanceof Error && errorLegible(e.message) === TEXTO_ERROR_CONTEXTO) throw new ErrorPedido(TEXTO_ERROR_CONTEXTO);
    throw e;
  }
}

/** El harness y los packs de skills: leer cómo están y cambiarlos. */
async function atenderAjustes(ruta: string, metodo: string, cuerpo: () => Promise<unknown>): Promise<Respuesta | null> {
  if (ruta === "/harness" && metodo === "GET") return [200, await estadoHarness()];
  if (ruta === "/harness" && metodo === "POST") {
    configurarHarness(await cuerpo());
    return [200, await estadoHarness()];
  }
  if (ruta === "/packs" && metodo === "GET") return [200, estadoPacks()];
  if (ruta === "/packs" && metodo === "POST") return [200, cambiarPacks(await cuerpo())];
  return null;
}

const datosPublicar = { repos: reposParaCambios, cambios: cambiosPublicables, guardar: guardarCambio, error: (m: string) => new ErrorPedido(m) };

/** La lista de repos: verla, sumar uno, quitarlo, sus pendientes y publicar (rutas-publicar.ts). */
async function atenderRepos({ url, metodo, cuerpo }: Entrada): Promise<Respuesta | null> {
  const ruta = url.pathname;
  if (metodo === "GET" && ruta === "/repos") return [200, await listaRepos()];
  const publicacion = await atenderPublicacion(url, metodo, cuerpo, datosPublicar);
  if (publicacion) return publicacion;
  if (metodo === "POST" && ruta === "/repos") {
    await agregarRepo(await cuerpo());
    return [200, await listaRepos()];
  }
  if (metodo === "POST" && ruta === "/repos/quitar") {
    quitarRepo(await cuerpo());
    return [200, await listaRepos()];
  }
  return null;
}

/** La charla, los modelos y la lista de repos: lo que no es de una tarea. */
async function atenderGeneral(entrada: Entrada): Promise<Respuesta | null> {
  const { url, metodo, cuerpo } = entrada;
  const ruta = url.pathname;
  const ajustes = await atenderAjustes(ruta, metodo, cuerpo);
  if (ajustes) return ajustes;
  if (metodo === "GET" && ruta === "/estado") return atenderEstado();
  if (metodo === "POST" && ruta === "/charla/voto") return atenderVoto(cuerpo);
  if (metodo === "POST" && ruta === "/charla") return atenderCharla(cuerpo);
  if (ruta.startsWith("/catalogo")) return atenderCatalogo(metodo, ruta, cuerpo);
  return atenderRepos(entrada);
}

/** Lo que se muestra de un pedido: lo que escribió la persona, sin el contenido del archivo que adjuntó. */
const textoVisible = (d: PedidoCambio) => (d.visible === undefined ? d.pedido : `${d.visible || "(archivo adjunto)"} 📎`);

/** Por qué no se puede atender un pedido de cambio (o null si se puede). */
function rechazoCambio(d: PedidoCambio, previa: Tarea | undefined, pc: boolean, enPc: boolean): Respuesta | null {
  if (pc !== enPc) return [403, { error: pc ? "Lo que trabaja en toda la PC sólo se pide desde la PC." : "Esa ruta es sólo para «Esta PC»." }];
  if (d.arreglarMapa && (pc || d.tarea)) return [400, { error: "Arreglar todo requiere una nueva tarea en un repositorio." }];
  if (d.tarea && !previa) return [404, { error: "No existe esa tarea." }];
  return null;
}

/** Seguir una tarea ya integrada: otra tarea nueva que parte de ella, con sus mismos ajustes salvo los que cambien. */
async function continuarIntegrada(d: PedidoCambio, previa: Tarea | undefined, pc: boolean): Promise<Respuesta> {
  if (!previa || pc || previa.estado !== "integrada" || d.repo !== previa.repo) {
    return [409, { error: "Solo puedes continuar una sesión integrada del mismo repositorio." }];
  }
  return [202, resumen(await nuevaTarea({
    ...d, modelo: d.cambiarModelo ? d.modelo : previa.modelo,
    permisos: d.permisos ?? previa.permisos, ultracode: d.ultracode ?? previa.ultracode,
  }, previa))];
}

/** Otra vuelta de una tarea abierta: si sigue trabajando, el mensaje espera en su cola (hasta diez). */
async function otraVuelta(previa: Tarea, d: PedidoCambio): Promise<Respuesta> {
  if (previa.pr) return [409, { error: "Este PR se sigue desde el Tablero de mejoras." }];
  if (previa.estado === "integrada" || previa.estado === "descartada") return [409, { error: "Esa tarea ya terminó; empieza otra." }];
  if (d.cambiarModelo && previa.pc && ladoDe(d.modelo) !== "claude") return [400, { error: "«Esta PC» trabaja con Claude Code: elige un modelo de Claude." }];
  if (previa.estado !== "trabajando") {
    await continuarTarea(previa, d, false);
    return [202, resumen(previa)];
  }
  if (procesos.get(previa.id)?.killed || preparandoModelo.get(previa.id)?.signal.aborted) {
    return [409, { error: "La tarea se está deteniendo. Espera a que termine." }];
  }
  const cola = previa.cola ?? [];
  if (cola.length >= 10) return [409, { error: "Hay diez mensajes en espera. Espera a que se procese uno." }];
  previa.cola = [...cola, d];
  // Una instrucción nueva después de resolver conflictos requiere otra revisión.
  previa.integrarAlTerminar = false;
  guardar(previa);
  return [202, resumen(previa)];
}

/** Empezar una tarea nueva o seguir una que ya tiene (otra vuelta con el agente). */
async function pedirCambio(cuerpo: () => Promise<unknown>, enPc: boolean): Promise<Respuesta> {
  const d = Pedido.parse(await cuerpo());
  if (d.modo !== "cambiar") return [400, { error: "Se esperaba un cambio." }];
  const previa = d.tarea ? tareas.get(d.tarea) : undefined;
  const pc = previa ? !!previa.pc : d.repo === REPO_PC;
  const rechazo = rechazoCambio(d, previa, pc, enPc);
  if (rechazo) return rechazo;
  if (d.continuarIntegrada) return continuarIntegrada(d, previa, pc);
  if (!previa) return [202, resumen(await (pc ? nuevaTareaPc(d) : nuevaTarea(d)))];
  return otraVuelta(previa, d);
}

async function continuarTarea(previa: Tarea, d: PedidoCambio, enCola: boolean) {
  if (!previa.pc) await destinoCambio(previa.repo, previa);
  await recuperarConsumo(previa);
  const ladoAntes = ladoDe(previa.modelo);
  const modelo = d.cambiarModelo ? d.modelo : previa.modelo;
  const lado = ladoDe(modelo);
  const cuenta = lado === "libre" ? undefined : lado !== ladoAntes ? await cuentaConMargen(lado) : await cuentaParaSeguir(lado, previa.cuenta ?? TERMINAL);
  // La tarea puede haberse detenido o descartado mientras se comprobaba la cuenta.
  if (enCola) {
    if (previa.cola?.[0] !== d || previa.estado !== "trabajando") return;
    previa.cola.shift();
  } else if (tareas.get(previa.id) !== previa || !["lista", "error"].includes(previa.estado)) {
    throw new ErrorPedido("La tarea cambió mientras se enviaba el mensaje. Revisa su estado.");
  }
  if (d.permisos && !previa.pc) previa.permisos = d.permisos;
  previa.rapido = d.rapido;
  if (d.ultracode !== undefined) previa.ultracode = d.ultracode;
  previa.nivel = d.nivel;
  previa.modelo = modelo;
  previa.pedidos.push(d.pedido);
  previa.eventos.push({ tipo: "aviso", texto: `Tú: ${textoVisible(d)}` });
  // Otro servicio (Claude, ChatGPT o los gratis) u otra cuenta: la conversación no está ahí. Empieza una que retoma lo hecho.
  function renovarSesion(previa: Tarea) {
    const nueva = lado !== ladoAntes || (lado !== "libre" && cuenta !== (previa.cuenta ?? TERMINAL));
    if (nueva) {
      if (lado === ladoAntes) previa.eventos.push({ tipo: "aviso", texto: "La cuenta de antes ya no está disponible: sigo con otra." });
      previa.cuenta = cuenta;
      previa.tokensAnteriores = previa.tokens;
      previa.hilo = undefined;
      previa.contexto = undefined;
      previa.sesion = randomUUID();
    }
    return nueva;
  }
  const nueva = renovarSesion(previa);
  vuelta(previa, nueva ? pedidoParaOtraCuenta(previa, d.pedido) : d.pedido, nueva, d.imagenes, false, true);
}

/** Lo que se hace con una tarea que ya existe: `POST /tareas/<id>/<accion>`. */
async function accionDeTarea(t: Tarea, accion: string | undefined): Promise<Respuesta | null> {
  if (t.pr && (accion === "integrar" || accion === "probar")) return [409, { error: "Este PR se sigue desde el Tablero de mejoras." }];
  if (t.pr?.fase === "subir" && (accion === "descartar" || accion === "borrar")) return [409, { error: "Estoy subiendo los cambios al PR. Espera a que termine." }];
  if (accion === "integrar") {
    if (t.estado !== "lista") return [409, { error: "Sólo se integra una tarea terminada." }];
    const mensaje = await integrar(t);
    return [200, { mensaje, estado: t.estado }];
  }
  if (accion === "probar") {
    await destinoCambio(t.repo, t);
    return [200, { url: await probar(t) }];
  }
  if (accion === "parar-prueba") {
    pararPrueba(t.id);
    return [200, { ok: true }];
  }
  if (accion === "detener") {
    pararAgente(t);
    return [200, { ok: true }];
  }
  if (accion === "borrar") {
    await borrar(t);
    return [200, { ok: true }];
  }
  if (accion === "descartar") {
    if (t.estado === "integrada") return [409, { error: "Revisa los cambios pendientes del repositorio para revertir la integración." }];
    await descartar(t);
    return [200, { ok: true }];
  }
  return null;
}

async function detalleTarea(t: Tarea, url: URL): Promise<Respuesta> {
  await recuperarConsumo(t);
  const desde = Math.max(0, Number(url.searchParams.get("desde") ?? 0) || 0);
  let bloqueo: string | undefined;
  if (!t.pc && (t.estado === "lista" || t.estado === "error")) {
    try { await destinoCambio(t.repo, t); }
    catch (e) { bloqueo = e instanceof Error ? e.message : "No pude comprobar el destino."; }
  }
  return [200, { ...resumen(t), ...(t.pr ? { pr: t.pr } : {}), bloqueo, nuevos: t.eventos.slice(desde) }];
}

async function atenderTareas({ url, partes, metodo, cuerpo }: Entrada): Promise<Respuesta> {
  // «Esta PC» llega sólo por /pc/tareas (la ruta de Geeper que exige estar en la PC); por /tareas se rechaza.
  const enPc = partes[0] === "pc" && partes[1] === "tareas" && partes.length === 2;
  if (partes[0] !== "tareas" && !enPc) return [404, { error: "No existe." }];
  if (metodo === "GET" && partes.length === 1) return [200, { tareas: [...tareas.values()].reverse().map(resumen) }];
  if (metodo === "POST" && (partes.length === 1 || enPc)) return pedirCambio(cuerpo, enPc);
  const t = tareas.get(partes[1] ?? "");
  if (!t) return [404, { error: "No existe esa tarea." }];
  if (metodo === "GET" && partes.length === 2) return detalleTarea(t, url);
  if (t.pc && ["diff", "integrar", "probar"].includes(partes[2] ?? "")) return [409, { error: "Esta tarea trabajó directo en la PC: no hay cambios que ver ni integrar." }];
  if (metodo === "GET" && partes[2] === "diff") return [200, { diff: await diff(t) }];
  if (metodo === "POST") {
    const r = await accionDeTarea(t, partes[2]);
    if (r) return r;
  }
  return [404, { error: "No existe." }];
}

async function atender(req: http.IncomingMessage, res: http.ServerResponse): Promise<Respuesta | null> {
  const url = new URL(req.url ?? "/", "http://x");
  const metodo = req.method ?? "GET";
  const pedido: Entrada = { url, partes: url.pathname.split("/").filter(Boolean), metodo, cuerpo: () => leerCuerpo(req) };
  const general = await atenderGeneral(pedido);
  if (general) return general;
  if (servirVisorArchify(req, res)) return null;
  if (pedido.partes[0] === "mapas") {
    const elegidos = await reposParaCambios();
    if (servirPaginaMapa(req, res, elegidos)) return null;
    return atenderMapas(metodo, pedido.partes, elegidos, pedido.cuerpo);
  }
  const programadas = await atenderProgramadas(metodo, pedido.partes, pedido.cuerpo);
  if (programadas) return programadas;
  return (await atenderPrs(pedido)) ?? atenderTareas(pedido);
}

function cargarTareas(): Tarea[] {
  const dir = path.join(DATOS, "tareas");
  const cortadas: Tarea[] = [];
  if (!existsSync(dir)) return cortadas;
  for (const f of readdirSync(dir)) {
    try {
      const t = JSON.parse(readFileSync(path.join(dir, f), "utf8")) as Tarea | Registro;
      if ("sinConversacion" in t) {
        registros.set(t.id, t);
        continue;
      }
      // Lo que trabajaba cuando se apagó el servicio quedó a medias: sigue solo al volver a encenderse.
      if (t.estado === "trabajando") cortadas.push(t);
      tareas.set(t.id, t);
    } catch {
      // Archivo roto: se ignora.
    }
  }
  return cortadas;
}

/** Retoma una tarea cortada en su misma conversación; si no se puede, queda en error para seguirla a mano. */
async function retomar(t: Tarea) {
  if (!existsSync(t.worktree)) {
    t.eventos.push({ tipo: "error", texto: "Se cerró a mitad del trabajo y ya no está su copia aparte. Descártala y pide de nuevo." });
    t.estado = "error";
    guardar(t);
    return;
  }
  // Se cortó instalando: el agente nunca empezó, así que empieza ahora con el pedido original.
  if (t.preparando) return void prepararCopia(t).finally(() => arrancar(t));
  // Codex sin conversación guardada empieza una nueva con el pedido original y la nota de seguir.
  const sinHilo = ladoDe(t.modelo) !== "claude" && !t.hilo;
  // Lo que usaba la tarjeta cuando se apagó no se relanza solo: lo decide la persona (docs/DECISIONES.md §7).
  if (esModeloDeEstaPc(t.modelo)) {
    t.eventos.push({ tipo: "error", texto: "Se interrumpió mientras trabajaba con un modelo de esta PC. Pídele que continúe cuando quieras." });
    t.estado = "error";
    guardar(t);
    return;
  }
  try {
    if (!t.pc) await destinoCambio(t.repo, t);
    vuelta(t, sinHilo ? `${t.pedidos[0] ?? ""}\n\n${SEGUIR}` : SEGUIR, sinHilo, undefined, true);
  } catch (e) {
    t.eventos.push({ tipo: "error", texto: `No pude seguir solo: ${e instanceof Error ? e.message : String(e)}. Escríbele para que siga.` });
    t.estado = "error";
    guardar(t);
  }
}

const cortadas = cargarTareas();
const servidor = http
  .createServer((req, res) => {
    const responder = (codigo: number, cuerpo: unknown) => {
      res.writeHead(codigo, { "content-type": "application/json" });
      res.end(JSON.stringify(cuerpo));
    };
    if (!autorizado(req)) return responder(401, { error: "Sin permiso." });
    atender(req, res).then(
      (respuesta) => { if (respuesta) responder(...respuesta); },
      (e: unknown) => {
        const esPedido = e instanceof ErrorPedido || (e as { name?: string })?.name === "ZodError";
        responder(esPedido ? 400 : 500, { error: e instanceof Error ? e.message : String(e) });
      },
    );
  })
  // SHADY_PUERTO: otra copia para probar (con GEEPER_SHADY_URL en el Geeper de prueba), sin tocar la de uso.
  .listen(Number(process.env.SHADY_PUERTO) || PUERTO_SHADY, "127.0.0.1", () => {
    console.log(`ShadyAI escuchando en 127.0.0.1:${Number(process.env.SHADY_PUERTO) || PUERTO_SHADY}`);
    for (const t of cortadas) void retomar(t);
    for (const t of tareas.values()) if (esDePr(t)) prs.reanudar(t);
    iniciarProgramadas(charlar);
    vigilarMapas(reposParaCambios);
  });
for (const senal of ["SIGTERM", "SIGINT"] as const) process.once(senal, () => {
  pararPrueba();
  servidor.close();
  for (const c of preparandoModelo.values()) c.abort();
  // Un modelo cargado en la tarjeta se descarga antes de salir (hasta 30 s).
  const salir = () => process.exit(0);
  setTimeout(salir, 30_000);
  void Promise.allSettled([...puentes].map((p) => p.cerrar())).then(salir);
});
