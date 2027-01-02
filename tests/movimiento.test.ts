/** Reglas de movimiento de las skills de Emil Kowalski que se comprueban sin IA (docs/DECISIONES.md §94). */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const MEDIDAS = String.raw`(?<![\w-])(?:width|height|top|left|right|bottom|margin|padding)\b`;
const REGLAS: [string, RegExp][] = [
  ["transition: all", /(?<![\w-])transition-all(?![\w-])|transition(?:-property)?:\s*all\b/],
  ["ease-in", /(?<![\w-])ease-in(?![\w-])/],
  ["scale(0)", /(?<![\w.-])scale\(0\)|(?<![\w-])scale-0(?![\w.-])/],
  ["100vh sin dvh ni svh", /(?<![\w-])h-screen(?![\w-])|(?<![\w-])height:\s*100vh(?![^}]{0,40}100[ds]vh)/],
  ["animar medidas o posición", new RegExp(String.raw`transition-\[[^\]]*${MEDIDAS}|transition(?:-property)?:[^;}"']*${MEDIDAS}`)],
];
/** Excepciones, por el fragmento exacto: el resto del archivo se sigue revisando. */
const PERMITIDO = [
  // El recuadro lleva una sombra que tapa el resto: escalarlo deformaría el borde. Es chico y se mueve sólo al elegir.
  "transition-[left,top,width,height]",
  // El panel lateral empuja el contenido al plegarse.
  "transition: padding-left .18s var(--ease-out), padding-right .18s var(--ease-out), width .18s var(--ease-out)",
  // La pastilla del control segmentado: es chica, está fuera del flujo y sólo se mueve al elegir. Escalarla deformaría sus esquinas.
  "transition: left .22s var(--ease-out), top .22s var(--ease-out), width .22s var(--ease-out), height .22s var(--ease-out)",
  // El sobre de una invitación se abre una sola vez y hace lugar a la carta.
  "transition:margin-top .6s ease .3s",
];

function hallazgos(texto: string) {
  const limpio = PERMITIDO.reduce((t, p) => t.replaceAll(p, ""), texto.replace(/\/\*[\s\S]*?\*\//g, ""));
  return REGLAS.filter(([, regla]) => regla.test(limpio)).map(([nombre]) => nombre);
}

it("la interfaz y lo que Geeper crea respetan las reglas de movimiento", () => {
  const src = path.join(import.meta.dirname, "../src");
  // `servicios` y `generated` no tienen interfaz: sus textos nombran las reglas.
  const archivos = ["app", "components", "lib/webs", "lib/invitaciones"].flatMap((carpeta) =>
    readdirSync(path.join(src, carpeta), { recursive: true, encoding: "utf8" })
      .filter((f) => /\.(css|tsx?)$/.test(f)).map((f) => path.posix.join(carpeta, f.replaceAll("\\", "/"))));
  expect(archivos.length).toBeGreaterThan(100);
  const malos = archivos.flatMap((f) => hallazgos(readFileSync(path.join(src, f), "utf8")).map((h) => `${f}: ${h}`));
  expect(malos).toEqual([]);
});

it.each([
  ["transition-all duration-150", "transition: all"],
  ["a{transition:all .2s}", "transition: all"],
  ["duration-150 ease-in", "ease-in"],
  ["a{transform:scale(0)}", "scale(0)"],
  ["a{height:100vh}", "100vh sin dvh ni svh"],
  ["a{transition:opacity .2s,width .2s}", "animar medidas o posición"],
])("reconoce «%s»", (texto, regla) => expect(hallazgos(texto)).toEqual([regla]));

it("deja pasar lo correcto", () => {
  expect(hallazgos("ease-in-out min-h-screen scale(0.95) a{height:100vh;height:100svh;transition:transform .2s,stroke-width .2s}")).toEqual([]);
});
