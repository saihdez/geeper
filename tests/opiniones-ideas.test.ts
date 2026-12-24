import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ideaDe, leerIdeas, repoIdeas } from "../src/lib/opiniones-ideas";

let dir: string;
const anterior = process.env.GEEPER_DATA;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-ideas-"));
  process.env.GEEPER_DATA = dir;
});
afterEach(() => {
  process.env.GEEPER_DATA = anterior;
  fs.rmSync(dir, { recursive: true, force: true });
});

const issues = [
  { number: 40, title: "Subtítulos de colores", body: "Poder elegir el **color**.\n\nMás detalles." },
  { number: 41, title: "Voces más alegres", body: "Voces nuevas, ver [esto](https://x.y/z).\n\n**Lo pidieron 4 personas** desde Geeper.\n<!-- geeper:personas=4 -->" },
  { number: 42, title: "Un PR", body: "", pull_request: {} },
  { number: "raro" },
];

describe("lo que otros pidieron", () => {
  it("muestra título y primer párrafo sin marcas, ordenado por personas", async () => {
    let pedidos = 0;
    const hacerFetch = (async (url: string, init?: RequestInit) => {
      pedidos++;
      expect(url).toBe("https://api.github.com/repos/saihdez/geeper/issues?state=open&labels=idea&per_page=100");
      expect(JSON.stringify(init?.headers)).not.toMatch(/authorization/i);
      return new Response(JSON.stringify(issues));
    }) as typeof fetch;
    const ideas = await leerIdeas({ hacerFetch, env: {} });
    expect(ideas).toEqual([
      { numero: 41, titulo: "Voces más alegres", resumen: "Voces nuevas, ver esto.", personas: 4 },
      { numero: 40, titulo: "Subtítulos de colores", resumen: "Poder elegir el color.", personas: 0 },
    ]);
    // Una vez al día: la segunda vez sale de la copia.
    await leerIdeas({ hacerFetch, env: {} });
    expect(pedidos).toBe(1);
  });

  it("sin red devuelve la última copia y no falla", async () => {
    await leerIdeas({ hacerFetch: (async () => new Response(JSON.stringify(issues))) as typeof fetch, env: {} });
    const ideas = await leerIdeas({ forzar: true, hacerFetch: (async () => { throw new TypeError("sin red"); }) as typeof fetch, env: {} });
    expect(ideas.map((i) => i.numero)).toEqual([41, 40]);
    expect(await leerIdeas({ forzar: true, hacerFetch: (async () => new Response("no", { status: 500 })) as typeof fetch, env: {} })).toHaveLength(2);
  });

  it("GEEPER_BUZON=0 no pide nada y el repo se valida", async () => {
    expect(await leerIdeas({ hacerFetch: (() => { throw new Error("no debía pedir"); }) as typeof fetch, env: { GEEPER_BUZON: "0" } })).toEqual([]);
    expect(repoIdeas({ GEEPER_REPO_PUBLICO: "../../evil" })).toBe("saihdez/geeper");
    expect(repoIdeas({ GEEPER_REPO_PUBLICO: "otro/repo" })).toBe("otro/repo");
    expect(ideaDe({ number: 1, title: "x", body: "<!-- geeper:motivo=a -->\n\n![img](http://a)\n\nTexto" }).resumen).toBe("Texto");
  });
});
