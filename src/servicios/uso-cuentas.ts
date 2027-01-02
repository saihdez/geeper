/**
 * Cuánto queda del plan de Claude y de ChatGPT, para las barras de Configuración y de ShadyAI.
 * Se lo pregunta a cada programa, que ya tiene la sesión: Claude Code con `/usage` (no gasta uso) y
 * Codex con su servidor local (`account/rateLimits/read`). Geeper no lee claves ni contraseñas.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { entornoCodex, rutaCodex } from "./chatgpt-texto";
import { entornoDeCuenta, TERMINAL } from "./cuentas-lista";
import { correr } from "@/lib/proceso";
import { comoAbrir, programaClaude } from "@/lib/programa-windows";

export interface Limite {
  /** «Sesión (5 h)», «Semana», «Semana (Opus)»… */
  nombre: string;
  usado: number;
  /** Cuándo se reinicia, como lo da el programa («Dec 20, 7:59pm») o en ISO. */
  reinicia: string | null;
}
export interface UsoCuenta { plan: string | null; limites: Limite[]; error?: string; requiereEntrada?: boolean; /** El correo de la cuenta, si el programa lo dice (Codex sí; Claude lo da `auth status`). */ correo?: string | null }

const CACHE_MS = 60_000;
const almacen = globalThis as typeof globalThis & { __geeperUsoCuentas?: Map<string, { cuando: number; uso: Promise<UsoCuenta> }> };
const cache = (almacen.__geeperUsoCuentas ??= new Map());

function guardado(clave: string, pedir: () => Promise<UsoCuenta>): Promise<UsoCuenta> {
  const c = cache.get(clave);
  if (c && Date.now() - c.cuando < CACHE_MS) return c.uso;
  const uso = pedir().catch((e: unknown) => ({ plan: null, limites: [], error: e instanceof Error ? e.message : String(e) }));
  cache.set(clave, { cuando: Date.now(), uso });
  return uso;
}

/** Lee el texto de `/usage` de Claude Code (pura). */
export function limitesDeClaude(texto: string): Limite[] {
  const limites: Limite[] = [];
  for (const linea of texto.split("\n")) {
    // Entre el porcentaje y el reinicio, Claude Code puede poner otros datos («2h 5m of 5h», «day 4 of 7»).
    const m = linea.match(/^\s*Current (session|week)(?: \(([^)]+)\))?:\s*(\d+(?:\.\d+)?)% used\b(.*)$/i);
    if (!m) continue;
    const [, tipo, de, usado, resto] = m;
    const reinicia = resto!.split("·").map((x) => x.trim()).find((x) => /^resets\s/i.test(x))?.replace(/^resets\s+/i, "");
    const nombre = tipo!.toLowerCase() === "session" ? "Sesión (5 h)" : !de || /all models/i.test(de) ? "Semana (todos los modelos)" : `Semana (${de})`;
    limites.push({ nombre, usado: Number(usado), reinicia: reinicia?.replace(/\s*\([^)]*\)\s*$/, "") ?? null });
  }
  return limites;
}

/** El uso de una cuenta de Claude (la de la terminal si no se dice cuál). */
export function usoClaude(id = TERMINAL): Promise<UsoCuenta> {
  return guardado(`claude:${id}`, async () => {
    if (process.env.GEEPER_CLAUDE === "0" || process.env.VITEST) return { plan: null, limites: [], error: "Claude Code no está disponible." };
    // En una carpeta propia, para que la consulta no quede entre las sesiones de los proyectos.
    const dir = path.join(os.tmpdir(), "geeper-uso-claude");
    fs.mkdirSync(dir, { recursive: true });
    const env: Record<string, string> = entornoDeCuenta("claude", id);
    const a = comoAbrir(programaClaude(), ["-p", "/usage", "--output-format", "json"], env);
    const r = await correr(a.cmd, a.args, { cwd: dir, env: a.env, permitirFallo: true, timeout: 60_000, signal: null });
    let texto = "";
    try { texto = String((JSON.parse(r.stdout) as { result?: unknown }).result ?? ""); } catch { texto = r.stdout; }
    const limites = limitesDeClaude(texto);
    if (!limites.length) return { plan: null, limites, error: "Claude no dio su uso. ¿Está conectada la cuenta?" };
    return { plan: /subscription/i.test(texto) ? "Suscripción" : null, limites };
  });
}

interface VentanaCodex { usedPercent: number; windowDurationMins: number | null; resetsAt: number | null }
const nombreVentana = (min: number | null) =>
  min === 300 ? "Sesión (5 h)" : min === 10080 ? "Semana" : min ? (min % 1440 === 0 ? `${min / 1440} días` : `${Math.round(min / 60)} h`) : "Límite";

/** Convierte la respuesta de Codex en límites (pura). */
export function limitesDeCodex(r: { primary?: VentanaCodex | null; secondary?: VentanaCodex | null; planType?: string | null }): UsoCuenta {
  const limites = [r.primary, r.secondary].filter((v): v is VentanaCodex => !!v).map((v) => ({
    nombre: nombreVentana(v.windowDurationMins),
    usado: v.usedPercent,
    reinicia: v.resetsAt ? new Date(v.resetsAt * 1000).toISOString() : null,
  }));
  const plan = r.planType ? `ChatGPT ${r.planType.charAt(0).toUpperCase()}${r.planType.slice(1)}` : null;
  return { plan, limites };
}

export function olvidarUso(cuenta: "claude" | "chatgpt", id: string) {
  cache.delete(`${cuenta}:${id}`);
}

interface RespuestaCodex {
  id?: number;
  result?: { rateLimits?: Parameters<typeof limitesDeCodex>[0]; account?: { email?: unknown } | null };
  error?: { message?: string };
}

/** Sólo Codex gestiona la sesión. Ante un 401, espera la renovación antes de repetir la consulta una vez. */
export function consultaUsoCodex(enviar: (peticion: object) => void) {
  const cuenta = (refreshToken: boolean) => enviar({ jsonrpc: "2.0", id: refreshToken ? 4 : 3, method: "account/read", params: { refreshToken } });
  const uso = (id: number) => enviar({ jsonrpc: "2.0", id, method: "account/rateLimits/read", params: null });
  const vencida = { plan: null, limites: [], requiereEntrada: true, error: "La sesión de ChatGPT venció. Entra de nuevo para ver tu uso." };
  let renovando = false;
  let correo: string | null | undefined;
  let limites: UsoCuenta | undefined;
  uso(2);
  cuenta(false);
  return (m: RespuestaCodex): UsoCuenta | undefined => {
    if (m.id === (renovando ? 4 : 3)) {
      if (renovando && (m.error || !m.result?.account)) return vencida;
      correo = typeof m.result?.account?.email === "string" ? m.result.account.email : null;
      if (renovando) uso(5);
    } else if (m.id === (renovando ? 5 : 2)) {
      if (/\b401\b|token_expired|authentication token has expired/i.test(m.error?.message ?? "")) {
        if (renovando) return vencida;
        renovando = true;
        cuenta(true);
        return;
      }
      if (m.error || !m.result?.rateLimits) return { plan: null, limites: [], error: "No se pudo consultar el uso de ChatGPT. Inténtalo más tarde." };
      limites = limitesDeCodex(m.result.rateLimits);
    } else return;
    return limites && { ...limites, correo };
  };
}

/** El uso de una cuenta de ChatGPT (la de la terminal si no se dice cuál). */
export function usoChatgpt(id = TERMINAL): Promise<UsoCuenta> {
  return guardado(`chatgpt:${id}`, () => new Promise<UsoCuenta>((ok, mal) => {
    const cmd = rutaCodex();
    if (!cmd || process.env.VITEST) return ok({ plan: null, limites: [], error: "Codex no está instalado." });
    const a = comoAbrir(cmd, ["app-server"], entornoCodex(cmd, entornoDeCuenta("chatgpt", id)));
    const hijo = spawn(a.cmd, a.args, { env: a.env, stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
    let resto = "";
    let terminado = false;
    let esperaCorreo: NodeJS.Timeout | null = null;
    const fin = (f: () => void) => { if (terminado) return; terminado = true; clearTimeout(reloj); if (esperaCorreo) clearTimeout(esperaCorreo); hijo.kill(); f(); };
    const reloj = setTimeout(() => fin(() => mal(new Error("ChatGPT tardó demasiado en responder."))), 30_000);
    const fallo = () => fin(() => mal(new Error("No se pudo consultar el uso de ChatGPT.")));
    hijo.on("error", fallo);
    hijo.stdin.on("error", fallo);
    hijo.on("close", fallo);
    const enviar = (o: object) => hijo.stdin.write(`${JSON.stringify(o)}\n`);
    enviar({ jsonrpc: "2.0", id: 1, method: "initialize", params: { clientInfo: { name: "geeper", version: "1" } } });
    enviar({ jsonrpc: "2.0", method: "initialized", params: {} });
    const recibir = consultaUsoCodex(enviar);
    hijo.stdout.on("data", (d: Buffer) => {
      resto += d.toString("utf8");
      let i: number;
      while ((i = resto.indexOf("\n")) >= 0) {
        const linea = resto.slice(0, i);
        resto = resto.slice(i + 1);
        let m: RespuestaCodex;
        try { m = JSON.parse(linea); } catch { continue; }
        const u = recibir(m);
        if (!u) continue;
        if (u.error || u.correo !== undefined) return fin(() => ok(u));
        // Si falta sólo el correo, el uso basta.
        esperaCorreo ??= setTimeout(() => fin(() => ok({ ...u, correo: null })), 3_000);
      }
    });
  }));
}
