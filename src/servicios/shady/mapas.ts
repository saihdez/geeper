/**
 * ShadyAI → Mapas de código: lo común al servicio de Linux (scripts/shady/mapas.ts) y a la pantalla
 * (src/components/shady-mapas.tsx). El mapa lo hace Archify «Code Analysis» con `~/.local/bin/archify-mapa`;
 * aquí se resume su findings.json en lo que la persona necesita ver y se arma el pedido de un diagrama.
 */
import { z } from "zod";

export const NOMBRE_REPO = /^[A-Za-z0-9._-]{1,80}$/;
export const ID_DIAGRAMA = /^[a-z0-9]{8,20}$/;
export const MAX_PREGUNTA = 600;
/** Cuántos hallazgos se muestran por repo (los más importantes primero). */
export const MAX_HALLAZGOS = 15;
/** Preguntas de ejemplo para un diagrama (sus textos en mensajes/<idioma>/shady-mapas.json). */
export const IDEAS_DIAGRAMA = ["partes", "pedido", "base", "estados"] as const;

export const PedidoDiagrama = z.object({
  pregunta: z.string().trim().min(3).max(MAX_PREGUNTA),
  idioma: z.enum(["es", "en"]).default("es"),
});

export type TipoHallazgo = "ciclo-archivos" | "ciclo-modulos" | "funcion-compleja" | "archivo-grande" | "centro" | "interno-expuesto" | "otro";
export type Nivel = "error" | "warning" | "info";

export interface Hallazgo {
  id: string;
  tipo: TipoHallazgo;
  nivel: Nivel;
  archivo?: string;
  linea?: number;
  funcion?: string;
  modulo?: string;
  /** Un ciclo: los archivos o módulos en orden. */
  ruta?: string[];
  complejidad?: number;
  lineas?: number;
  dependientes?: number;
  dependencias?: number;
  /** El texto original de Archify (en inglés), por si la persona quiere el detalle. */
  texto: string;
}

export interface ResumenMapa {
  fecha: string;
  lenguaje?: string;
  conteos: { error: number; warning: number; info: number };
  porTipo: Partial<Record<TipoHallazgo, number>>;
  principales: Hallazgo[];
}

export interface DiagramaMapa {
  id: string;
  pregunta: string;
  estado: "trabajando" | "listo" | "error";
  creado: string;
  terminado?: string;
  resumen?: string;
  error?: string;
}

/** Lo que mide `nano-tokens` (ultimo.json): el código propio del repo, sin pruebas, en tokens. */
export const TamanoCodigo = z.object({
  fecha: z.string(),
  tokens: z.number().nonnegative(),
  pruebas: z.number().nonnegative(),
  mayores: z.array(z.tuple([z.string(), z.number()])),
  /** La medida de hace una semana (o la primera que haya); null el primer día. */
  antes: z.object({ fecha: z.string(), tokens: z.number().positive() }).nullable().catch(null),
});
export type TamanoCodigo = z.infer<typeof TamanoCodigo>;

const Lugar = z.object({ archivo: z.string(), desde: z.number(), hasta: z.number() });
/** Lo que mide `calidad-codigo` (ultimo.json): grupos de funciones casi iguales, primero el que más líneas repite. */
export const CodigoRepetido = z.object({
  fecha: z.string(),
  grupos: z.number().nonnegative(),
  lineas: z.number().nonnegative(),
  repetidos: z.array(z.object({ sobran: z.number(), lugares: z.array(Lugar).min(2) })),
});
export type CodigoRepetido = z.infer<typeof CodigoRepetido>;

export interface RepoMapa {
  repo: string;
  tamano?: TamanoCodigo;
  repetido?: CodigoRepetido;
  mapa: ResumenMapa | null;
  pagina: boolean;
  trabajando: boolean;
  error?: string;
  diagramas: DiagramaMapa[];
}

export interface EstadoMapas {
  instalado: boolean;
  repos: RepoMapa[];
}

interface Diagnostico {
  id?: string;
  code?: string;
  severity?: string;
  message?: string;
  subject?: { file?: string; line?: number; function?: string; module?: string; files?: string[]; modules?: string[] };
  evidence?: Record<string, unknown>;
}

const TIPOS: Record<string, TipoHallazgo> = {
  "coupling/import-cycle": "ciclo-archivos",
  "coupling/cycle": "ciclo-modulos",
  "complexity/function": "funcion-compleja",
  "coupling/concentration": "archivo-grande",
  "coupling/hub": "centro",
  "coupling/internal-leak": "interno-expuesto",
};
/** Entre hallazgos del mismo nivel, primero lo que más enreda el código. */
const PESO: Record<TipoHallazgo, number> = { "ciclo-archivos": 0, "ciclo-modulos": 1, centro: 2, "archivo-grande": 3, "interno-expuesto": 4, "funcion-compleja": 5, otro: 6 };
const NIVELES: Nivel[] = ["error", "warning", "info"];

const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
/** «src-app» (nombre de módulo de Archify) → «src/app», como lo ve la persona en el repo. */
const modulo = (m: string) => m.replace(/-/g, "/");

type Sujeto = NonNullable<Diagnostico["subject"]>;
type Evidencia = NonNullable<Diagnostico["evidence"]>;

/** «concentration» es un archivo largo (trae `file`) o una carpeta de la que depende mucho (trae `module`). */
function tipoDe(d: Diagnostico, s: Sujeto): TipoHallazgo {
  const base = TIPOS[d.code ?? ""] ?? "otro";
  return base === "archivo-grande" && !s.file ? "centro" : base;
}

function nivelDe(d: Diagnostico): Nivel {
  return (NIVELES as string[]).includes(d.severity ?? "") ? (d.severity as Nivel) : "info";
}

/** El camino del ciclo: archivos o módulos, según el tipo. */
function rutaDe(tipo: TipoHallazgo, s: Sujeto, e: Evidencia): string[] | undefined {
  if (tipo === "ciclo-archivos") return Array.isArray(e.path) ? (e.path as string[]) : s.files;
  if (tipo === "ciclo-modulos") return (Array.isArray(s.modules) ? s.modules : []).map(modulo);
  return undefined;
}

function medidasDe(e: Evidencia): Pick<Hallazgo, "complejidad" | "lineas" | "dependientes" | "dependencias"> {
  const alcance = (e.reach ?? {}) as { dependents?: unknown; dependencies?: unknown };
  return {
    complejidad: numero(e.complexity),
    lineas: numero(e.length) ?? numero(e.loc),
    dependientes: numero(e.fanIn) ?? numero(alcance.dependents),
    dependencias: numero(e.fanOut) ?? numero(alcance.dependencies),
  };
}

export function aHallazgo(d: Diagnostico): Hallazgo {
  const s = d.subject ?? {};
  const e = d.evidence ?? {};
  const tipo = tipoDe(d, s);
  const h: Hallazgo = {
    id: d.id ?? `${d.code}:${s.file ?? s.module ?? ""}:${s.line ?? ""}`,
    tipo,
    nivel: nivelDe(d),
    texto: d.message ?? "",
    archivo: s.file || undefined,
    linea: numero(s.line) ? s.line : undefined,
    funcion: s.function || undefined,
    modulo: s.module ? modulo(s.module) : undefined,
    ruta: rutaDe(tipo, s, e),
    ...medidasDe(e),
  };
  for (const k of Object.keys(h) as (keyof Hallazgo)[]) if (h[k] === undefined) delete h[k];
  return h;
}

/** El findings.json de Archify → conteos y los hallazgos más importantes, en orden. */
export function resumirHallazgos(findings: unknown, fecha: string, max = MAX_HALLAZGOS): ResumenMapa {
  const f = (findings ?? {}) as { diagnostics?: Diagnostico[]; repository?: { language?: string } };
  const todos = (f.diagnostics ?? []).map(aHallazgo);
  const conteos = { error: 0, warning: 0, info: 0 };
  const porTipo: Partial<Record<TipoHallazgo, number>> = {};
  for (const h of todos) {
    conteos[h.nivel]++;
    porTipo[h.tipo] = (porTipo[h.tipo] ?? 0) + 1;
  }
  const principales = todos
    .filter((h) => h.nivel !== "info")
    .sort((a, b) => NIVELES.indexOf(a.nivel) - NIVELES.indexOf(b.nivel) || PESO[a.tipo] - PESO[b.tipo]
      || (b.complejidad ?? b.lineas ?? b.dependientes ?? 0) - (a.complejidad ?? a.lineas ?? a.dependientes ?? 0))
    .slice(0, max);
  return { fecha, ...(f.repository?.language ? { lenguaje: f.repository.language } : {}), conteos, porTipo, principales };
}

/**
 * Lo que se le pide a Claude Code para explicar algo del repo con un diagrama de Archify. Sólo lee el repo:
 * escribe únicamente en `carpeta` (fuera del repo) y deja la página en `carpeta/diagrama.html`.
 */
export function pedidoDiagrama(o: { pregunta: string; idioma: "es" | "en"; repo: string; raiz: string; carpeta: string; cli: string }): string {
  const lengua = o.idioma === "en" ? "English" : "español (tuteo)";
  return [
    `Usa la skill archify para responder con un diagrama esta pregunta sobre el repo «${o.repo}» (${o.raiz}):`,
    "",
    o.pregunta,
    "",
    "Reglas:",
    "- Sólo lee el repo: no cambies, crees ni borres nada dentro de él, y no corras git ni instalaciones.",
    `- Trabaja únicamente en ${o.carpeta}: ahí van el candidato y la página final, que se llama exactamente ${o.carpeta}/diagrama.html.`,
    `- El CLI de Archify es: node ${o.cli}. Usa finalize con --repo-root ${o.raiz} para que el diagrama cite el código.`,
    "- Elige el tipo de diagrama que mejor responda; si hace falta más de un diagrama o una explicación con pasos, haz una página explicativa (explainer).",
    `- Los textos del diagrama van en ${lengua}, en palabras simples, para alguien que no programa.`,
    "- No ofrezcas actualizar Archify ni otras páginas.",
    `- Al terminar, responde sólo con dos o tres frases en ${lengua} que resuman la respuesta, sin rutas, enlaces ni nombres de archivos.`,
  ].join("\n");
}

/** El resumen que devolvió Claude Code, sin enlaces de Markdown ni el «Listo: <archivo>» del principio. */
export function limpiarResumen(texto: string): string {
  return texto
    .replace(/^\s*(listo|ready|done)\s*:\s*\[[^\]]*\]\([^)]*\)\.?\s*/i, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .trim()
    .slice(0, 1200);
}

/** Lo más largo que acepta un pedido de cambio de ShadyAI (PedidoCambio en texto.ts). */
export const MAX_PEDIDO = 8000;

/**
 * El pedido de «Arreglar todo»: la cabecera y tantas líneas de la lista como quepan en `max`; si no entran
 * todas, `resto(n)` dice cuántas faltan (el agente las ve con archify-mapa). `ausentes`: los que ni siquiera
 * llegaron en `lineas` (sólo se tenía lo más importante); se suman a ese aviso.
 */
export function armarPedidoArreglo(cabecera: string, lineas: string[], resto: (n: number) => string, max = MAX_PEDIDO, ausentes = 0): string {
  let texto = cabecera;
  for (let i = 0; i < lineas.length; i++) {
    const quedan = lineas.length - i - 1 + ausentes;
    // Si después de esta línea faltan otras, tiene que quedar lugar para decir cuántas.
    const aviso = quedan ? resto(quedan).length + 1 : 0;
    if (texto.length + 1 + lineas[i]!.length + aviso > max) return `${texto}\n${resto(lineas.length - i + ausentes)}`.slice(0, max);
    texto += `\n${lineas[i]}`;
  }
  return (ausentes ? `${texto}\n${resto(ausentes)}` : texto).slice(0, max);
}
