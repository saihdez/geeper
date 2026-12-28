/**
 * El teléfono de la persona como panel de Geeper, con PhoneBox (github.com/ersinkoc/phonebox, MIT): lo instala en
 * Windows, lo configura, y por ahí manda los avisos y pregunta lo que necesita un «sí» (docs/DECISIONES.md §140).
 *
 * PhoneBox corre en Windows y sólo atiende en su 127.0.0.1. Desde WSL esa dirección es otra máquina: por eso los
 * pedidos salen con el curl de Windows. Un teléfono emparejado desde su navegador no cuenta como «conectado» para
 * PhoneBox; las preguntas le llegan porque `waitForPhone` las deja en espera.
 */
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { abrirPrograma, datosLocales, LUGAR } from "@/lib/explorador";
import { correr } from "@/lib/proceso";
import { dirDatos } from "@/lib/rutas";

/** La versión probada con Geeper y la huella de su instalador. Después PhoneBox se actualiza solo. */
const VERSION = "0.13.5";
const SHA256 = "e3fccc9a061f309d926209f8b19cc7ae1e1c53485246a4bb0db125b3b9df7348";
const INSTALADOR = `https://github.com/ersinkoc/phonebox/releases/download/v${VERSION}/PhoneBox-${VERSION}-win-x64-setup.exe`;
/** Lo más que PhoneBox deja esperando una pregunta (s). Quien pregunta la retira antes. */
const ESPERA_MAX_S = 3600;

const direccion = () => process.env.GEEPER_PHONEBOX ?? "http://127.0.0.1:8765";
const CURL = LUGAR === "wsl" || LUGAR === "windows" ? "curl.exe" : "curl";
export const SE_PUEDE = LUGAR === "wsl" || LUGAR === "windows";

export interface Respuesta { estado: number; version: string | null; cuerpo: string }

/** La respuesta de `curl -i`: el último encabezado manda (antes puede venir un «100 Continue»). */
export function leerRespuesta(salida: string): Respuesta {
  let resto = salida;
  let cabeza = "";
  while (/^HTTP\/[\d.]+ \d/.test(resto)) {
    const fin = resto.indexOf("\r\n\r\n");
    if (fin < 0) break;
    cabeza = resto.slice(0, fin);
    resto = resto.slice(fin + 4);
  }
  return { estado: Number(/^HTTP\/[\d.]+ (\d+)/.exec(cabeza)?.[1] ?? 0), version: /^x-config-version: *(\S+)/im.exec(cabeza)?.[1] ?? null, cuerpo: resto };
}

function pedir(metodo: string, ruta: string, cuerpo?: unknown, op: { segundos?: number; signal?: AbortSignal; version?: string | null } = {}): Promise<Respuesta> {
  const args = ["-sS", "-i", "-m", String(op.segundos ?? 8), "-X", metodo, "-H", "Content-Type: application/json", "-H", "Expect:"];
  if (op.version) args.push("-H", `X-Config-Version: ${op.version}`);
  args.push("--data-binary", "@-", direccion() + ruta);
  return new Promise((ok, mal) => {
    const hijo = execFile(CURL, args, { encoding: "utf8", maxBuffer: 20_000_000, signal: op.signal, windowsHide: true }, (e, salida) => {
      if (e) return mal(new Error("PhoneBox no responde. Ábrelo en Windows y prueba otra vez."));
      const r = leerRespuesta(salida);
      if (r.estado < 200 || r.estado > 299) return mal(new Error("PhoneBox no aceptó el pedido. Prueba otra vez."));
      ok(r);
    });
    hijo.stdin?.on("error", () => {});
    hijo.stdin?.end(cuerpo === undefined ? "" : JSON.stringify(cuerpo));
  });
}
const pedirJson = async <T>(metodo: string, ruta: string, cuerpo?: unknown) => JSON.parse((await pedir(metodo, ruta, cuerpo)).cuerpo) as T;
const responde = () => pedir("GET", "/api/info", undefined, { segundos: 3 }).then(() => true, () => false);

// ---------- Avisos encendidos ----------

const archivo = () => path.join(dirDatos(), "telefono.json");
/** Sin el archivo nunca se instaló: Geeper no le habla a PhoneBox. */
export function avisosActivos(): boolean {
  try {
    return (JSON.parse(fs.readFileSync(archivo(), "utf8")) as { avisos?: unknown }).avisos === true;
  } catch {
    return false;
  }
}
export const activarAvisos = (avisos: boolean) => fs.writeFileSync(archivo(), JSON.stringify({ avisos }));

// ---------- El teléfono por cable ----------

export interface Telefono { tipo: "iphone" | "android"; nombre: string }

/** De «Clase|Nombre|Id» de Windows, el teléfono conectado. Los discos también salen como WPD, pero no van por USB\. */
export function telefonoEn(lineas: string): Telefono | null {
  for (const l of lineas.split(/\r?\n/)) {
    const [clase, nombre = "", id = ""] = l.split("|");
    if (/^USB\\VID_05AC&PID_12[9A]/i.test(id)) return { tipo: "iphone", nombre: "iPhone" };
    if (/^USB\\/i.test(id) && (clase === "WPD" || clase === "AndroidUsbDeviceClass")) return { tipo: "android", nombre: nombre || "Android" };
  }
  return null;
}

const BUSCAR = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-PnpDevice -PresentOnly -EA SilentlyContinue | % { if ($_.Class -in 'WPD','AndroidUsbDeviceClass' -or $_.InstanceId -like 'USB\\VID_05AC*') { $_.Class + '|' + $_.FriendlyName + '|' + $_.InstanceId } }";
let mirado: { cuando: number; que: Promise<Telefono | null> } | null = null;
/** Preguntarle a Windows tarda un par de segundos: vale por diez. */
function telefonoPorCable(): Promise<Telefono | null> {
  if (!mirado || Date.now() - mirado.cuando > 10_000) {
    const que = correr("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", BUSCAR], { timeout: 20_000, signal: null }).then((r) => telefonoEn(r.stdout), () => null);
    mirado = { cuando: Date.now(), que };
  }
  return mirado.que;
}

// ---------- Instalar y configurar ----------

const programa = async () => path.join(await datosLocales(), "PhoneBox", "app", "PhoneBoxAgent.exe");
const paraWindows = async (ruta: string) => (LUGAR === "wsl" ? (await correr("wslpath", ["-w", ruta], { signal: null })).stdout.trim() : ruta);

async function bajar(destino: string, avance: (pct: number) => void): Promise<void> {
  const r = await fetch(INSTALADOR, { signal: AbortSignal.timeout(15 * 60_000) });
  if (!r.ok) throw new Error("No se pudo bajar PhoneBox. Revisa tu internet y prueba otra vez.");
  const total = Number(r.headers.get("content-length")) || 0;
  const partes: Uint8Array[] = [];
  let llevo = 0;
  for await (const p of r.body as unknown as AsyncIterable<Uint8Array>) {
    partes.push(p);
    llevo += p.length;
    if (total) avance(Math.floor((llevo / total) * 100));
  }
  const datos = Buffer.concat(partes);
  if (createHash("sha256").update(datos).digest("hex") !== SHA256) throw new Error("Lo que se bajó no es el PhoneBox original, así que no se instaló.");
  fs.writeFileSync(destino, datos);
}

type Ajustes = { lan: { browserHosts?: string[] } & Record<string, unknown>; claude: object; pages: { id: string }[] } & Record<string, unknown>;

/** Los ajustes de PhoneBox con lo que Geeper necesita; lo demás queda como lo tenga la persona. */
export function conGeeper(c: Ajustes, nombre: string | null = null): Ajustes {
  const pagina = {
    id: "geeper", title: "Geeper", icon: "🎬", enabled: true,
    widgets: [
      { id: "geeper-marcha", type: "push", x: 0, y: 0, w: 12, h: 2, options: { key: "geeper-marcha", title: "Geeper", initialValue: "Libre", style: "big" } },
      { id: "geeper-avisos", type: "inbox", x: 0, y: 2, w: 12, h: 4, options: {} },
    ],
  };
  return {
    ...c,
    lan: { ...c.lan, enabled: true, browserPanel: true, ...(nombre && { browserHosts: [...new Set([nombre, ...(c.lan.browserHosts ?? [])])] }) },
    claude: { ...c.claude, phoneApprovals: true, waitForPhone: true, answerQuestions: true, onlyWhenAway: false, timeoutSec: ESPERA_MAX_S },
    pages: c.pages.some((p) => p.id === "geeper") ? c.pages : [pagina, ...c.pages],
  };
}

async function esperarA(cosa: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 40; i++) {
    if (await cosa()) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("PhoneBox no terminó de abrir. Ábrelo desde el menú de Windows y pulsa el botón otra vez.");
}

// ---------- La dirección fija (Tailscale) ----------

const TAILSCALE = LUGAR === "wsl" ? "/mnt/c/Program Files/Tailscale/tailscale.exe" : "C:\\Program Files\\Tailscale\\tailscale.exe";
const PANEL = "https+insecure://127.0.0.1:8766";
const tailscale = (args: string[], timeout: number) =>
  new Promise<string>((ok) => execFile(TAILSCALE, args, { encoding: "utf8", timeout, windowsHide: true }, (_e, salida, error) => ok(`${salida}\n${error}`)));

/**
 * Lo que Tailscale publica en el 443, de `tailscale serve status --json`: el nombre fijo si es el panel, "ocupado" si es
 * otra cosa (publicar la pisaría) o null si no hay nada.
 */
export function nombreFijo(estado: string): string | null {
  try {
    const web = (JSON.parse(estado) as { Web?: Record<string, { Handlers?: Record<string, { Proxy?: string }> }> }).Web ?? {};
    const sitio = Object.entries(web).find(([k]) => k.endsWith(":443"));
    if (!sitio) return null;
    return sitio[1].Handlers?.["/"]?.Proxy === PANEL ? sitio[0].split(":")[0]! : "ocupado";
  } catch {
    return null;
  }
}
const publicado = async () => (SE_PUEDE && fs.existsSync(TAILSCALE) ? nombreFijo(await tailscale(["serve", "status", "--json"], 5000)) : null);
const direccionFija = async () => { const n = await publicado(); return n === "ocupado" ? null : n; };

/**
 * Una dirección con certificado válido, que sirve en cualquier red y sin la advertencia del navegador. Va en el
 * 443 porque el código QR de PhoneBox pone los nombres sin puerto. Si la cuenta aún no lo permite, Tailscale da un enlace
 * y se queda esperando: al aceptarlo, termina solo.
 */
export async function fijarDireccion(): Promise<{ permiso: string | null }> {
  if (!fs.existsSync(TAILSCALE)) throw new Error("Falta Tailscale en esta PC. Instálalo desde tailscale.com, entra con tu cuenta y prueba otra vez.");
  let nombre = await publicado();
  if (nombre === "ocupado") throw new Error("Tailscale ya publica otra cosa en esta PC, así que no la cambié. Quítala de Tailscale y prueba otra vez.");
  if (!nombre) {
    const dijo = await tailscale(["serve", "--bg", "--https=443", PANEL], 12_000);
    const permiso = /https:\/\/login\.tailscale\.com\/\S+/.exec(dijo)?.[0];
    if (permiso) return { permiso };
    nombre = await direccionFija();
    if (!nombre) throw new Error("Tailscale no respondió. Ábrelo en esta PC, revisa que esté conectado y prueba otra vez.");
  }
  await configurar(nombre);
  return { permiso: null };
}

export async function configurar(nombre: string | null = null): Promise<void> {
  const r = await pedir("GET", "/api/settings");
  await pedir("PUT", "/api/settings", conGeeper(JSON.parse(r.cuerpo) as Ajustes, nombre), { version: r.version });
  const red = () => pedirJson<{ active: boolean; restartNeeded: boolean }>("GET", "/api/lan");
  if ((await red()).restartNeeded) await pedir("POST", "/api/restart");
  await esperarA(() => red().then((l) => l.active && !l.restartNeeded, () => false));
}

type Paso = "bajando" | "instalando" | "configurando";
interface Instalacion { paso: Paso; pct: number; error: string | null; termino: boolean }
const g = globalThis as typeof globalThis & { __phonebox?: Instalacion };

async function instalar(e: Instalacion): Promise<void> {
  const exe = await programa();
  if (!fs.existsSync(exe)) {
    const instalador = path.join(await datosLocales(), "Temp", `geeper-phonebox-${VERSION}.exe`);
    try {
      await bajar(instalador, (pct) => (e.pct = pct));
      e.paso = "instalando";
      await correr(instalador, ["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/TASKS=autostart"], { timeout: 5 * 60_000, signal: null });
    } finally {
      fs.rmSync(instalador, { force: true });
    }
    if (!fs.existsSync(exe)) throw new Error("Windows no dejó instalar PhoneBox. Mira si tu antivirus lo frenó y prueba otra vez.");
  }
  e.paso = "configurando";
  if (!(await responde())) {
    await abrirPrograma(await paraWindows(exe));
    await esperarA(responde);
  }
  await configurar();
  activarAvisos(true);
}

/** Instala, abre y configura en segundo plano; `estadoTelefono` dice cómo va. */
export function empezarInstalacion(): void {
  if (!SE_PUEDE) throw new Error("Por ahora esto sólo funciona en una PC con Windows.");
  if (g.__phonebox && !g.__phonebox.termino) return;
  const e: Instalacion = (g.__phonebox = { paso: "bajando", pct: 0, error: null, termino: false });
  void instalar(e)
    .catch((x: unknown) => {
      console.error("[telefono]", x);
      e.error = x instanceof Error && x.constructor === Error ? x.message : "No se pudo instalar PhoneBox. Prueba otra vez.";
    })
    .finally(() => (e.termino = true));
}

// ---------- Estado y conexión ----------

interface Navegador { id: string; name: string; lastSeen: number }
export interface EstadoTelefono {
  sePuede: boolean;
  listo: boolean;
  avisos: boolean;
  instalacion: Omit<Instalacion, "termino"> | null;
  porCable: Telefono | null;
  /** Hay una dirección con certificado válido (Tailscale). */
  fija: boolean;
  conectados: { id: string; nombre: string; visto: string }[];
}

export async function estadoTelefono(): Promise<EstadoTelefono> {
  const i = g.__phonebox;
  const instalacion = i && (!i.termino || i.error) ? { paso: i.paso, pct: i.pct, error: i.error } : null;
  const base = { sePuede: SE_PUEDE, avisos: avisosActivos(), instalacion };
  if (!SE_PUEDE) return { ...base, listo: false, porCable: null, fija: false, conectados: [] };
  const [porCable, fija, navegadores] = await Promise.all([
    telefonoPorCable(),
    direccionFija(),
    fs.existsSync(archivo()) ? pedirJson<{ browsers: Navegador[] }>("GET", "/api/browsers").then((r) => r.browsers, () => null) : null,
  ]);
  return { ...base, listo: navegadores !== null, porCable, fija: fija !== null, conectados: (navegadores ?? []).map((n) => ({ id: n.id, nombre: n.name, visto: new Date(n.lastSeen).toISOString() })) };
}

export interface Conexion { fija: boolean; codigo: string; direcciones: string[]; qr: string; comprobacion: string; vence: string }

/** Un código de un solo uso (5 minutos) para el navegador del teléfono. */
export async function conectar(): Promise<Conexion> {
  const fija = await direccionFija();
  if (fija) await configurar(fija);
  const r = await pedirJson<{ enabled: boolean; code: string; urls: string[]; qr: string | null; check: string; expiresAt: number }>("POST", "/api/browsers/start");
  if (!r.enabled || !r.urls.length || !r.qr) throw new Error("Esta PC no está conectada a tu red. Conéctala al mismo Wi-Fi que el teléfono.");
  return { fija: fija !== null, codigo: r.code, direcciones: r.urls, qr: `data:image/svg+xml;base64,${Buffer.from(r.qr).toString("base64")}`, comprobacion: r.check, vence: new Date(r.expiresAt).toISOString() };
}

export async function desconectar(id: string): Promise<void> {
  await pedir("POST", `/api/browsers/${encodeURIComponent(id)}/revoke`);
}

// ---------- Avisar y preguntar ----------

type Nivel = "ok" | "error";

/** Muestra un aviso en el teléfono y lo deja en su página «Geeper». Nunca falla: es una cortesía. */
export async function avisarTelefono(texto: string, nivel: Nivel): Promise<void> {
  if (!avisosActivos()) return;
  // `wake`: de 00:30 a 07:30 PhoneBox muestra sólo un reloj, y sin esto el aviso no se ve.
  await pedir("POST", "/api/notify", { title: "Geeper", text: texto.slice(0, 300), level: nivel, wake: true }).catch(() => undefined);
}

/** Lo que se está creando ahora, o null si no hay nada. */
export async function marchaTelefono(nombre: string | null): Promise<void> {
  if (!avisosActivos()) return;
  await pedir("POST", "/api/push/geeper-marcha", nombre ? { value: "Creando", sub: nombre, level: "warn" } : { value: "Libre", level: "ok" }).catch(() => undefined);
}

/**
 * Pregunta con dos botones. true o false es lo que tocó la persona; null, que nadie contestó (o que ya contestó en la PC
 * y `signal` retiró la pregunta).
 */
export async function preguntarTelefono(pregunta: string, op: { si: string; no: string; segundos: number; signal: AbortSignal; siempre?: boolean }): Promise<boolean | null> {
  if ((!op.siempre && !avisosActivos()) || op.signal.aborted) return null;
  const question = pregunta.slice(0, 900);
  const session_id = `geeper-${randomUUID()}`;
  const entrada = {
    session_id, cwd: "/Geeper", hook_event_name: "PermissionRequest", tool_name: "AskUserQuestion",
    tool_input: { questions: [{ question, header: "Geeper", multiSelect: false, options: [{ label: op.si, description: "" }, { label: op.no, description: "" }] }] },
  };
  try {
    const r = await pedir("POST", "/api/hooks/claude/permission", entrada, { segundos: Math.min(op.segundos, ESPERA_MAX_S - 5), signal: op.signal });
    if (!r.cuerpo.trim()) return null;
    const d = JSON.parse(r.cuerpo) as { hookSpecificOutput?: { decision?: { updatedInput?: { answers?: Record<string, string> } } } };
    const dijo = d.hookSpecificOutput?.decision?.updatedInput?.answers?.[question];
    return dijo === op.si ? true : dijo === op.no ? false : null;
  } catch {
    // Cortar el curl de Windows desde WSL no siempre lo cierra: la tarjeta se retira pidiéndolo.
    await pedir("POST", "/api/hooks/claude/continued", { session_id, hook_event_name: "UserPromptSubmit" }).catch(() => undefined);
    return null;
  }
}
