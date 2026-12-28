import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { armarPedidoArreglo, limpiarResumen, MAX_HALLAZGOS, PedidoDiagrama, pedidoDiagrama, resumirHallazgos, TamanoCodigo } from "@/servicios/shady/mapas";
import es from "../mensajes/es/shady-mapas.json";
import en from "../mensajes/en/shady-mapas.json";

const FINDINGS = {
  repository: { language: "ts" },
  diagnostics: [
    { id: "C1", code: "complexity/function", severity: "info", message: "small", subject: { file: "a.ts", function: "f", line: 3 }, evidence: { complexity: 16, length: 20 } },
    { id: "C2", code: "complexity/function", severity: "warning", message: "big", subject: { file: "b.ts", function: "g", line: 10 }, evidence: { complexity: 40, length: 120 } },
    { id: "C3", code: "complexity/function", severity: "warning", message: "bigger", subject: { file: "c.ts", function: "h", line: 1 }, evidence: { complexity: 70, length: 200 } },
    { id: "K1", code: "coupling/import-cycle", severity: "warning", message: "cycle", subject: { files: ["x.ts", "y.ts"] }, evidence: { path: ["x.ts", "y.ts"] } },
    { id: "M1", code: "coupling/cycle", severity: "error", message: "modules", subject: { modules: ["src-app", "src-lib"] }, evidence: {} },
    { id: "H1", code: "coupling/hub", severity: "warning", message: "hub", subject: { module: "src-components" }, evidence: { fanIn: 8, fanOut: 12 } },
    { id: "L1", code: "coupling/concentration", severity: "warning", message: "long", subject: { file: "z.ts" }, evidence: { reasons: ["file"], loc: 3000 } },
    { id: "R1", code: "coupling/concentration", severity: "warning", message: "reach", subject: { module: "src-lib" }, evidence: { reasons: ["reach"], reach: { dependents: 12, dependencies: 3 } } },
  ],
};

describe("resumirHallazgos", () => {
  const r = resumirHallazgos(FINDINGS, "2026-12-16T00:00:00.000Z");

  it("cuenta por nivel y por tipo", () => {
    expect(r.conteos).toEqual({ error: 1, warning: 6, info: 1 });
    expect(r.porTipo).toMatchObject({ "funcion-compleja": 3, "ciclo-archivos": 1, "ciclo-modulos": 1, centro: 2, "archivo-grande": 1 });
    expect(r.lenguaje).toBe("ts");
  });

  it("ordena: errores, luego ciclos y centros, y las funciones más complejas primero; sin los informativos", () => {
    expect(r.principales.map((h) => h.id)).toEqual(["M1", "K1", "R1", "H1", "L1", "C3", "C2"]);
  });

  it("traduce los campos de Archify a los de la pantalla", () => {
    const [m, k] = r.principales;
    const h = r.principales.find((x) => x.id === "H1");
    expect(m!.ruta).toEqual(["src/app", "src/lib"]);
    expect(k!.ruta).toEqual(["x.ts", "y.ts"]);
    expect(h).toMatchObject({ modulo: "src/components", dependientes: 8, dependencias: 12 });
    expect(r.principales.find((x) => x.id === "C3")).toMatchObject({ archivo: "c.ts", linea: 1, funcion: "h", complejidad: 70, lineas: 200 });
    expect(r.principales.find((x) => x.id === "L1")).toMatchObject({ tipo: "archivo-grande", archivo: "z.ts", lineas: 3000 });
    expect(r.principales.find((x) => x.id === "R1")).toMatchObject({ tipo: "centro", modulo: "src/lib", dependientes: 12, dependencias: 3 });
  });

  it("no pasa del máximo y aguanta un archivo vacío o raro", () => {
    const muchos = { diagnostics: Array.from({ length: 40 }, (_, i) => ({ id: `x${i}`, code: "complexity/function", severity: "warning", evidence: { complexity: i } })) };
    expect(resumirHallazgos(muchos, "f").principales).toHaveLength(MAX_HALLAZGOS);
    expect(resumirHallazgos(null, "f")).toMatchObject({ conteos: { error: 0, warning: 0, info: 0 }, principales: [] });
    expect(resumirHallazgos({ diagnostics: [{ code: "nueva/regla", severity: "rara" }] }, "f").porTipo).toEqual({ otro: 1 });
  });
});

describe("pedido de un diagrama", () => {
  it("valida la pregunta", () => {
    expect(PedidoDiagrama.parse({ pregunta: "  ¿cómo va la cola?  " })).toEqual({ pregunta: "¿cómo va la cola?", idioma: "es" });
    expect(() => PedidoDiagrama.parse({ pregunta: "a" })).toThrow();
    expect(() => PedidoDiagrama.parse({ pregunta: "x".repeat(601) })).toThrow();
  });

  it("deja claro que sólo lee el repo y dónde va la página", () => {
    const p = pedidoDiagrama({ pregunta: "¿Cómo va la cola?", idioma: "es", repo: "geeper", raiz: "/r/geeper", carpeta: "/c/d1", cli: "/s/archify.mjs" });
    expect(p).toContain("¿Cómo va la cola?");
    expect(p).toContain("/c/d1/diagrama.html");
    expect(p).toContain("--repo-root /r/geeper");
    expect(p).toMatch(/Sólo lee el repo/);
  });
});

describe("armarPedidoArreglo", () => {
  const resto = (n: number) => `…y ${n} más`;
  it("pone todo si cabe", () => {
    expect(armarPedidoArreglo("Arregla:", ["- a", "- b"], resto)).toBe("Arregla:\n- a\n- b");
  });
  it("si no cabe, corta en una línea entera y dice cuántas faltan, sin pasarse del máximo", () => {
    const lineas = Array.from({ length: 50 }, (_, i) => `- hallazgo número ${i} con algo de texto`);
    const p = armarPedidoArreglo("Arregla:", lineas, resto, 300);
    expect(p.length).toBeLessThanOrEqual(300);
    const puestas = p.split("\n").filter((l) => l.startsWith("- ")).length;
    expect(p.endsWith(`…y ${50 - puestas} más`)).toBe(true);
    expect(p).not.toMatch(/- hallazgo número \d+ con algo de$/m);
  });
  it("aguanta una lista vacía", () => {
    expect(armarPedidoArreglo("Arregla:", [], resto)).toBe("Arregla:");
  });
  it("cuenta en el aviso los que no llegaron en la lista", () => {
    expect(armarPedidoArreglo("Arregla:", ["- a"], resto, undefined, 10)).toBe("Arregla:\n- a\n…y 10 más");
    const lineas = Array.from({ length: 50 }, (_, i) => `- hallazgo número ${i} con algo de texto`);
    const p = armarPedidoArreglo("Arregla:", lineas, resto, 300, 100);
    expect(p.length).toBeLessThanOrEqual(300);
    const puestas = p.split("\n").filter((l) => l.startsWith("- ")).length;
    expect(p.endsWith(`…y ${150 - puestas} más`)).toBe(true);
  });
});

describe("limpiarResumen", () => {
  it("quita el enlace al archivo y deja el resumen", () => {
    expect(limpiarResumen("Listo: [diagrama.html](/home/x/diagrama.html). Tres personas usan Rumbo.\n\nTodo va a una base.")).toBe("Tres personas usan Rumbo.\n\nTodo va a una base.");
    expect(limpiarResumen("Mira [la API](http://x) primero.")).toBe("Mira la API primero.");
  });
});

describe("textos", () => {
  const claves = (o: object, pre = ""): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? claves(v as object, `${pre}${k}.`) : [`${pre}${k}`]));
  it("español e inglés tienen las mismas claves", () => {
    expect(claves(en).sort()).toEqual(claves(es).sort());
  });
});

describe("tamaño del código", () => {
  const medida = { fecha: "2026-12-23T10:00:00-06:00", tokens: 1200, pruebas: 300, mayores: [["src/a.ts", 900]], antes: null };
  it("acepta lo que escribe nano-tokens y rechaza una medida incompleta", () => {
    expect(TamanoCodigo.parse({ ...medida, carpetas: [["src", 1200]] })).toEqual(medida);
    // Un repo que empezó vacío no tiene con qué comparar: no se divide entre cero.
    expect(TamanoCodigo.parse({ ...medida, antes: { fecha: "2026-12-01", tokens: 0 } }).antes).toBeNull();
    expect(TamanoCodigo.safeParse({ tokens: 1 }).success).toBe(false);
  });
});

describe("servicio de Linux", () => {
  let dir: string;
  let mapas: typeof import("../scripts/shady/mapas");
  const repos = { geeper: "/no/importa" };

  beforeAll(async () => {
    dir = mkdtempSync(path.join(os.tmpdir(), "mapas-"));
    process.env.ARCHIFY_MAPAS_DIR = dir;
    process.env.ARCHIFY_MAPA = path.join(dir, "no-existe");
    process.env.ARCHIFY_MAPAS_LISTA = path.join(dir, "repos-shady.txt");
    process.env.NANO_TOKENS_DIR = path.join(dir, "tokens");
    process.env.CALIDAD_CODIGO_DIR = path.join(dir, "calidad");
    mapas = await import("../scripts/shady/mapas");
    const analisis = path.join(dir, "geeper", "ultimo", "analysis");
    mkdirSync(analisis, { recursive: true });
    writeFileSync(path.join(analisis, "findings.json"), JSON.stringify(FINDINGS));
    writeFileSync(path.join(analisis, "repo.analysis.html"), "<!doctype html><p>mapa</p>");
    const d = path.join(dir, "geeper", "diagramas", "abc123def456");
    mkdirSync(d, { recursive: true });
    writeFileSync(path.join(d, "meta.json"), JSON.stringify({ id: "abc123def456", pregunta: "¿Qué?", estado: "trabajando", creado: "2026-12-16T00:00:00.000Z" }));
  });
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
    delete process.env.ARCHIFY_MAPAS_DIR;
    delete process.env.ARCHIFY_MAPA;
    delete process.env.ARCHIFY_MAPAS_LISTA;
    delete process.env.NANO_TOKENS_DIR;
    delete process.env.CALIDAD_CODIGO_DIR;
  });

  it("lista los repos con su resumen; un diagrama cortado queda en error", async () => {
    const r = await mapas.atenderMapas("GET", ["mapas"], repos, async () => ({}));
    const estado = r![1] as import("@/servicios/shady/mapas").EstadoMapas;
    expect(estado.instalado).toBe(false);
    expect(estado.repos[0]).toMatchObject({ repo: "geeper", pagina: true, trabajando: false });
    expect(estado.repos[0]!.mapa!.conteos.error).toBe(1);
    expect(estado.repos[0]!.diagramas[0]).toMatchObject({ estado: "error" });
    expect(readFileSync(path.join(dir, "repos-shady.txt"), "utf8")).toBe("geeper\t/no/importa\n");
  });

  it("suma el tamaño del código si está medido; sin medida o con una rota, no lo muestra", () => {
    const tamano = () => mapas.estadoMapas(repos).repos[0]!.tamano;
    expect(tamano()).toBeUndefined();
    const archivo = path.join(dir, "tokens", "geeper", "ultimo.json");
    mkdirSync(path.dirname(archivo), { recursive: true });
    writeFileSync(archivo, "{");
    expect(tamano()).toBeUndefined();
    writeFileSync(archivo, JSON.stringify({ fecha: "2026-12-23", tokens: 1100, pruebas: 5, mayores: [], antes: { fecha: "2026-12-16", tokens: 1000 } }));
    expect(tamano()).toMatchObject({ tokens: 1100, antes: { tokens: 1000 } });
  });

  it("suma el código repetido si está medido; sin medida o con una rota, no lo muestra", () => {
    const repetido = () => mapas.estadoMapas(repos).repos[0]!.repetido;
    expect(repetido()).toBeUndefined();
    const archivo = path.join(dir, "calidad", "geeper", "ultimo.json");
    mkdirSync(path.dirname(archivo), { recursive: true });
    writeFileSync(archivo, JSON.stringify({ grupos: 1 }));
    expect(repetido()).toBeUndefined();
    const lugares = [{ archivo: "a.ts", desde: 1, hasta: 9 }, { archivo: "b.ts", desde: 4, hasta: 12 }];
    writeFileSync(archivo, JSON.stringify({ fecha: "2026-12-28", archivos: 2, grupos: 1, lineas: 9, repetidos: [{ parecido: 1, sobran: 9, lugares }], enredadas: 0, peores: [] }));
    expect(repetido()).toEqual({ fecha: "2026-12-28", grupos: 1, lineas: 9, repetidos: [{ sobran: 9, lugares }] });
  });

  it("da todo lo pendiente (sin los informativos) para «Arreglar todo»", async () => {
    // Sin Archify instalado responde 409 antes de mirar; con el CLI falso presente, da la lista.
    writeFileSync(path.join(dir, "archify-mapa"), "");
    process.env.ARCHIFY_MAPA = path.join(dir, "archify-mapa");
    process.env.ARCHIFY_CLI = path.join(dir, "archify-mapa");
    try {
      const r = await mapas.atenderMapas("GET", ["mapas", "geeper", "pendientes"], repos, async () => ({}));
      expect(r![0]).toBe(200);
      const { pendientes } = r![1] as { pendientes: { id: string }[] };
      expect(pendientes.map((h) => h.id)).toEqual(["M1", "K1", "R1", "H1", "L1", "C3", "C2"]);
    } finally {
      process.env.ARCHIFY_MAPA = path.join(dir, "no-existe");
      delete process.env.ARCHIFY_CLI;
    }
  });

  it("muestra el último fallo y lo olvida cuando ya salió un mapa", async () => {
    writeFileSync(path.join(dir, "archify-mapa"), "#!/bin/sh\necho 'aviso: algo' >&2\necho 'No se pudo hacer el mapa: prueba' >&2\nexit 1\n", { mode: 0o755 });
    chmodSync(path.join(dir, "archify-mapa"), 0o755);
    process.env.ARCHIFY_MAPA = path.join(dir, "archify-mapa");
    process.env.ARCHIFY_CLI = path.join(dir, "archify-mapa");
    try {
      const error = () => mapas.estadoMapas(repos).repos.find((r) => r.repo === "geeper")!.error;
      await mapas.atenderMapas("POST", ["mapas", "geeper"], repos, async () => ({}));
      await vi.waitFor(() => expect(error()).toBe("No se pudo hacer el mapa: prueba"));
      const luego = new Date(Date.now() + 5000);
      utimesSync(path.join(dir, "geeper", "ultimo", "analysis", "findings.json"), luego, luego);
      expect(error()).toBeUndefined();
    } finally {
      process.env.ARCHIFY_MAPA = path.join(dir, "no-existe");
      delete process.env.ARCHIFY_CLI;
    }
  });

  it("al integrar oculta el informe viejo y agrupa las integraciones que esperan otra pasada", async () => {
    const cli = path.join(dir, "actualizar");
    const lista = path.join(dir, "ejecuciones");
    writeFileSync(cli, '#!/bin/sh\necho "$3" >> "$1/ejecuciones"\n', { mode: 0o755 });
    process.env.ARCHIFY_MAPA = cli;
    process.env.ARCHIFY_CLI = cli;
    try {
      const destinos = { geeper: dir, otro: dir };
      for (const repo of ["geeper", "otro", "geeper", "geeper"]) mapas.actualizarMapaTrasIntegrar(repo, dir);
      const estado = () => mapas.estadoMapas(destinos).repos;
      expect(estado().every(r => r.trabajando && !r.mapa && !r.pagina)).toBe(true);
      const r = await mapas.atenderMapas("GET", ["mapas", "geeper", "pendientes"], destinos, async () => ({}));
      expect(r?.[0]).toBe(409);
      await vi.waitFor(() => expect(estado().every(r => !r.trabajando)).toBe(true));
      expect(readFileSync(lista, "utf8").trim().split("\n")).toEqual(["geeper", "otro", "geeper"]);
      expect(estado()[0]?.mapa).not.toBeNull();
    } finally {
      process.env.ARCHIFY_MAPA = path.join(dir, "no-existe");
      delete process.env.ARCHIFY_CLI;
    }
  });

  it("recupera un mapa sin marca y solo vuelve a analizar al cambiar el commit local", async () => {
    const raiz = path.join(dir, "checkout");
    mkdirSync(raiz);
    const git = (...args: string[]) => execFileSync("git", args, { cwd: raiz, stdio: "ignore" });
    git("init", "-q");
    git("config", "user.name", "Prueba");
    git("config", "user.email", "prueba@example.invalid");
    git("commit", "--allow-empty", "-m", "inicial");
    const cli = path.join(dir, "sondeo");
    writeFileSync(cli, '#!/bin/sh\necho pasada >> "$1/registro"\n', { mode: 0o755 });
    process.env.ARCHIFY_MAPA = cli;
    process.env.ARCHIFY_CLI = cli;
    try {
      const destinos = { geeper: raiz };
      const revisar = async () => {
        await mapas.revisarMapas(destinos);
        await vi.waitFor(() => expect(mapas.estadoMapas(destinos).repos[0]?.trabajando).toBe(false));
        return readFileSync(path.join(raiz, "registro"), "utf8").trim().split("\n").length;
      };
      expect(await revisar()).toBe(1);
      expect(await revisar()).toBe(1);
      git("commit", "--allow-empty", "-m", "integración externa");
      expect(await revisar()).toBe(2);
      expect(await revisar()).toBe(2);
    } finally {
      process.env.ARCHIFY_MAPA = path.join(dir, "no-existe");
      delete process.env.ARCHIFY_CLI;
    }
  });

  it("no hace nada con un repo desconocido ni sin Archify", async () => {
    expect((await mapas.atenderMapas("POST", ["mapas", "otro"], repos, async () => ({})))![0]).toBe(404);
    expect((await mapas.atenderMapas("POST", ["mapas", "geeper"], repos, async () => ({})))![0]).toBe(409);
    expect(await mapas.atenderMapas("GET", ["tareas"], repos, async () => ({}))).toBeNull();
  });

  function pedirPagina(url: string): Promise<{ codigo: number; tipo: string; cuerpo: string } | null> {
    return new Promise((resolve) => {
      const res = new PassThrough() as PassThrough & { writeHead: (c: number, h: Record<string, unknown>) => void };
      let codigo = 0;
      let tipo = "";
      let cuerpo = "";
      res.writeHead = (c, h) => { codigo = c; tipo = String(h["content-type"]); };
      res.on("data", (c: Buffer) => { cuerpo += c.toString(); });
      res.on("end", () => resolve({ codigo, tipo, cuerpo }));
      const atendida = mapas.servirPaginaMapa({ method: "GET", url } as never, res as never, repos);
      if (!atendida) resolve(null);
    });
  }

  it("sirve la página del mapa y rechaza rutas raras", async () => {
    expect(await pedirPagina("/mapas/geeper/pagina")).toMatchObject({ codigo: 200, tipo: "text/html; charset=utf-8", cuerpo: "<!doctype html><p>mapa</p>" });
    expect((await pedirPagina("/mapas/geeper/diagramas/abc123def456/pagina"))!.codigo).toBe(404);
    expect((await pedirPagina("/mapas/..%2F..%2Fetc/pagina"))!.codigo).toBe(404);
    expect((await pedirPagina("/mapas/geeper/diagramas/../../pagina"))!.codigo).toBe(404);
    expect(await pedirPagina("/tareas")).toBeNull();
  });
});
