import { globSync } from "node:fs";
import { expect, it } from "vitest";
import { ACCESOS_DIRECTOS, DESTINOS, destinoActual } from "@/lib/destinos";
import { OBJETIVOS } from "@/lib/workflows-objetivos";
import es from "../mensajes/es.json";
import en from "../mensajes/en.json";

it("cada página tiene sección y cada acción compartida tiene destino único", () => {
  const paginas = globSync("src/app/**/page.tsx").map(p => p.replaceAll("\\", "/").slice(7, -9) || "/");
  for (const p of paginas) expect(destinoActual(p), p).toBeTruthy();
  const rutas = [...DESTINOS.map(d => d.ruta), ...Object.values(ACCESOS_DIRECTOS)];
  expect(new Set(rutas).size).toBe(rutas.length);
  for (const r of [...rutas, ...OBJETIVOS.flatMap(o => o.enlace ? [o.enlace] : [])]) {
    expect(paginas).toContain(r.split("?")[0]);
  }
});

it("los accesos tienen título y palabras de búsqueda en ambos idiomas", () => {
  for (const { paleta } of [es, en]) for (const id of Object.keys(ACCESOS_DIRECTOS)) {
    expect(paleta).toHaveProperty(id, expect.stringMatching(/\S/));
    expect(paleta).toHaveProperty(id + "Palabras", expect.stringMatching(/\S/));
  }
});
