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
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { tomarGpu } from "../../src/lib/gpu";
import { llamaDisponible, preguntarLlama } from "../../src/lib/llama-local";
import { errorLegible, recortarCharla, TEXTO_ERROR_CONTEXTO } from "../../src/lib/shady/charla";
import { claveNvidia, preguntarNemotron } from "../../src/lib/nemotron";
import { correr } from "../../src/lib/proceso";
import { escribirPrivado, leerPrivado, noExiste } from "../../src/lib/redes/archivo-privado";
import { dirConfig } from "../../src/lib/redes/config";
import {
  argsClaude, argsCodex, esModeloCodex, instruccionesCodex, leerEventoClaude, motorElegido, Pedido, PedidoCambio, PedidoCharla,
  promptCharla, PUERTO_SHADY, type EventoShady, type ModeloCambio,
} from "../../src/lib/shady/texto";
import { nombreArchivoImagen, pedidoConImagenes, type ImagenPedido, type Nivel } from "../../src/lib/shady/imagenes";
import { modelosChatgpt, modelosClaude, modelosLocales, rutaDe } from "../../src/lib/modelos-ia";
import { preguntarClaude } from "../../src/lib/claude-texto";
import { argModeloCodex, haySuscripcionChatgpt, leerEventoCodex, preguntarChatgpt, rutaCodex, sinHerramientasCodex } from "../../src/lib/chatgpt-texto";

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

/** Repos que ShadyAI puede cambiar: Geeper y Farol, más los de ~/.config/geeper/shady.json ({"repos": {"nombre": "ruta"}}). */
function repos(): Record<string, string> {
  const base: Record<string, string> = {
    geeper: path.resolve(__dirname, "..", ".."),
    farol: path.join(os.homedir(), "dev", "dimerso", "products", "farol"),
  };
  try {
    const extra = JSON.parse(readFileSync(path.join(dirConfig(), "shady.json"), "utf8")) as { repos?: Record<string, string> };
    Object.assign(base, extra.repos ?? {});
  } catch {
    // Sin archivo: sólo los de siempre.
  }
  return Object.fromEntries(Object.entries(base).filter(([, r]) => existsSync(path.join(r, ".git"))));
}

interface Tarea {
  id: string;
  repo: string;
  rama: string;
  worktree: string;
  base: string;
  ramaBase: string;
  sesion: string;
  modelo: ModeloCambio;
  /** El nivel de razonamiento (lo cambia cada vuelta que trae uno). */
  nivel?: Nivel;
  /** La conversación de Codex (la pone Codex al empezar); sólo si cambia ChatGPT. */
  hilo?: string;
  pedidos: string[];
  estado: "trabajando" | "lista" | "error" | "integrada" | "descartada";
  eventos: EventoShady[];
  creada: string;
}
const tareas = new Map<string, Tarea>();
const procesos = new Map<string, ChildProcess>();

const rutaTarea = (id: string) => path.join(DATOS, "tareas", `${id}.json`);
function guardar(t: Tarea) {
  mkdirSync(path.dirname(rutaTarea(t.id)), { recursive: true });
  writeFileSync(rutaTarea(t.id), JSON.stringify(t));
}

async function git(cwd: string, args: string[]) {
  return correr("git", args, { cwd, permitirFallo: true, timeout: 120_000, signal: null });
}

/** El entorno de Claude Code y de Codex sin claves de otros servicios (sus sesiones están en ~/.claude y ~/.codex). */
function entornoClaude(): NodeJS.ProcessEnv {
  return <NodeJS.ProcessEnv>Object.fromEntries(Object.entries(process.env).filter(([k]) => !/KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL/i.test(k) || k === "PATH"));
}

/** Suma pasos; el resultado final de Claude Code repite su último texto: se muestra una vez. */
function agregar(t: Tarea, nuevos: EventoShady[]) {
  for (const e of nuevos) {
    const ultimo = t.eventos.at(-1);
    if ((e.tipo === "fin" || e.tipo === "error") && ultimo?.tipo === "texto" && ultimo.texto === e.texto) t.eventos[t.eventos.length - 1] = e;
    else t.eventos.push(e);
  }
}

/** Guarda las imágenes pegadas fuera del repo (no entran al diff), una carpeta por vuelta. */
function guardarImagenes(t: Tarea, imagenes: readonly ImagenPedido[]): { carpeta: string; rutas: string[] } | null {
  if (!imagenes.length) return null;
  const carpeta = path.join(DATOS, "imagenes", t.id, String(t.pedidos.length));
  mkdirSync(carpeta, { recursive: true });
  const rutas = imagenes.map((img, i) => {
    const ruta = path.join(carpeta, nombreArchivoImagen(i, img));
    writeFileSync(ruta, Buffer.from(img.datos, "base64"));
    return ruta;
  });
  return { carpeta, rutas };
}

/** Al terminar la tarea (integrada o descartada) sus imágenes ya no sirven. */
const borrarImagenes = (t: Tarea) => rmSync(path.join(DATOS, "imagenes", t.id), { recursive: true, force: true });

function vuelta(t: Tarea, pedido: string, nueva: boolean, o: { nivel?: Nivel; imagenes?: readonly ImagenPedido[] } = {}) {
  if (o.nivel) t.nivel = o.nivel;
  const imgs = guardarImagenes(t, o.imagenes ?? []);
  t.estado = "trabajando";
  t.pedidos.push(pedido);
  t.eventos.push({ tipo: "aviso", texto: `Tú: ${pedido}${imgs ? ` (con ${imgs.rutas.length === 1 ? "1 imagen" : `${imgs.rutas.length} imágenes`})` : ""}` });
  guardar(t);
  const completo = pedidoConImagenes(pedido, imgs?.rutas ?? []);
  const codex = esModeloCodex(t.modelo) ? rutaCodex() : null;
  if (esModeloCodex(t.modelo) && !codex) {
    t.eventos.push({ tipo: "error", texto: "No encontré Codex en esta computadora." });
    t.estado = "error";
    guardar(t);
    return;
  }
  const leer = (l: string): EventoShady[] => {
    if (!codex) return leerEventoClaude(l);
    const r = leerEventoCodex(l);
    if (r.hilo && r.hilo !== t.hilo) {
      t.hilo = r.hilo;
      guardar(t);
    }
    return r.eventos;
  };
  const quien = codex ? "Codex" : "Claude Code";
  const p = codex
    ? spawn(codex, argsCodex({ modelo: argModeloCodex(t.modelo.slice("chatgpt:".length)), sinHerramientas: sinHerramientasCodex({ terminal: true }), hilo: nueva ? undefined : t.hilo, nivel: t.nivel, imagenes: imgs?.rutas }), {
      cwd: t.worktree, env: { ...entornoClaude(), PATH: `${path.dirname(codex)}${path.delimiter}${process.env.PATH ?? ""}` }, stdio: ["pipe", "pipe", "pipe"],
    })
    : spawn("claude", argsClaude({ pedido: completo, rama: t.rama, modelo: t.modelo as Exclude<ModeloCambio, `chatgpt:${string}`>, sesion: t.sesion, nueva, nivel: t.nivel, carpetaImagenes: imgs?.carpeta }), {
      cwd: t.worktree, env: entornoClaude(), stdio: ["ignore", "pipe", "pipe"],
    });
  if (codex) {
    p.stdin?.on("error", () => {});
    p.stdin?.end(nueva || !t.hilo ? `${instruccionesCodex(t.rama)}\n\nPedido: ${completo}` : completo);
  }
  procesos.set(t.id, p);
  let resto = "";
  let errores = "";
  p.stdout!.on("data", (d: Buffer) => {
    resto += d.toString("utf8");
    const lineas = resto.split("\n");
    resto = lineas.pop() ?? "";
    for (const l of lineas) agregar(t, leer(l));
  });
  p.stderr!.on("data", (d: Buffer) => (errores = (errores + d.toString("utf8")).slice(-2000)));
  p.on("close", (codigo) => {
    procesos.delete(t.id);
    if (resto) agregar(t, leer(resto));
    const fallo = codigo !== 0 || t.eventos.at(-1)?.tipo === "error";
    if (codigo !== 0 && t.eventos.at(-1)?.tipo !== "error") t.eventos.push({ tipo: "error", texto: `${quien} terminó con código ${codigo}. ${errores.trim().split("\n").slice(-3).join(" ")}` });
    t.estado = fallo ? "error" : "lista";
    guardar(t);
  });
}

async function nuevaTarea(d: PedidoCambio): Promise<Tarea> {
  const raiz = repos()[d.repo];
  if (!raiz) throw new ErrorPedido(`No conozco el repo «${d.repo}».`);
  const id = randomBytes(5).toString("hex");
  const rama = `shady/${id}`;
  const worktree = path.join(DATOS, "worktrees", `${d.repo}-${id}`);
  const base = (await git(raiz, ["rev-parse", "HEAD"])).stdout.trim();
  const ramaBase = (await git(raiz, ["rev-parse", "--abbrev-ref", "HEAD"])).stdout.trim();
  mkdirSync(path.dirname(worktree), { recursive: true });
  const r = await git(raiz, ["worktree", "add", "-b", rama, worktree, base]);
  if (r.codigo !== 0) throw new Error(`No pude crear la copia aparte: ${r.stderr.trim()}`);
  const t: Tarea = { id, repo: d.repo, rama, worktree, base, ramaBase, sesion: randomUUID(), modelo: d.modelo, nivel: d.nivel, pedidos: [], estado: "trabajando", eventos: [], creada: new Date().toISOString() };
  tareas.set(id, t);
  vuelta(t, d.pedido, true, { imagenes: d.imagenes });
  return t;
}

async function diff(t: Tarea): Promise<string> {
  await git(t.worktree, ["add", "-A", "--intent-to-add"]);
  const r = await git(t.worktree, ["diff", t.base]);
  return r.stdout.length > 200_000 ? `${r.stdout.slice(0, 200_000)}\n[…recortado]` : r.stdout;
}

async function integrar(t: Tarea): Promise<string> {
  const raiz = repos()[t.repo]!;
  const sucio = await git(t.worktree, ["status", "--porcelain"]);
  if (sucio.stdout.trim()) {
    await git(t.worktree, ["add", "-A"]);
    await git(t.worktree, ["commit", "-m", `chore(shady): ${t.pedidos[0]?.slice(0, 60) ?? "cambios"}`]);
  }
  const rama = (await git(raiz, ["rev-parse", "--abbrev-ref", "HEAD"])).stdout.trim();
  if (rama !== t.ramaBase) throw new ErrorPedido(`El repo ahora está en la rama ${rama}, no en ${t.ramaBase}. Los cambios quedan en ${t.rama}.`);
  const limpio = await git(raiz, ["status", "--porcelain", "--untracked-files=no"]);
  if (limpio.stdout.trim()) throw new ErrorPedido(`El repo tiene cambios sin guardar de otra sesión. Los cambios quedan listos en la rama ${t.rama}; intégralos cuando esté limpio.`);
  const m = await git(raiz, ["merge", "--no-ff", "--no-edit", t.rama]);
  if (m.codigo !== 0) {
    await git(raiz, ["merge", "--abort"]);
    throw new ErrorPedido(`No se pudo integrar sin conflictos. Los cambios quedan en la rama ${t.rama}.`);
  }
  await git(raiz, ["worktree", "remove", "--force", t.worktree]);
  t.estado = "integrada";
  guardar(t);
  borrarImagenes(t);
  return `Integrado en ${t.ramaBase}. No se subió nada.`;
}

async function descartar(t: Tarea) {
  procesos.get(t.id)?.kill("SIGTERM");
  const raiz = repos()[t.repo];
  if (raiz) {
    await git(raiz, ["worktree", "remove", "--force", t.worktree]);
    await git(raiz, ["branch", "-D", t.rama]);
  }
  t.estado = "descartada";
  guardar(t);
  borrarImagenes(t);
}

async function charlar(d: PedidoCharla): Promise<{ texto: string; motor: string }> {
  const motor = motorElegido(d.motor, !!claveNvidia());
  // Aunque la ventana ya recorta, la charla que llega se vuelve a ajustar para que quepa en el modelo.
  const { sistema, prompt } = promptCharla(recortarCharla(d.mensajes).mensajes);
  const { claude, chatgpt } = rutaDe(motor, { ollama: "" });
  if (claude) return { texto: await preguntarClaude(prompt, claude, { sistema, json: false }), motor };
  if (chatgpt) return { texto: await preguntarChatgpt(prompt, chatgpt, { sistema, json: false }), motor };
  if (motor === "nemotron-ultra" || motor === "nemotron-lightning") {
    try {
      return { texto: await preguntarNemotron(prompt, motor === "nemotron-ultra" ? "pensar" : "rapido", { sistema }), motor };
    } catch (e) {
      if (d.motor !== "auto") throw e;
    }
  }
  // «local» (o «auto» sin Nemotron) usa el de siempre; si no, el modelo elegido.
  const modelo = rutaDe(motor, { ollama: "" }).gguf ?? undefined;
  if (!modelo && !llamaDisponible()) throw new ErrorPedido("No hay IA local en esta computadora (llama.cpp) ni conexión con Nemotron.");
  const candado = await tomarGpu("ShadyAI: charla", { esperar: false });
  if (!candado) throw new ErrorPedido("La tarjeta de video está ocupada con otro trabajo. Prueba con Nemotron o espera un poco.");
  try {
    const texto = await preguntarLlama(`${sistema}\n\n${prompt}`, { timeout: 300_000, modelo, json: false });
    if (!texto) throw new ErrorPedido("La IA de esta computadora no respondió. Prueba otra vez; si la charla ya es larga, empieza una charla nueva.");
    return { texto, motor: modelo ? motor : "local" };
  } finally {
    candado.liberar();
  }
}

class ErrorPedido extends Error {}

const resumen = (t: Tarea) => ({ id: t.id, repo: t.repo, rama: t.rama, estado: t.estado, pedido: t.pedidos[0] ?? "", creada: t.creada, eventos: t.eventos.length });

async function leerCuerpo(req: http.IncomingMessage): Promise<unknown> {
  let s = "";
  for await (const c of req) {
    s += c;
    // Hasta ~10 MB: las imágenes pegadas viajan en base64 (el tope fino lo pone el esquema).
    if (s.length > 10 * 1024 * 1024) throw new ErrorPedido("Pedido demasiado largo.");
  }
  return s ? JSON.parse(s) : {};
}

function autorizado(req: http.IncomingMessage): boolean {
  if (req.headers.origin) return false; // Sólo el servidor de Geeper, nunca un navegador directo.
  const dada = Buffer.from(String(req.headers["x-shady-token"] ?? ""));
  const buena = Buffer.from(CLAVE);
  return dada.length === buena.length && timingSafeEqual(dada, buena);
}

async function atender(req: http.IncomingMessage): Promise<[number, unknown]> {
  const url = new URL(req.url ?? "/", "http://x");
  const partes = url.pathname.split("/").filter(Boolean);
  if (req.method === "GET" && url.pathname === "/estado") {
    const [claude, chatgpt, locales, conCodex] = await Promise.all([modelosClaude(), modelosChatgpt(), modelosLocales(), haySuscripcionChatgpt()]);
    return [200, {
      repos: Object.keys(repos()), nube: !!claveNvidia(), local: llamaDisponible(), modelos: [...claude, ...chatgpt, ...locales],
      claude: (await correr("claude", ["--version"], { permitirFallo: true, timeout: 20_000, signal: null })).codigo === 0,
      codex: conCodex,
    }];
  }
  if (req.method === "POST" && url.pathname === "/charla") {
    const pedido = PedidoCharla.parse(await leerCuerpo(req));
    try {
      return [200, await charlar(pedido)];
    } catch (e) {
      // «Contexto excedido» de cualquier modelo llega como una frase que dice qué hacer, no como JSON crudo.
      if (e instanceof Error && errorLegible(e.message) === TEXTO_ERROR_CONTEXTO) throw new ErrorPedido(TEXTO_ERROR_CONTEXTO);
      throw e;
    }
  }
  if (partes[0] !== "tareas") return [404, { error: "No existe." }];
  if (req.method === "GET" && partes.length === 1) return [200, { tareas: [...tareas.values()].reverse().map(resumen) }];
  if (req.method === "POST" && partes.length === 1) {
    const d = Pedido.parse(await leerCuerpo(req));
    if (d.modo !== "cambiar") return [400, { error: "Se esperaba un cambio." }];
    const previa = d.tarea ? tareas.get(d.tarea) : undefined;
    if (previa) {
      if (previa.estado === "trabajando") return [409, { error: "Esa tarea todavía está trabajando." }];
      if (previa.estado === "integrada" || previa.estado === "descartada") return [409, { error: "Esa tarea ya terminó; empieza otra." }];
      vuelta(previa, d.pedido, false, { nivel: d.nivel, imagenes: d.imagenes });
      return [202, resumen(previa)];
    }
    return [202, resumen(await nuevaTarea(d))];
  }
  const t = tareas.get(partes[1] ?? "");
  if (!t) return [404, { error: "No existe esa tarea." }];
  if (req.method === "GET" && partes.length === 2) {
    const desde = Math.max(0, Number(url.searchParams.get("desde") ?? 0) || 0);
    return [200, { ...resumen(t), nuevos: t.eventos.slice(desde) }];
  }
  if (req.method === "GET" && partes[2] === "diff") return [200, { diff: await diff(t) }];
  if (req.method === "POST" && partes[2] === "integrar") {
    if (t.estado !== "lista") return [409, { error: "Sólo se integra una tarea terminada." }];
    return [200, { mensaje: await integrar(t) }];
  }
  if (req.method === "POST" && partes[2] === "detener") {
    procesos.get(t.id)?.kill("SIGTERM");
    return [200, { ok: true }];
  }
  if (req.method === "POST" && partes[2] === "descartar") {
    await descartar(t);
    return [200, { ok: true }];
  }
  return [404, { error: "No existe." }];
}

function cargarTareas() {
  const dir = path.join(DATOS, "tareas");
  if (!existsSync(dir)) return;
  for (const f of readdirSync(dir)) {
    try {
      const t = JSON.parse(readFileSync(path.join(dir, f), "utf8")) as Tarea;
      // Lo que trabajaba cuando se apagó el servicio quedó a medias: se puede seguir o descartar.
      if (t.estado === "trabajando") t.estado = "error";
      tareas.set(t.id, t);
    } catch {
      // Archivo roto: se ignora.
    }
  }
}

cargarTareas();
http
  .createServer((req, res) => {
    const responder = (codigo: number, cuerpo: unknown) => {
      res.writeHead(codigo, { "content-type": "application/json" });
      res.end(JSON.stringify(cuerpo));
    };
    if (!autorizado(req)) return responder(401, { error: "Sin permiso." });
    atender(req).then(
      ([c, b]) => responder(c, b),
      (e: unknown) => {
        const esPedido = e instanceof ErrorPedido || (e as { name?: string })?.name === "ZodError";
        responder(esPedido ? 400 : 500, { error: e instanceof Error ? e.message : String(e) });
      },
    );
  })
  .listen(PUERTO_SHADY, "127.0.0.1", () => console.log(`ShadyAI escuchando en 127.0.0.1:${PUERTO_SHADY}`));
