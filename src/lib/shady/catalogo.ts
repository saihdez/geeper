/**
 * Cómo se ordenan las skills en «Plugins» de ShadyAI: su categoría, una frase corta en español y los
 * grupos de skills que hacen casi lo mismo, con cuál conviene dejar. Todo puro: no lee el disco.
 */
import resumenes from "./skills-es.json";

import { type Categoria } from "./categorias";

export { CATEGORIAS, type Categoria } from "./categorias";

/** Por prefijo del nombre: familias enteras. */
const PREFIJOS: [string, Categoria][] = [
  ["blender-", "tresd"], ["console-", "consola"], ["trader-", "bolsa"], ["founder-", "negocio"],
  ["hyperframes", "video"], ["writing-", "escribir"], ["react-", "codigo"], ["motion-", "interfaz"],
  ["animation-", "interfaz"], ["grill", "planear"], ["setup-", "planear"],
];

const NOMBRES: Record<string, Categoria> = {};
const poner = (c: Categoria, ...n: string[]) => { for (const x of n) NOMBRES[x] = c; };
poner("video", "geeper", "media-use", "reverse-any-video", "style-sampling", "brag", "brag-slim", "video-editing",
  "fal-ai-media", "record-browser-gif", "novedades", "opiniones", "dataviz");
poner("tresd", "geeper-blender", "sculta");
poner("interfaz", "animate", "choreograph", "improve-animations", "review-animations", "find-animation-opportunities",
  "remove-animations", "interrupt-ui", "gestures", "apple-design", "emil-design-eng", "make-interfaces-feel-better",
  "frontend-design-direction", "frontend-a11y", "responsive-ui", "mobile-native", "fix-layout-shift", "break-ui",
  "design-system", "learn-taste", "pick-ui-library", "ask-sonner", "ask-emil", "prototype", "unslop");
poner("codigo", "typescript-patterns", "nextjs-turbopack", "frontend-patterns", "backend-patterns", "api-design",
  "coding-standards", "error-handling", "defensive-patterns", "codebase-design", "codebase-onboarding",
  "domain-modeling", "improve-codebase-architecture", "migrate-to-shoehorn", "documentation-lookup", "search-first",
  "perf-evidence", "architecture-decision-records", "change-impact", "trim-cot-leakage", "perfect-docs",
  "scaffold-exercises", "reverse-engineer-anything", "cli-hub-meta-skill", "find-skills", "ask-matt");
poner("pruebas", "tdd", "tdd-workflow", "e2e-testing", "playwright-cli", "ci-test-reliability", "ai-regression-testing",
  "browser-qa", "canary-watch", "verification-loop", "production-audit", "code-review", "diagnosing-bugs", "retro");
poner("seguridad", "web-security-review", "agent-security-hardening", "claude-security", "threat-model",
  "attack-surface-analysis", "hosted", "install-cli", "ci-review", "git-guardrails-claude-code");
poner("datos", "postgres-patterns", "prisma-patterns", "database-migrations", "redis-patterns", "docker-patterns",
  "deployment-patterns", "dashboard-builder");
poner("git", "git-workflow", "github-ops", "pr", "triage");
poner("planear", "to-spec", "to-tickets", "to-questionnaire", "wayfinder", "implement", "implement-spec", "handoff",
  "claude-handoff", "loop-me", "software-factory", "ea", "chief-of-staff", "wait-what", "teach", "wizard", "research",
  "velocidad-cierre", "product-lens");
poner("ia", "cost-aware-llm-pipeline", "prompt-caching-strategy", "prompt-optimizer", "agent-tool-design",
  "mcp-server-patterns", "writing-for-agents");
poner("escribir", "article-writing", "brand-voice", "humanizer");
poner("redes", "content-engine", "crosspost", "social-publisher", "x-api", "seo");

export function categoriaDe(nombre: string): Categoria {
  const n = nombre.replace(/^[\w-]+:/, "");
  return NOMBRES[n] ?? PREFIJOS.find(([p]) => n.startsWith(p))?.[1] ?? "otras";
}

export function resumenDe(nombre: string): string | null {
  return (resumenes as Record<string, string>)[nombre.replace(/^[\w-]+:/, "")] ?? null;
}

/**
 * Skills que hacen casi lo mismo. `sobran` son las que conviene quitar (vacío = son distintas, quedan
 * todas). El motivo va en los mensajes (`shady.plugins.parecidas.<id>`).
 */
export interface GrupoParecidas { id: string; skills: string[]; sobran: string[] }
export const PARECIDAS: GrupoParecidas[] = [
  { id: "video", skills: ["geeper", "hyperframes", "video-editing", "fal-ai-media"], sobran: ["video-editing", "fal-ai-media"] },
  { id: "tdd", skills: ["tdd", "tdd-workflow"], sobran: ["tdd-workflow"] },
  { id: "animar", skills: ["animate", "choreograph", "motion-foundations", "motion-patterns"], sobran: ["motion-foundations", "motion-patterns"] },
  { id: "pulir", skills: ["emil-design-eng", "unslop", "make-interfaces-feel-better", "frontend-design-direction"], sobran: ["make-interfaces-feel-better", "frontend-design-direction"] },
  { id: "react", skills: ["react-patterns", "frontend-patterns"], sobran: ["frontend-patterns"] },
  { id: "codigo", skills: ["typescript-patterns", "coding-standards"], sobran: ["coding-standards"] },
  { id: "navegador", skills: ["playwright-cli", "browser-qa", "e2e-testing", "canary-watch"], sobran: ["e2e-testing", "canary-watch"] },
  { id: "decisiones", skills: ["domain-modeling", "architecture-decision-records"], sobran: ["architecture-decision-records"] },
  { id: "costos", skills: ["cost-aware-llm-pipeline", "prompt-caching-strategy"], sobran: ["prompt-caching-strategy"] },
  { id: "redes", skills: ["content-engine", "crosspost", "social-publisher"], sobran: ["crosspost", "social-publisher"] },
  { id: "pasar", skills: ["handoff", "claude-handoff"], sobran: ["claude-handoff"] },
  { id: "preguntas", skills: ["grilling", "grill-me", "grill-with-docs"], sobran: [] },
  { id: "telefono", skills: ["responsive-ui", "mobile-native"], sobran: [] },
  { id: "seguridad", skills: ["claude-security", "web-security-review", "agent-security-hardening"], sobran: [] },
  { id: "idea", skills: ["product-lens", "founder-board"], sobran: [] },
];

/** Los grupos con al menos dos de sus skills instaladas, sólo con las que están. */
export function parecidasPresentes(instaladas: Iterable<string>): GrupoParecidas[] {
  const hay = new Set([...instaladas].map((n) => n.replace(/^[\w-]+:/, "")));
  return PARECIDAS.flatMap((g) => {
    const skills = g.skills.filter((s) => hay.has(s));
    if (skills.length < 2) return [];
    return [{ id: g.id, skills, sobran: g.sobran.filter((s) => hay.has(s)) }];
  });
}
