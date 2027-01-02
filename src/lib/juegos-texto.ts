/**
 * «Juegos»: Geeper crea juegos para el navegador con OpenGame (github.com/leigest519/OpenGame, Apache-2.0),
 * todo en esta computadora. Aquí va lo que no toca el disco: los pedidos, el prompt y los permisos del
 * agente, y cómo se lee su avance. Lo que toca el disco y los procesos está en juegos.ts; el puente que le
 * da al agente la IA local (texto con llama.cpp, dibujos con Z-Image), en juegos-puente.ts.
 */
import { z } from "zod";

export const IdJuego = z.string().regex(/^[a-z0-9][a-z0-9-]{2,70}$/, "Ese juego no existe");

/**
 * Con qué modelo piensa el agente. Los dos son GGUF locales que abre llama.cpp; ninguno sale de la PC.
 * `calidad` es Qwen4-35B-A3B a 4 bits (el más capaz de la PC; sus expertos van a la RAM, pero sólo usa ~3B por
 * palabra); `rapido` es Qwen3.8-27B a 3 bits, que cabe entero en la tarjeta. Los dos con MTP.
 */
export const MOTORES_JUEGO = {
  calidad: {
    nombre: "Mejor resultado",
    descripcion: "Programa con más cuidado. Tarda más que «Más rápido».",
    modelo: "qwen4-35b-a3b",
  },
  rapido: {
    nombre: "Más rápido",
    descripcion: "Unas 3 veces más rápido, para ideas sencillas o para probar.",
    modelo: "qwen3.8-27b-iq3",
  },
} as const;
export type MotorJuego = keyof typeof MOTORES_JUEGO;

export const PedidoJuego = z.object({
  descripcion: z.string().trim().min(15, "Cuéntalo con un poco más de detalle (qué haces, contra qué, cómo se gana).").max(3000),
  motor: z.enum(["calidad", "rapido"]).default("calidad"),
});
export type PedidoJuego = z.infer<typeof PedidoJuego>;

export const PedidoCambio = z.object({
  cambio: z.string().trim().min(5, "Di qué quieres cambiar.").max(2000),
  motor: z.enum(["calidad", "rapido"]).optional(),
});

/** Lo que se guarda de cada juego en `juego.json`. */
export const MetaJuego = z.object({
  id: IdJuego,
  titulo: z.string(),
  descripcion: z.string(),
  motor: z.enum(["calidad", "rapido"]),
  creado: z.string(),
  actualizado: z.string(),
  /** nuevo: aún no se hizo nada; listo: se juega; con-problemas: se armó pero la revisión vio fallas. */
  estado: z.enum(["nuevo", "listo", "con-problemas", "fallido"]),
  cambios: z.array(z.object({ texto: z.string(), cuando: z.string() })).default([]),
  revision: z.object({
    ok: z.boolean(),
    errores: z.array(z.string()),
    vacio: z.boolean(),
    cuando: z.string(),
  }).nullable().default(null),
  /** Tipo de juego que eligió OpenGame (platformer, top_down…), si se supo. */
  tipo: z.string().nullable().default(null),
});
export type MetaJuego = z.infer<typeof MetaJuego>;

/** Nombre de carpeta a partir de la descripción: palabras simples + marca de tiempo (no se repite). */
export function slugJuego(descripcion: string, ahora = Date.now()): string {
  const base = descripcion
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((p) => p.length > 2 && !VACIAS.has(p))
    .slice(0, 4)
    .join("-");
  return `${base || "juego"}-${ahora.toString(36)}`;
}
const VACIAS = new Set(["que", "una", "uno", "con", "los", "las", "del", "por", "para", "juego", "quiero", "haz", "hazme", "crea", "donde", "como", "the", "and", "game"]);

/** Título provisional: la primera frase, corta. */
export function tituloProvisional(descripcion: string): string {
  const frase = descripcion.trim().split(/(?<=[.!?¡¿])\s|\n/)[0]!.replace(/[.!?]+$/, "").trim();
  const corta = frase.length > 60 ? `${frase.slice(0, 57).replace(/\s+\S*$/, "")}…` : frase;
  return corta ? corta[0]!.toLocaleUpperCase("es") + corta.slice(1) : "Juego nuevo";
}

/**
 * Reglas de Geeper que van al final del prompt de sistema de OpenGame (agent-test/prompts/custom.md, el que
 * usaron en su evaluación). Van en inglés como el resto del prompt: el agente sigue mejor un solo idioma.
 */
/**
 * Los sonidos que cada juego trae ya hechos (`public/assets/sfx/<clave>.mp3`): la clave con la que se cargan y el
 * sonido de audio-libre/ del que salen. Sin esto, el agente los escribe como notas de música y suenan todos igual.
 */
export const SONIDOS_JUEGO: Record<string, string> = {
  jump: "r-jump-soft", jump_8bit: "r-jump-chip", spring: "r-jump-spring", dash: "r-dash-air", land: "r-thump-book",
  coin: "coin", coin_8bit: "r-coin-chip", gem: "r-gem-sparkle", pickup: "r-pickup-blip", power_up: "power-up", power_up_8bit: "r-power-up-chip", extra_life: "r-one-up-chip", heal: "r-heal-chime",
  hit: "r-hit-punch", hit_critical: "r-hit-crit", hurt: "r-hurt-thud", hurt_8bit: "r-hurt-chip", shield: "r-shield-block", sword: "r-clash-sword", swing: "r-whoosh-fast",
  shoot: "r-shot-pistol", laser: "r-laser-pulse", laser_8bit: "r-laser-chip", bow: "r-bow-shot", explosion: "r-explosion-near", explosion_8bit: "r-explosion-chip",
  break_crate: "r-break-crate", break_glass: "r-glass-break", chest_open: "r-chest-open", door_open: "r-door-opening", splash: "r-splash-big", teleport: "r-teleport-in", magic: "r-magic-cast", secret: "r-secret-reveal",
  menu_move: "r-menu-move", menu_select: "r-menu-select", menu_back: "r-menu-back", countdown: "r-countdown-beep", go: "r-countdown-go", checkpoint: "r-checkpoint-chime",
  level_up: "r-level-up-fanfare", win: "r-win-fanfare", win_8bit: "r-win-chip", lose: "r-lose-descend", lose_8bit: "r-lose-chip", correct: "r-success-rise", wrong: "r-buzzer-deny",
};

export function reglasGeeper(): string {
  return `

# Geeper rules (highest priority)

You run inside Geeper, a local video studio. The person who asked for this game does not know how to program.

- All on-screen text (title, buttons, HUD, instructions, game over) MUST be in Spanish, addressing the player as "tú" (e.g. "Pulsa Espacio para saltar", "¡Ganaste!", "Jugar otra vez").
- Use original characters, names, logos and music. If the description mentions a brand, film, show or existing game, keep the genre and the feeling but invent your own characters and names. Never copy trademarked characters, logos or copyrighted music.
- The game must start with a title screen with a "Jugar" button, show the controls on screen, and have a clear way to win or lose and to play again.
- Controls must work with keyboard and mouse. Also support touch when it is simple (tap to jump/shoot).
- Generate images only with the generate_game_assets / generate_tilemap tools. Never download anything from the internet.
- Sound effects are ALREADY made: public/assets/sfx/<name>.mp3 with <name> one of: ${Object.keys(SONIDOS_JUEGO).join(", ")}. For each one you use, add { "type": "audio", "key": "sfx_<name>", "url": "assets/sfx/<name>.mp3" } to the audio section of public/assets/asset-pack.json (keep what is already there) and play it with this.sound.play("sfx_<name>", { volume: 0.5 }). Give a sound to every important action (jump, pick up, hit, win, lose, menu buttons), all from the same family: do not mix the _8bit ones with the others. Never ask generate_game_assets for "sfx": use it only for images and background music ("bgm").
- You may ONLY run these shell commands: the template/doc copy commands from the scaffold step (cp from the templates and docs folders, mkdir -p), "npm run build", "npm run test" and "npx tsc --noEmit". Any other command will be rejected. Dependencies are already installed: never run npm install.
- Do NOT run "npm run dev" or any server: Geeper opens the game in a browser and checks it after you finish.
- Keep the code small: reuse the template, share one helper instead of repeating code, and put enemies, levels and items in data tables. Never drop a requested feature, a control or an on-screen text to save code.
- Work autonomously until the game builds with zero errors. Do not ask questions: decide sensibly and continue.`;
}

/** Herramientas del agente (tools.core): todas las de OpenGame menos red, memoria global y subagentes. */
const HERRAMIENTAS = [
  "read_file", "read_many_files", "write_file", "edit", "glob", "grep_search", "list_directory", "todo_write",
  "classify_game_type", "generate_gdd", "generate_game_assets", "generate_tilemap",
] as const;

/** Los tipos de juego de OpenGame (carpetas de `templates/modules` y `docs/modules`). */
export const ARQUETIPOS = ["platformer", "top_down", "grid_logic", "tower_defense", "ui_heavy"] as const;

/**
 * Comandos que el agente puede correr. OpenGame acepta un comando si es igual a uno de estos o empieza con
 * él seguido de un espacio (cada parte de `&&`, `;` o `|` por separado; rechaza `$()` y comillas
 * invertidas). Son los cuatro pasos de copia de la plantilla de su prompt, para cada tipo de juego, y las
 * pruebas. Sin `npm install` (las dependencias ya están) ni `npm run dev` (un servidor que no termina). No es
 * una caja aislada: es lo mínimo para que copie la plantilla y pruebe que el juego compila.
 */
export function comandosPermitidos(plantillas: string, docs: string): string[] {
  return [
    `cp -r ${plantillas}/core/*`,
    ...ARQUETIPOS.map((a) => `cp -r ${plantillas}/modules/${a}/src/*`),
    `cp ${docs}/gdd/core.md`,
    `cp ${docs}/asset_protocol.md`,
    ...ARQUETIPOS.map((a) => `cp -r ${docs}/modules/${a}/*`),
    "mkdir -p docs/gdd",
    ...ARQUETIPOS.map((a) => `mkdir -p docs/modules/${a}`),
    "npm run build",
    "npm run test",
    "npm test",
    "npx tsc --noEmit",
  ];
}

/** `.qwen/settings.json` de la carpeta del juego: herramientas cerradas, sin telemetría ni actualizaciones. */
export function ajustesAgente(op: { plantillas: string; docs: string; umbralCompresion: number }): Record<string, unknown> {
  return {
    general: { disableAutoUpdate: true, disableUpdateNag: true, checkpointing: { enabled: false } },
    privacy: { usageStatisticsEnabled: false },
    telemetry: { enabled: false, logPrompts: false },
    security: { folderTrust: { enabled: false } },
    tools: { core: [...HERRAMIENTAS, ...comandosPermitidos(op.plantillas, op.docs).map((c) => `run_shell_command(${c})`)] },
    // llama.cpp corre con menos contexto que los 128K que OpenGame supone para un modelo que no conoce:
    // se resume la conversación antes de llenarlo.
    model: { chatCompression: { contextPercentageThreshold: op.umbralCompresion } },
  };
}

/** Lo que se le pide al agente: un juego nuevo, un cambio o arreglar lo que vio la revisión de Geeper. */
export function promptAgente(p: { descripcion: string; cambio?: string; problemas?: string[] }): string {
  const cita = (s: string) => `"""\n${s.trim().replace(/"""/g, "”””")}\n"""`;
  if (p.problemas?.length) {
    return `The game in this folder was checked by Geeper in a real browser and it has these problems:

${p.problemas.map((x) => `- ${x}`).join("\n")}

Fix them in the existing code (do not start over). Then run "npm run build" and fix every error until it builds cleanly. The original description of the game (in Spanish) was:
${cita(p.descripcion)}`;
  }
  if (p.cambio) {
    return `The game in this folder already exists and works. The person (who writes in Spanish) asks for this change:
${cita(p.cambio)}

Make the change in the existing code, keep everything else working, run "npm run build" and fix every error until it builds cleanly. For context, the original description of the game was:
${cita(p.descripcion)}`;
  }
  return `Create a complete, playable 2D web game from this description, written in Spanish by the person:
${cita(p.descripcion)}

Follow your full workflow: classify the game type, scaffold the template, write the GDD, generate the assets, implement every feature, then build and test until there are no errors.`;
}

// ── Avance del agente (salida --output-format stream-json) ────────────────────────────────────────

export type EventoAgente =
  | { tipo: "herramienta"; nombre: string; entrada: Record<string, unknown> }
  | { tipo: "fallo-herramienta"; texto: string }
  | { tipo: "clase"; clase: string }
  | { tipo: "texto"; texto: string }
  | { tipo: "fin"; ok: boolean; texto: string; turnos: number | null };

const objeto = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});

/** Lee una línea de la salida stream-json de OpenGame. Lo que no se entiende se ignora (null). */
export function leerEventos(linea: string): EventoAgente[] {
  let j: Record<string, unknown>;
  try {
    j = objeto(JSON.parse(linea));
  } catch {
    return [];
  }
  if (j.type === "result") {
    const ok = j.is_error !== true && (j.subtype === undefined || j.subtype === "success");
    const texto = typeof j.result === "string" ? j.result : typeof j.error === "string" ? j.error : String(objeto(j.error).message ?? "");
    return [{ tipo: "fin", ok, texto, turnos: typeof j.num_turns === "number" ? j.num_turns : null }];
  }
  const contenido = objeto(j.message).content;
  if (!Array.isArray(contenido)) return [];
  const eventos: EventoAgente[] = [];
  for (const b of contenido.map(objeto)) {
    if (j.type === "assistant" && b.type === "tool_use" && typeof b.name === "string") eventos.push({ tipo: "herramienta", nombre: b.name, entrada: objeto(b.input) });
    else if (j.type === "assistant" && b.type === "text" && typeof b.text === "string" && b.text.trim()) eventos.push({ tipo: "texto", texto: b.text.trim() });
    else if (j.type === "user" && b.type === "tool_result") {
      const c = typeof b.content === "string" ? b.content : JSON.stringify(b.content ?? "");
      if (b.is_error === true) eventos.push({ tipo: "fallo-herramienta", texto: c.slice(0, 500) });
      else {
        const clase = tipoDeClasificacion(c);
        if (clase) eventos.push({ tipo: "clase", clase });
      }
    }
  }
  return eventos;
}

export interface Etapa {
  texto: string;
  /** 0 a 1 dentro de la parte del agente. */
  avance: number;
}

/**
 * La etapa en palabras simples para una herramienta del agente. `escritos` cuenta los archivos de código
 * escritos hasta ahora: el avance de «Escribiendo el juego» crece con ellos sin llegar a la prueba final.
 */
export function etapaDeHerramienta(nombre: string, entrada: Record<string, unknown>, escritos: number): Etapa | null {
  const comando = typeof entrada.command === "string" ? entrada.command : "";
  switch (nombre) {
    case "classify_game_type":
      return { texto: "Eligiendo qué tipo de juego es", avance: 0.05 };
    case "generate_gdd":
      return { texto: "Escribiendo el diseño del juego (niveles, reglas, controles)", avance: 0.12 };
    case "generate_game_assets":
      return { texto: "Dibujando los personajes, fondos y objetos", avance: 0.25 };
    case "generate_tilemap":
      return { texto: "Armando los escenarios", avance: 0.35 };
    case "write_file":
    case "edit":
      return { texto: "Escribiendo el juego", avance: Math.min(0.8, 0.4 + escritos * 0.015) };
    case "run_shell_command":
      if (/^\s*(cp|mkdir)\b/.test(comando)) return { texto: "Preparando la base del juego", avance: 0.08 };
      if (/npm (run )?test/.test(comando)) return { texto: "Probando que el juego funcione", avance: 0.88 };
      if (/npm run build|tsc/.test(comando)) return { texto: "Revisando que el juego no tenga errores", avance: 0.85 };
      return null;
    default:
      return null;
  }
}

/** El tipo de juego que eligió OpenGame, del texto de su clasificación («Archetype: platformer»). */
export function tipoDeClasificacion(texto: string): string | null {
  return /Archetype:\s*\*{0,2}([a-z_]+)/i.exec(texto)?.[1] ?? /GAME TYPE CLASSIFIED:\s*\*{0,2}([a-z_]+)/i.exec(texto)?.[1] ?? null;
}

export const TIPOS_JUEGO: Record<string, string> = {
  platformer: "Plataformas (de lado, con saltos)",
  top_down: "Vista de arriba (moverse libre)",
  grid_logic: "Tablero o rompecabezas",
  tower_defense: "Defensa de torres",
  ui_heavy: "Cartas, preguntas o menús",
};

// ── Revisión en el navegador ─────────────────────────────────────────────────────────────────────

/** Errores de consola que no son del juego (extensiones, favicon, avisos de Chrome sin ventana). */
export function erroresDelJuego(errores: string[]): string[] {
  const ruido = /favicon\.ico|Failed to load resource: the server responded with a status of 404 \(Not Found\)$|GPU stall|WebGL.*(?:performance|fallback)|AudioContext was not allowed|autoplay/i;
  const vistos = new Set<string>();
  const out: string[] = [];
  for (const e of errores) {
    const t = e.trim().slice(0, 400);
    if (!t || ruido.test(t) || vistos.has(t)) continue;
    vistos.add(t);
    out.push(t);
  }
  return out.slice(0, 12);
}

/** ¿La captura es de un solo color? (pantalla negra o en blanco). `rgb` son los píxeles de una miniatura. */
export function pantallaVacia(rgb: Uint8Array): boolean {
  const n = rgb.length / 3;
  if (!n) return true;
  let suma = 0;
  let suma2 = 0;
  for (let i = 0; i < rgb.length; i += 3) {
    const l = 0.299 * rgb[i]! + 0.587 * rgb[i + 1]! + 0.114 * rgb[i + 2]!;
    suma += l;
    suma2 += l * l;
  }
  const media = suma / n;
  return suma2 / n - media * media < 12;
}

/** Problemas de la revisión dichos para el agente (en inglés, como el resto de lo que lee). */
export function problemasParaAgente(r: { construyo: boolean; errorConstruir?: string; errores: string[]; vacio: boolean; sinCanvas: boolean }): string[] {
  const p: string[] = [];
  if (!r.construyo) p.push(`"vite build" fails: ${(r.errorConstruir ?? "").slice(0, 1500)}`);
  for (const e of r.errores) p.push(`Browser console error: ${e}`);
  if (r.construyo && r.sinCanvas) p.push("The page loads but no game canvas appears (Phaser never started).");
  else if (r.construyo && r.vacio) p.push("After loading and pressing Enter/Space/clicking, the screen stays a single flat color: nothing is drawn.");
  return p;
}

/** La revisión en palabras para la persona. */
export function resumenRevision(r: { ok: boolean; errores: string[]; vacio: boolean } | null): string {
  if (!r) return "Aún no se revisó.";
  if (r.ok) return "Se abrió en el navegador sin errores.";
  if (r.vacio && !r.errores.length) return "Se abre, pero la pantalla queda vacía. Pide un cambio describiendo qué debería verse.";
  return `Se abre, pero con ${r.errores.length === 1 ? "un error" : `${r.errores.length} errores`}. Puedes jugarlo igual o pedir «Arréglalo».`;
}
