/**
 * Atajos para «aprobar» sin arreglar: pruebas saltadas o borradas, errores callados y reglas apagadas (idea de
 * constraint-driven-development, de Agent Skills de Addy Osmani, MIT). Se leen del diff de la tarea, sin IA.
 * Son señales: a veces hay un buen motivo, y lo decide la persona.
 */
export const CLASES_ATAJO = ["prueba-saltada", "prueba-borrada", "error-callado", "regla-apagada"] as const;
export type ClaseAtajo = (typeof CLASES_ATAJO)[number];
export interface Atajo { clase: ClaseAtajo; archivo: string; linea?: number; texto: string }

const PRUEBA = /(^|\/)(tests?|__tests__|e2e|spec)\/|\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)test_[^/]+\.py$|_test\.(go|py)$/;
const CODIGO = /\.([cm]?[jt]sx?|py|go|rs|vue|svelte)$/;
/** Código copiado de otros o comprimido en una línea: no lo escribió la tarea. */
const AJENO = /(^|\/)(node_modules|vendor|public|\.claude)\//;
const LARGA = 400;
const REGLAS = /(^|\/)(eslint\.config\.\w+|\.eslintrc[\w.]*|tsconfig[\w.]*\.json|biome\.jsonc?)$/;
const CASO = /^\s*(it|test)(\.\w+(\([^)]*\))?)?\s*\(|^\s*(async )?def test_\w+/;
const SALTADA = /\b(it|test|describe)\.(skip|todo|only|fixme)\b|\b(xit|xdescribe|xtest)\s*\(|@pytest\.mark\.(skip|xfail)\b/;
const CALLADO = /@ts-(ignore|nocheck|expect-error)\b|\beslint-disable|\bbiome-ignore\b|#\s*(noqa(?!:\s*E402)|type:\s*ignore)\b|\bnosemgrep\b|\bcatch\s*(\([^)]*\))?\s*\{\s*\}/;
const APAGADA = /["']off["']|"(strict\w*|no[A-Z]\w+)"\s*:\s*false/;

const claseDe = (archivo: string, texto: string): ClaseAtajo | null => {
  if (AJENO.test(archivo) || texto.length > LARGA) return null;
  if (REGLAS.test(archivo) && APAGADA.test(texto)) return "regla-apagada";
  if (PRUEBA.test(archivo) && SALTADA.test(texto)) return "prueba-saltada";
  return CODIGO.test(archivo) && CALLADO.test(texto) ? "error-callado" : null;
};

/** Los atajos que suma un `git diff`. Lo que sólo se movió de lugar no cuenta. */
export function atajosDe(diff: string): Atajo[] {
  const nuevos: Atajo[] = [];
  const quitadas = new Map<string, number>();
  const casos = new Map<string, number>();
  let antes = "", archivo = "", linea = 0, enTrozo = false;
  for (const l of diff.split("\n")) {
    if (l.startsWith("diff --git ")) { enTrozo = false; continue; }
    const trozo = /^@@ -\S+ \+(\d+)/.exec(l);
    if (trozo) { linea = Number(trozo[1]); enTrozo = true; continue; }
    if (!enTrozo) {
      const nombre = /^(---|\+\+\+) "?(?:[ab]\/)?(.+?)"?\t?$/.exec(l);
      if (nombre?.[1] === "---") antes = nombre[2]!;
      else if (nombre) archivo = nombre[2] === "/dev/null" ? antes : nombre[2]!;
      continue;
    }
    const texto = l.slice(1);
    const signo = l[0] === "+" ? 1 : l[0] === "-" ? -1 : 0;
    if (signo && PRUEBA.test(archivo) && CASO.test(texto)) casos.set(archivo, (casos.get(archivo) ?? 0) + signo);
    const corto = texto.trim().slice(0, 200);
    if (signo < 0) quitadas.set(corto, (quitadas.get(corto) ?? 0) + 1);
    const clase = signo > 0 ? claseDe(archivo, texto) : null;
    if (clase) nuevos.push({ clase, archivo, linea, texto: corto });
    if (signo >= 0) linea++;
  }
  const sumados = nuevos.filter((a) => {
    const n = quitadas.get(a.texto) ?? 0;
    if (n) quitadas.set(a.texto, n - 1);
    return !n;
  });
  // Con el diff recortado (copia.ts) no se sabe si las pruebas se fueron o se mudaron a lo que falta.
  const recortado = diff.endsWith("[…recortado]");
  const total = [...casos.values()].reduce((a, n) => a + n, 0);
  if (recortado || total >= 0) return sumados;
  return [...sumados, ...[...casos].filter(([, n]) => n < 0).map(([a, n]): Atajo => ({ clase: "prueba-borrada", archivo: a, texto: String(-n) }))];
}

/** El pedido para que la IA lo arregle de verdad, sin perder el motivo si lo había. */
export function pedidoSinAtajos(atajos: Atajo[]): string {
  const lista = atajos.slice(0, 30).map((a) => `- ${a.clase}: ${a.archivo}${a.linea ? `:${a.linea}` : ""}${a.clase === "prueba-borrada" ? ` (${a.texto} menos)` : ` · ${a.texto}`}`);
  return [
    "Revisa estos atajos que dejaste en los cambios. Quita cada uno y arregla la causa: que las pruebas y las comprobaciones pasen sin saltarse, borrar ni callar nada.",
    "Si alguno es correcto (por ejemplo, la función que probaba ya no existe), déjalo y explica el motivo en una frase simple.", ...lista,
  ].join("\n");
}
