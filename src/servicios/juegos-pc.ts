/**
 * «Los juegos de tu computadora»: Geeper revisa los juegos instalados en Windows y, en los que se puede, les
 * pone FrameWarp (github.com/chasmlol/reflex2-framewarp-reshade, MIT): un complemento de ReShade que gira la
 * imagen con el último movimiento del mouse justo antes de mostrarla (Reflex 2 Frame Warp de NVIDIA).
 *
 * Qué pide el complemento, y cómo se comprueba sin abrir el juego:
 * - El juego usa Streamline, la capa de DLSS. Si el .exe la importa directo (se lee su tabla de importaciones,
 *   importsDeExe), va el complemento oficial. Si la carga por un plugin (los de Unreal), va la versión propia, que
 *   la engancha dentro de `sl.interposer.dll`; ahí el juego sale «en pruebas».
 * - El juego lee el mouse con `GetRawInputData`, también importado por el .exe.
 * - Sin protección contra trampas: el complemento cambia el juego en memoria y una cuenta en línea puede
 *   quedar suspendida. Esos juegos no se tocan nunca.
 *
 * El archivo de NVIDIA (`nvngx_latewarp.dll`) no se puede repartir: sale de la copia de THE FINALS de cada
 * quien. Geeper lo toma de donde ya esté en el disco, comprobando su huella.
 *
 * El registro `FrameWarp.setup.json` es el mismo del instalador del autor, para que los dos se entiendan.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { unzipSync } from "fflate";
import { z } from "zod";
import { MODELO_GANCHOS } from "./ganchos";
import { pedirJson, type OpcionesLlm } from "./llm-local";
import { esWsl, SISTEMA } from "@/lib/plataforma";
import { ESTUDIO, GPU_LOCK_FILE } from "@/lib/rutas";

export const VERSION_FRAMEWARP = "v0.6.0";
const NVIDIA = "nvngx_latewarp.dll";
const COMPLEMENTO = "FrameWarp.addon64";
const REGISTRO = "FrameWarp.setup.json";
const AJUSTES = "ReShade.ini";
/**
 * La versión propia del complemento (~/dev/externos/framewarp-universal, rama «universal»): además engancha los
 * juegos que cargan la capa de DLSS por un plugin (Unreal). Se compila en esta PC; no hay de dónde bajarla.
 */
const UNIVERSAL = "FrameWarp-universal.addon64";

/** Huellas (SHA-256) que fija el instalador del autor para la versión de arriba. */
export const HUELLAS: Record<string, string> = {
  "dxgi.dll": "0cee63f9c9f13f3ac909c5b4903f4dbb4b719a7ab3b4f13b0deaf83c814b94f7",
  "dxcompiler.dll": "518cca724267f5d89e1ab5610b70cdcb29311ed65bb9f20ce956f451e7245238",
  "dxil.dll": "5f85c590a2580c261c8969d1667b8ffeb9bd4bb4e983e067ec880ae4e7039b85",
  [COMPLEMENTO]: "b01a21ef6b5b3c5bb42eff6f1fc20a3a997dc2310ebe7a95d07f652a23d85c3c",
  [NVIDIA]: "4cd075c1602458f731480db39c8c84965fb15c36e77c5ecc3304a6c199a893d2",
  [UNIVERSAL]: "ef53ac360baf337400398f829a8407de9c3128b315c0a4e7d0b0417017b42798",
};
const PUBLICAS = ["dxgi.dll", "dxcompiler.dll", "dxil.dll", COMPLEMENTO] as const;

/** De dónde baja cada pieza pública. ReShade viene como un .exe con un zip pegado al final (no se ejecuta). */
const DESCARGAS = {
  complemento: `https://github.com/chasmlol/reflex2-framewarp-reshade/releases/download/${VERSION_FRAMEWARP}/${COMPLEMENTO}`,
  reshade: { url: "https://reshade.me/downloads/ReShade_Setup_6.8.0_Addon.exe", huella: "afe4c8f13048306307983b8b3d41d5bf00a86820440b0e57dea10950e1176445", zipDesde: 153088 },
  compilador: { url: "https://github.com/microsoft/DirectXShaderCompiler/releases/download/v1.10.2611/dxc_2026_11_26.zip", huella: "c3a3a2ae487b80907671eb2b141749a875fe316f50de228d1bf20eb96374f113" },
};

export const dirKit = () => process.env.GEEPER_FRAMEWARP ?? path.join(ESTUDIO, "framewarp");

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
async function huellaDe(ruta: string): Promise<string | null> {
  try {
    return sha256(await fs.readFile(ruta));
  } catch {
    return null;
  }
}

// --- El ejecutable: qué importa ------------------------------------------------------------------

/** Las bibliotecas que importa un .exe de 64 bits y, de las que interesan, sus funciones. `null`: no es un PE64 legible. */
export async function importsDeExe(ruta: string, interesan: readonly string[] = ["sl.interposer.dll", "user32.dll"]): Promise<{ dlls: string[]; funciones: Record<string, string[]> } | null> {
  let f: fs.FileHandle;
  try {
    f = await fs.open(ruta, "r");
  } catch {
    return null;
  }
  try {
    const leer = async (pos: number, largo: number) => {
      const b = Buffer.alloc(largo);
      const { bytesRead } = await f.read(b, 0, largo, pos);
      return b.subarray(0, bytesRead);
    };
    const cab = await leer(0, 8192);
    if (cab.length < 0x40 || cab.readUInt16LE(0) !== 0x5a4d) return null;
    const pe = cab.readUInt32LE(0x3c);
    if (pe + 24 + 128 > cab.length || cab.readUInt32LE(pe) !== 0x4550) return null;
    const opcional = pe + 24;
    if (cab.readUInt16LE(opcional) !== 0x20b) return null; // sólo PE32+ (64 bits)
    const nSecciones = cab.readUInt16LE(pe + 6);
    const tabla = opcional + cab.readUInt16LE(pe + 20);
    if (tabla + nSecciones * 40 > cab.length) return null;
    const secciones = Array.from({ length: nSecciones }, (_, i) => {
      const s = tabla + i * 40;
      return { tamVirtual: cab.readUInt32LE(s + 8), rva: cab.readUInt32LE(s + 12), tamArchivo: cab.readUInt32LE(s + 16), pos: cab.readUInt32LE(s + 20) };
    });
    const aArchivo = (rva: number): number | null => {
      const s = secciones.find((x) => rva >= x.rva && rva < x.rva + Math.max(x.tamVirtual, x.tamArchivo));
      return s && rva - s.rva < s.tamArchivo ? s.pos + (rva - s.rva) : null;
    };
    const texto = async (rva: number): Promise<string> => {
      const pos = aArchivo(rva);
      if (pos === null) return "";
      const b = await leer(pos, 128);
      const fin = b.indexOf(0);
      return b.subarray(0, fin < 0 ? b.length : fin).toString("latin1");
    };
    const rvaImports = cab.readUInt32LE(opcional + 112 + 8);
    const posImports = rvaImports ? aArchivo(rvaImports) : null;
    const dlls: string[] = [];
    const funciones: Record<string, string[]> = {};
    if (posImports === null) return { dlls, funciones };
    const quiero = new Set(interesan.map((d) => d.toLowerCase()));
    for (let i = 0; i < 2000; i++) {
      const d = await leer(posImports + i * 20, 20);
      if (d.length < 20 || d.readUInt32LE(12) === 0) break;
      const dll = (await texto(d.readUInt32LE(12))).toLowerCase();
      if (!dll) continue;
      dlls.push(dll);
      if (!quiero.has(dll)) continue;
      const posNombres = aArchivo(d.readUInt32LE(0) || d.readUInt32LE(16));
      if (posNombres === null) continue;
      const lista = (funciones[dll] ??= []);
      for (let k = 0; k < 20000; k++) {
        const t = await leer(posNombres + k * 8, 8);
        if (t.length < 8) break;
        const v = t.readBigUInt64LE(0);
        if (v === 0n) break;
        if (v >> 63n) continue; // importada por número, sin nombre
        const nombre = await texto(Number(v & 0x7fffffffn) + 2);
        if (nombre) lista.push(nombre);
      }
    }
    return { dlls, funciones };
  } catch {
    return null;
  } finally {
    await f.close();
  }
}

// --- Dónde están los juegos ----------------------------------------------------------------------

export type Tienda = "steam" | "epic" | "xbox" | "otra";
const LUGARES: [string, Tienda][] = [
  ["SteamLibrary/steamapps/common", "steam"], ["Program Files (x86)/Steam/steamapps/common", "steam"], ["Steam/steamapps/common", "steam"],
  ["Program Files/Epic Games", "epic"], ["Epic Games", "epic"], ["Juegos/Epic", "epic"], ["Games/Epic", "epic"],
  ["GOG Games", "otra"], ["Program Files (x86)/GOG Galaxy/Games", "otra"], ["XboxGames", "xbox"], ["Xbox", "xbox"],
];

/** Las carpetas donde las tiendas dejan los juegos. `GEEPER_JUEGOS_PC` (varias, separadas como PATH) manda. */
export async function raicesDeJuegos(env: Record<string, string | undefined> = process.env): Promise<{ carpeta: string; tienda: Tienda }[]> {
  if (env.GEEPER_JUEGOS_PC) return env.GEEPER_JUEGOS_PC.split(path.delimiter).filter(Boolean).map((carpeta) => ({ carpeta, tienda: "otra" as Tienda }));
  let discos: string[] = [];
  if (SISTEMA === "windows") discos = [..."CDEFGHIJKLMNOPQRSTUVWXYZ"].map((l) => `${l}:\\`);
  else if (esWsl(env)) discos = (await fs.readdir("/mnt").catch(() => [])).filter((d) => /^[a-z]$/.test(d)).map((d) => `/mnt/${d}`);
  const raices: { carpeta: string; tienda: Tienda }[] = [];
  for (const disco of discos)
    for (const [lugar, tienda] of LUGARES) {
      const carpeta = path.join(disco, ...lugar.split("/"));
      if (existsSync(carpeta)) raices.push({ carpeta, tienda });
    }
  return raices;
}

// --- Revisar un juego ----------------------------------------------------------------------------

export type Veredicto = "puesto" | "listo" | "en-linea" | "tienda" | "otro-cambio" | "sin-dlss" | "no-sirve";
export interface JuegoPc {
  id: string;
  nombre: string;
  tienda: Tienda;
  veredicto: Veredicto;
  /** En palabras simples, por qué sí o por qué no. */
  motivo: string;
  /** Lo probó el autor del complemento (hoy, sólo Cyberpunk 2077). */
  probado: boolean;
  /** Ya tiene el complemento pero le falta el archivo de NVIDIA. */
  faltaNvidia: boolean;
  /** Carga DLSS por un plugin (Unreal): lleva la versión propia del complemento, que nadie ha probado jugando. */
  enPruebas: boolean;
  /** Geeper sabe cómo abrirlo (por su tienda o por su ejecutable). */
  sePuedeAbrir: boolean;
}
interface Revisado extends JuegoPc { carpeta: string; dirExe: string | null; abrir: string | null; exe: string | null }

const PROTECCION = /^(easyanticheat|eaanticheat|battleye|beservice|beclient|gameguard|vgk|vanguard|anti-?cheat|xigncode|nprotect|punkbuster|faceit)/i;
const NO_ES_EL_JUEGO = /crash|report|redist|setup|unins|launcher|prelaunch|cef|helper|installer|bootstrap|benchmark|vc_?redist|dxsetup|ue4prereq|ueprereq/i;
const NECESITA_SL = ["slSetConstants", "slSetTag", "slEvaluateFeature"];
const MAX_CARPETAS = 3000;

export const MOTIVOS: Record<Veredicto, string> = {
  puesto: "Ya lo tiene puesto.",
  listo: "Se puede poner.",
  "en-linea": "Se juega en línea y tiene protección contra trampas. Cambiarlo puede hacer que te suspendan la cuenta, así que Geeper no lo toca.",
  tienda: "Es de la tienda de Xbox, que no deja sumarle nada al juego.",
  "otro-cambio": "Ya tiene otro cambio de gráficos instalado. Para no romperlo, Geeper no lo toca.",
  "sin-dlss": "No usa DLSS de NVIDIA, y de ahí saca el complemento lo que necesita.",
  "no-sirve": "Usa DLSS, pero de una forma que este complemento todavía no sabe leer.",
};

interface Hallazgos { exes: { ruta: string; peso: number }[]; streamline: boolean; proteccion: boolean; tienda: boolean }

async function recorrer(carpeta: string, hondo = 6): Promise<Hallazgos> {
  const h: Hallazgos = { exes: [], streamline: false, proteccion: false, tienda: false };
  let vistas = 0;
  const cola: [string, number][] = [[carpeta, 0]];
  while (cola.length && vistas < MAX_CARPETAS) {
    const [dir, nivel] = cola.shift()!;
    vistas++;
    const entradas = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const e of entradas) {
      const nombre = e.name.toLowerCase();
      if (PROTECCION.test(nombre)) h.proteccion = true;
      if (e.isDirectory()) {
        if (nivel < hondo) cola.push([path.join(dir, e.name), nivel + 1]);
      } else if (nombre === "sl.interposer.dll") h.streamline = true;
      else if (nombre === "appxmanifest.xml" || nombre === "microsoftgame.config") h.tienda = true;
      else if (nombre.endsWith(".exe") && !NO_ES_EL_JUEGO.test(nombre)) {
        const peso = (await fs.stat(path.join(dir, e.name)).catch(() => null))?.size ?? 0;
        if (peso >= 1_000_000) h.exes.push({ ruta: path.join(dir, e.name), peso });
      }
    }
  }
  // Primero el que se llama como el juego y no está entre herramientas (editores, kits de mods); luego, el más grande.
  const clave = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, "");
  const juego = clave(path.basename(carpeta));
  const puntos = (ruta: string) => {
    const nombre = clave(path.basename(ruta, ".exe"));
    const parecido = nombre.length >= 4 && (juego.includes(nombre) || nombre.includes(juego)) ? 2 : 0;
    return parecido - (/[\\/](tools?|editor|sdk|redmod|modkit|modding)[\\/]/i.test(ruta.slice(carpeta.length)) ? 2 : 0);
  };
  h.exes.sort((a, b) => puntos(b.ruta) - puntos(a.ruta) || b.peso - a.peso);
  return h;
}

/** Revisa la carpeta de un juego y dice si se le puede poner el complemento. No cambia nada. */
export async function revisarJuego(carpeta: string, tienda: Tienda = "otra"): Promise<Revisado> {
  const real = await fs.realpath(carpeta).catch(() => carpeta);
  const nombre = path.basename(carpeta);
  const h = await recorrer(real);
  // Los de la tienda de Xbox sólo se abren desde su app.
  const exe = h.tienda || tienda === "xbox" ? null : (h.exes[0]?.ruta ?? null);
  const base = {
    id: createHash("sha1").update(real).digest("hex").slice(0, 12), nombre, tienda, carpeta: real, probado: /cyberpunk/i.test(nombre),
    faltaNvidia: false, enPruebas: false, abrir: null, exe, sePuedeAbrir: exe !== null,
  };
  const con = (veredicto: Veredicto, dirExe: string | null = null, extra: Partial<Revisado> = {}): Revisado => ({ ...base, veredicto, motivo: MOTIVOS[veredicto], dirExe, ...extra });
  if (h.proteccion) return con("en-linea");
  if (h.tienda || tienda === "xbox") return con("tienda");
  for (const exe of h.exes.slice(0, 6)) {
    const imp = await importsDeExe(exe.ruta);
    const sl = imp?.funciones["sl.interposer.dll"];
    // La capa de DLSS tiene que estar junto al ejecutable: así se descartan las herramientas que traen su propia copia del motor.
    if (!imp || !sl || !existsSync(path.join(path.dirname(exe.ruta), "sl.interposer.dll"))) continue;
    const mouse = imp.funciones["user32.dll"]?.includes("GetRawInputData");
    if (!mouse || NECESITA_SL.some((f) => !sl.includes(f))) return con("no-sirve");
    return conExe(path.dirname(exe.ruta), false);
  }
  if (!h.streamline) return con("sin-dlss");
  // Carga la capa de DLSS por un plugin (Unreal). Sirve el ejecutable que importa dxgi.dll: así ReShade entra antes
  // que esa capa y el complemento la alcanza a enganchar al cargarse.
  for (const exe of h.exes.slice(0, 6)) {
    const imp = await importsDeExe(exe.ruta, []);
    if (imp?.dlls.includes("dxgi.dll")) return conExe(path.dirname(exe.ruta), true);
  }
  return con("no-sirve");

  async function conExe(dirExe: string, enPruebas: boolean): Promise<Revisado> {
    if (existsSync(path.join(dirExe, COMPLEMENTO))) return con("puesto", dirExe, { enPruebas, faltaNvidia: (await huellaDe(path.join(dirExe, NVIDIA))) !== HUELLAS[NVIDIA] });
    const dxgi = await huellaDe(path.join(dirExe, "dxgi.dll"));
    if (dxgi && dxgi !== HUELLAS["dxgi.dll"]) return con("otro-cambio");
    return con("listo", dirExe, { enPruebas });
  }
}

let memoria: { cuando: number; juegos: Revisado[] } | null = null;

async function revisarTodos(fresco = false): Promise<Revisado[]> {
  if (!fresco && memoria && Date.now() - memoria.cuando < 5 * 60_000) return memoria.juegos;
  const vistos = new Map<string, Revisado>();
  for (const raiz of await raicesDeJuegos()) {
    const entradas = await fs.readdir(raiz.carpeta, { withFileTypes: true }).catch(() => []);
    const carpetas = entradas.filter((e) => e.isDirectory() || e.isSymbolicLink()).map((e) => path.join(raiz.carpeta, e.name));
    for (const j of await Promise.all(carpetas.map((c) => revisarJuego(c, raiz.tienda)))) if (!vistos.has(j.id)) vistos.set(j.id, j);
  }
  // Lo que saben las tiendas: el nombre de verdad y cómo abrirlo.
  const fichas = await fichasDeTiendas();
  for (const j of vistos.values()) {
    const f = fichas.get(j.carpeta);
    if (!f) continue;
    j.nombre = f.nombre || j.nombre;
    j.abrir = f.abrir;
    j.sePuedeAbrir = true;
  }
  const orden: Veredicto[] = ["puesto", "listo", "no-sirve", "otro-cambio", "en-linea", "tienda", "sin-dlss"];
  const juegos = [...vistos.values()].sort((a, b) => orden.indexOf(a.veredicto) - orden.indexOf(b.veredicto) || a.nombre.localeCompare(b.nombre, "es"));
  memoria = { cuando: Date.now(), juegos };
  return juegos;
}

const publico = ({ carpeta: _c, dirExe: _d, abrir: _a, exe: _e, ...j }: Revisado): JuegoPc => j;

/** Los juegos de la computadora, sin rutas: los que ya lo tienen y los que pueden primero. Lo que no es un juego (sin ejecutable propio) no sale. */
export async function juegosPc(fresco = false): Promise<JuegoPc[]> {
  // (Una carpeta sin ejecutable es un resto de un juego que ya se quitó.)
  return (await revisarTodos(fresco)).filter((j) => j.sePuedeAbrir || j.tienda === "xbox").filter((j) => j.veredicto === "puesto" || j.veredicto === "listo" || !/redist|shared|configs|launcher|bonus|steamvr|gamesave/i.test(j.nombre)).map(publico);
}

// --- Las piezas ----------------------------------------------------------------------------------

export interface EstadoKit { faltan: string[]; nvidia: boolean }

/** Qué piezas públicas faltan en la carpeta de Geeper y si ya se tiene el archivo de NVIDIA. */
export async function estadoKit(): Promise<EstadoKit> {
  const kit = dirKit();
  const faltan: string[] = [];
  for (const p of PUBLICAS) if ((await huellaDe(path.join(kit, p))) !== HUELLAS[p]) faltan.push(p);
  return { faltan, nvidia: (await huellaDe(path.join(kit, NVIDIA))) === HUELLAS[NVIDIA] };
}

async function bajar(url: string, huella: string): Promise<Buffer> {
  const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 Geeper" }, signal: AbortSignal.timeout(5 * 60_000) });
  if (!r.ok) throw new Error(`No pude bajar una pieza (${r.status}). Revisa tu conexión y vuelve a intentar.`);
  const b = Buffer.from(await r.arrayBuffer());
  if (sha256(b) !== huella) throw new Error("Una pieza que bajé no es la que esperaba, así que no la uso. Puede haber una versión nueva del complemento.");
  return b;
}

async function guardarPieza(nombre: string, datos: Uint8Array): Promise<void> {
  if (sha256(datos) !== HUELLAS[nombre]) throw new Error(`La pieza ${nombre} no es la que esperaba, así que no la uso.`);
  await fs.mkdir(dirKit(), { recursive: true });
  await fs.writeFile(path.join(dirKit(), nombre), datos);
}

/** Baja las piezas públicas que falten (ReShade, el compilador de Microsoft y el complemento), comprobando cada huella. */
export async function prepararKit(): Promise<EstadoKit> {
  const { faltan } = await estadoKit();
  if (faltan.includes(COMPLEMENTO)) await guardarPieza(COMPLEMENTO, await bajar(DESCARGAS.complemento, HUELLAS[COMPLEMENTO] ?? ""));
  if (faltan.includes("dxgi.dll")) {
    const exe = await bajar(DESCARGAS.reshade.url, DESCARGAS.reshade.huella);
    const zip = unzipSync(exe.subarray(DESCARGAS.reshade.zipDesde), { filter: (a) => a.name === "ReShade64.dll" });
    await guardarPieza("dxgi.dll", zip["ReShade64.dll"] ?? new Uint8Array());
  }
  if (faltan.includes("dxcompiler.dll") || faltan.includes("dxil.dll")) {
    const zip = unzipSync(await bajar(DESCARGAS.compilador.url, DESCARGAS.compilador.huella), { filter: (a) => /^bin[\\/]x64[\\/](dxcompiler|dxil)\.dll$/.test(a.name) });
    for (const [nombre, datos] of Object.entries(zip)) await guardarPieza(path.basename(nombre.replace(/\\/g, "/")), datos);
  }
  return estadoKit();
}

/** Busca el archivo de NVIDIA donde ya esté (un juego que lo tenga o THE FINALS) y lo guarda con las demás piezas. */
async function traerNvidia(juegos: readonly Revisado[]): Promise<boolean> {
  const destino = path.join(dirKit(), NVIDIA);
  if ((await huellaDe(destino)) === HUELLAS[NVIDIA]) return true;
  const lugares = juegos.flatMap((j) => (j.dirExe ? [path.join(j.dirExe, NVIDIA)] : []));
  for (const j of juegos)
    if (/the finals/i.test(j.nombre)) lugares.push(path.join(j.carpeta, "Engine", "Plugins", "Runtime", "Nvidia", "StreamlineCore", "Binaries", "ThirdParty", "Win64", NVIDIA));
  for (const lugar of lugares)
    if ((await huellaDe(lugar)) === HUELLAS[NVIDIA]) {
      await fs.mkdir(dirKit(), { recursive: true });
      await fs.copyFile(lugar, destino);
      return true;
    }
  return false;
}

// --- Poner y quitar ------------------------------------------------------------------------------

async function leerRegistro(dirExe: string): Promise<Record<string, string>> {
  try {
    const r: unknown = JSON.parse(await fs.readFile(path.join(dirExe, REGISTRO), "utf8"));
    if (r && typeof r === "object") return Object.fromEntries(Object.entries(r).filter(([k, v]) => k in HUELLAS && k !== UNIVERSAL && typeof v === "string")) as Record<string, string>;
  } catch { /* sin registro: nada es de Geeper */ }
  return {};
}

/** De dónde sale cada pieza y qué huella debe tener: el complemento cambia según cómo cargue DLSS el juego. */
const origenDe = (p: string, enPruebas: boolean) => (p === COMPLEMENTO && enPruebas ? UNIVERSAL : p);
const esComplemento = (huella: string) => huella === HUELLAS[COMPLEMENTO] || huella === HUELLAS[UNIVERSAL];

const ocupado = (e: unknown) => ["EBUSY", "EPERM", "EACCES"].includes((e as NodeJS.ErrnoException)?.code ?? "");
const CIERRA = "Cierra el juego y vuelve a intentar.";

/** Los ajustes con los que arranca: tope de 80 imágenes reales por segundo (menos carga para la tarjeta) y sin el tutorial de ReShade. */
const AJUSTES_INICIALES = "[FrameWarp]\r\nBaseFpsCap=1\r\nBaseFpsLimit=80\r\n\r\n[OVERLAY]\r\nTutorialProgress=4\r\n";

export interface Resultado { juego: JuegoPc; faltaNvidia: boolean }

async function elJuego(id: string): Promise<Revisado> {
  const j = (await revisarTodos()).find((x) => x.id === id);
  if (!j) throw new Error("Ya no encuentro ese juego. Vuelve a buscar los juegos.");
  return j;
}

/** Le pone el complemento a un juego (o le suma lo que le falte). Sólo copia archivos nuevos: nunca pisa uno ajeno. */
export async function ponerEnJuego(id: string): Promise<Resultado> {
  const j = await elJuego(id);
  if ((j.veredicto !== "listo" && j.veredicto !== "puesto") || !j.dirExe) throw new Error(j.motivo);
  const dir = j.dirExe;
  if ((await prepararKit()).faltan.length) throw new Error("No pude juntar las piezas. Revisa tu conexión y vuelve a intentar.");
  if (j.enPruebas && (await huellaDe(path.join(dirKit(), UNIVERSAL))) !== HUELLAS[UNIVERSAL])
    throw new Error("Falta la versión del complemento para este tipo de juego. Hay que compilarla en esta computadora.");
  const hayNvidia = await traerNvidia(await revisarTodos());
  const registro = await leerRegistro(dir);
  const piezas = [...PUBLICAS, ...(hayNvidia ? [NVIDIA] : [])];
  for (const p of piezas) {
    const actual = await huellaDe(path.join(dir, p));
    const esperada = HUELLAS[origenDe(p, j.enPruebas)];
    if (actual && actual !== esperada && !(p === COMPLEMENTO && (registro[p] === actual || esComplemento(actual)))) throw new Error(MOTIVOS["otro-cambio"]);
  }
  try {
    for (const p of piezas) {
      const destino = path.join(dir, p);
      const esperada = HUELLAS[origenDe(p, j.enPruebas)] ?? "";
      if ((await huellaDe(destino)) === esperada) continue;
      const temporal = `${destino}.geeper-nuevo`;
      await fs.copyFile(path.join(dirKit(), origenDe(p, j.enPruebas)), temporal);
      await fs.rename(temporal, destino);
      registro[p] = esperada;
    }
    await fs.writeFile(path.join(dir, REGISTRO), JSON.stringify(registro));
    if (!existsSync(path.join(dir, AJUSTES))) await fs.writeFile(path.join(dir, AJUSTES), AJUSTES_INICIALES);
  } catch (e) {
    throw ocupado(e) ? new Error(`No pude cambiar los archivos del juego. ${CIERRA}`) : e;
  }
  memoria = null;
  const despues = await revisarJuego(j.carpeta, j.tienda);
  return { juego: publico(despues), faltaNvidia: !hayNvidia };
}

/** Quita lo que Geeper (o el instalador del autor) puso. Si hay otros complementos de ReShade, deja lo que comparten. Tus ajustes se quedan. */
export async function quitarDeJuego(id: string): Promise<Resultado> {
  const j = await elJuego(id);
  if (j.veredicto !== "puesto" || !j.dirExe) throw new Error("Este juego no tiene el complemento puesto.");
  const dir = j.dirExe;
  const registro = await leerRegistro(dir);
  if (!Object.keys(registro).length) throw new Error("A este juego se lo pusieron a mano, así que no sé qué archivos son suyos. Quita FrameWarp.addon64 de la carpeta del juego.");
  const otros = (await fs.readdir(dir)).some((n) => /\.addon(32|64)?$/i.test(n) && n.toLowerCase() !== COMPLEMENTO.toLowerCase());
  try {
    for (const [p, huella] of Object.entries(registro)) {
      if (otros && p !== COMPLEMENTO) continue;
      if ((await huellaDe(path.join(dir, p))) === huella) await fs.rm(path.join(dir, p));
    }
    await fs.rm(path.join(dir, REGISTRO), { force: true });
  } catch (e) {
    throw ocupado(e) ? new Error(`No pude quitar los archivos del juego. ${CIERRA}`) : e;
  }
  memoria = null;
  return { juego: publico(await revisarJuego(j.carpeta, j.tienda)), faltaNvidia: false };
}

// --- Lo que saben las tiendas --------------------------------------------------------------------

interface Ficha { nombre: string; abrir: string }

/** `C:\\Juegos\\X` → la misma carpeta vista desde aquí (en WSL, `/mnt/c/Juegos/X`). */
export function deWindows(ruta: string, wsl = esWsl()): string {
  const m = /^([A-Za-z]):[\\/](.*)$/.exec(ruta);
  return wsl && m ? `/mnt/${m[1]!.toLowerCase()}/${m[2]!.replace(/\\/g, "/")}` : ruta;
}

/** Lo contrario: `/mnt/d/Juegos/X.exe` → `D:\\Juegos\\X.exe`, que es lo que entiende Windows. */
export function aWindows(ruta: string): string {
  const m = /^\/mnt\/([a-z])\/(.*)$/.exec(ruta);
  return m ? `${m[1]!.toUpperCase()}:\\${m[2]!.replace(/\//g, "\\")}` : ruta;
}

/** La ficha de Steam de un juego (`appmanifest_*.acf`): su número, su nombre y su carpeta. */
export function leerFichaSteam(texto: string): { appid: string; nombre: string; carpeta: string } | null {
  const campo = (c: string) => new RegExp(`"${c}"\\s+"([^"]*)"`, "i").exec(texto)?.[1] ?? "";
  const appid = campo("appid"), carpeta = campo("installdir");
  return /^\d+$/.test(appid) && carpeta ? { appid, nombre: campo("name"), carpeta } : null;
}

/** La ficha de Epic (`*.item`). Sólo el juego en sí: ni sus extras ni sus herramientas. */
export function leerFichaEpic(texto: string): { nombre: string; carpeta: string; abrir: string } | null {
  try {
    const d = JSON.parse(texto) as Record<string, unknown>;
    const t = (c: string) => (typeof d[c] === "string" ? (d[c] as string) : "");
    const partes = [t("CatalogNamespace"), t("CatalogItemId"), t("AppName")];
    if (t("MainGameAppName") || !/\.exe$/i.test(t("LaunchExecutable")) || !t("InstallLocation") || partes.some((x) => !/^[\w-]+$/.test(x))) return null;
    return { nombre: t("DisplayName"), carpeta: t("InstallLocation"), abrir: `com.epicgames.launcher://apps/${partes.join("%3A")}?action=launch&silent=true` };
  } catch {
    return null;
  }
}

async function fichasDeTiendas(): Promise<Map<string, Ficha>> {
  const fichas = new Map<string, Ficha>();
  const real = (c: string) => fs.realpath(c).catch(() => null);
  const leer = async (dir: string, termina: string) =>
    Promise.all((await fs.readdir(dir).catch(() => [])).filter((n) => n.endsWith(termina)).map((n) => fs.readFile(path.join(dir, n), "utf8").catch(() => "")));
  for (const raiz of await raicesDeJuegos()) {
    if (raiz.tienda !== "steam") continue;
    for (const texto of await leer(path.dirname(raiz.carpeta), ".acf")) {
      const f = leerFichaSteam(texto);
      const carpeta = f && (await real(path.join(raiz.carpeta, f.carpeta)));
      if (f && carpeta) fichas.set(carpeta, { nombre: f.nombre, abrir: `steam://rungameid/${f.appid}` });
    }
  }
  const epic = process.env.GEEPER_FICHAS_EPIC ?? deWindows("C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests");
  for (const texto of await leer(epic, ".item")) {
    const f = leerFichaEpic(texto);
    const carpeta = f && (await real(deWindows(f.carpeta)));
    if (f && carpeta) fichas.set(carpeta, { nombre: f.nombre, abrir: f.abrir });
  }
  return fichas;
}

// --- Abrir un juego ------------------------------------------------------------------------------

/** ¿Está Geeper usando la tarjeta de video ahora? (El candado deja escrito quién lo tiene.) */
async function tarjetaOcupada(): Promise<boolean> {
  return (await fs.readFile(`${GPU_LOCK_FILE}.owner`, "utf8").catch(() => "")).trim() !== "";
}

/** Cómo se abre: por su tienda si se sabe (así entra con tu cuenta y tus partidas); si no, su ejecutable. Windows decide con qué. */
export function comandoAbrir(j: { abrir: string | null; exe: string | null }, wsl = esWsl()): { programa: string; args: string[] } | null {
  const destino = j.abrir ?? (j.exe ? aWindows(j.exe) : null);
  if (!destino) return null;
  const propio = deWindows("C:\\Windows\\System32\\rundll32.exe", wsl);
  return { programa: wsl && existsSync(propio) ? propio : "rundll32.exe", args: ["url.dll,FileProtocolHandler", destino] };
}

/** Abre un juego instalado, como si lo abrieras tú. No si Geeper tiene la tarjeta ocupada: los dos a la vez cuelgan la computadora. */
export async function abrirJuego(id: string, op: { ocupada?: () => Promise<boolean>; lanzar?: (programa: string, args: string[]) => void } = {}): Promise<{ nombre: string }> {
  const j = await elJuego(id);
  const c = comandoAbrir(j);
  if (!c) throw new Error(j.tienda === "xbox" ? "Los juegos de la tienda de Xbox se abren desde la app de Xbox." : "No sé cómo abrir este juego. Ábrelo desde su tienda.");
  if (await (op.ocupada ?? tarjetaOcupada)()) throw new Error("Geeper está usando la tarjeta de video ahora. Espera a que termine ese trabajo (está en Trabajos) y abre el juego después.");
  (op.lanzar ?? ((programa, args) => execFile(programa, args, { windowsHide: true }, () => undefined).unref()))(c.programa, c.args);
  return { nombre: j.nombre };
}

// --- Ideas para un juego propio ------------------------------------------------------------------

const IdeasJuego = z.object({
  tipo: z.string().max(200),
  mecanicas: z.array(z.string().max(160)).max(6),
  ideas: z.array(z.object({ titulo: z.string().min(2).max(80), descripcion: z.string().min(15).max(900) })).min(1).max(5),
});
export type IdeasJuego = z.infer<typeof IdeasJuego>;

/** Lo que se le pide a la IA: mirar el tipo de juego, nunca copiarlo. */
export function promptIdeas(nombre: string): string {
  return [
    `Eres diseñador de minijuegos. La persona tiene instalado el videojuego «${nombre}» y quiere crear un juego PROPIO y original del mismo tipo. No quiere una copia.`,
    "1. En `tipo`, di en una frase corta qué tipo de juego es (por ejemplo: «aventura de mundo abierto con criaturas que atrapas»). Si no lo conoces, escribe «No lo conozco» y guíate por lo que sugiere su nombre.",
    "2. En `mecanicas`, de 3 a 5 mecánicas generales de ese tipo de juego, cada una en pocas palabras.",
    "3. En `ideas`, 3 minijuegos distintos que usen esas mecánicas. Cada uno con `titulo` (un nombre nuevo) y `descripcion` (de 2 a 4 frases: qué haces, contra qué o quién, cómo se gana y cómo se ve).",
    "Reglas de las ideas:",
    `- Todo nuevo: personajes, mundo, historia y nombre inventados por ti. Prohibido usar el nombre, los personajes, los lugares, la historia, las marcas o el estilo visual de «${nombre}» o de cualquier otro juego, película o serie que exista.`,
    "- Son minijuegos en 2D para el navegador, sencillos: una pantalla o pocos niveles, de plataformas, vista desde arriba, tablero o casillas, defender una ruta, o de menús y preguntas.",
    "- En español, con tuteo, palabras simples.",
    "Responde sólo con el JSON.",
  ].join("\n");
}

const sinSignos = (t: string) => t.toLowerCase().normalize("NFD").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

/** Quita las ideas que nombran al juego original (o a una de sus palabras largas): tienen que ser juegos nuevos. */
export function ideasOriginales(nombre: string, r: IdeasJuego): IdeasJuego {
  const palabras = sinSignos(nombre).split(" ").filter((p) => p.length >= 5 && !/^\d+$/.test(p));
  const nombra = (t: string) => palabras.some((p) => sinSignos(t).includes(p));
  return { ...r, mecanicas: r.mecanicas.filter((m) => !nombra(m)), ideas: r.ideas.filter((i) => !nombra(i.titulo) && !nombra(i.descripcion)) };
}

/** Mira qué tipo de juego es uno instalado y propone juegos propios de ese tipo, para el creador de Juegos. Usa la IA local. */
export async function ideasDeJuego(id: string, op: Partial<OpcionesLlm> = {}): Promise<IdeasJuego & { nombre: string }> {
  const j = await elJuego(id);
  const r = await pedirJson(MODELO_GANCHOS, promptIdeas(j.nombre), IdeasJuego, { tarea: "juegos: ideas", temperatura: 0.7, timeoutMs: 240_000, ...op });
  const limpio = ideasOriginales(j.nombre, r.datos);
  if (!limpio.ideas.length) throw new Error("Las ideas salieron demasiado parecidas al juego original. Vuelve a pedirlas.");
  return { ...limpio, nombre: j.nombre };
}
