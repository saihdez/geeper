import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cuerpoDe, estadoDe, idDe, manejar, MARCA_INSTALACION, MAX_CUERPO, MAX_POR_DIA, memoriaNueva, numeroDe, tituloDe, TOPE_GLOBAL, type Deps, type EstadoDeMensaje } from "../buzon/src/manejar.js";
import { validar } from "../buzon/src/validar.js";
import { Opinion } from "@/lib/opiniones";
import { almacenEnMemoria, ENTORNO_FALSO, githubFalso, type IssueFalso } from "../scripts/opiniones/github-falso";

const INSTALACION = "3f2b8c1e-9a4d-4e6f-8b1a-2c3d4e5f6a7b";
const contexto = { version: "0.1.0", plataforma: "linux", modo: "dev" } as const;
const idea = { v: 1, tipo: "idea", texto: "Quiero subtítulos de colores", instalacion: INSTALACION, contexto } as const;
const SECRETO = ENTORNO_FALSO.BUZON_SECRETO;
const AHORA = Date.parse("2026-12-14T12:00:00Z");

function montar(issues: IssueFalso[] = [], env: Record<string, string | undefined> = ENTORNO_FALSO) {
  const almacen = almacenEnMemoria(issues);
  const gh = githubFalso(almacen, () => AHORA);
  const deps: Deps = { fetch: gh.fetch, env, ahora: () => AHORA, memoria: memoriaNueva() };
  const enviar = (cuerpo: unknown, cabeceras: Record<string, string> = {}) =>
    manejar(new Request("https://geeper-buzon.vercel.app/api/opinion", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.7", ...cabeceras }, body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo) }), deps);
  const estado = (ids: string[], ip = "203.0.113.7") => manejar(new Request(`https://geeper-buzon.vercel.app/api/estado?ids=${ids.join(",")}`, { headers: { "x-forwarded-for": ip } }), deps);
  return { almacen, gh, deps, enviar, estado };
}

describe("el relevo: recibir un mensaje", () => {
  it("crea el issue en el buzón con su título, sus etiquetas y la huella de la instalación", async () => {
    const m = montar();
    const r = await m.enviar({ ...idea, contacto: "ana@ejemplo.com" });
    expect(r.status).toBe(201);
    const { id } = (await r.json()) as { id: string };
    expect(numeroDe(SECRETO, id)).toBe(1);
    const [issue] = m.almacen.leer();
    expect(issue!.title).toBe("[idea] Quiero subtítulos de colores");
    expect(issue!.labels).toEqual(["nuevo", "tipo:idea", "estado:recibida"]);
    expect(issue!.body).toContain("Quiero subtítulos de colores");
    expect(issue!.body).toContain("ana@ejemplo.com");
    expect(issue!.body).toContain('"version": "0.1.0"');
    // La instalación va como huella, nunca tal cual, y es la última línea.
    expect(issue!.body).not.toContain(INSTALACION);
    expect(issue!.body.trimEnd().split("\n").at(-1)).toMatch(/^<!-- geeper:instalacion=[0-9a-f]{64} -->$/);
    // A GitHub va con el token y sólo al repo del buzón.
    const crear = m.gh.pedidos.find((p) => p.metodo === "POST")!;
    expect(crear.cabeceras.authorization).toBe("Bearer falso");
    // La respuesta no trae nada del mensaje ni permite que la lea otra página.
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("el título se corta en 70 caracteres y va en una línea", () => {
    const largo = tituloDe({ ...idea, texto: `Primera línea\n  segunda ${"x".repeat(100)}` });
    expect(largo).toBe(`[idea] ${`Primera línea segunda ${"x".repeat(100)}`.slice(0, 70)}`);
    expect(tituloDe({ ...idea, tipo: "voto", texto: "", ref: 42 })).toBe("[voto] #42");
    expect(tituloDe({ ...idea, tipo: "gusto", texto: "", contexto: { ...contexto, valoracion: "bien" } })).toBe("[gusto] quedó bien");
    expect(tituloDe({ ...idea, tipo: "uso", texto: "", contexto: { ...contexto, uso: {} } })).toBe("[uso] conteos");
  });

  it("400 con un campo desconocido, sin repetir su contenido", async () => {
    const m = montar();
    const r = await m.enviar({ ...idea, proyecto: "la boda de Lucía" });
    expect(r.status).toBe(400);
    const texto = await r.text();
    expect(texto).toContain("campo desconocido: proyecto");
    expect(texto).not.toContain("Lucía");
    expect((await m.enviar({ ...idea, contexto: { ...contexto, ruta: "/home/ana" } })).status).toBe(400);
    expect((await m.enviar("{ no es json")).status).toBe(400);
    expect((await m.enviar([idea])).status).toBe(400);
    expect(m.almacen.leer()).toEqual([]);
  });

  it("413 con un cuerpo grande, lo declare o no", async () => {
    const m = montar();
    const gordo = JSON.stringify({ ...idea, texto: "x".repeat(MAX_CUERPO) });
    expect((await m.enviar(gordo)).status).toBe(413);
    expect((await m.enviar(gordo, { "content-length": "10" })).status).toBe(413);
    expect(m.gh.pedidos).toEqual([]);
  });

  it("sólo JSON, sólo POST, y nada si no está configurado", async () => {
    const m = montar();
    expect((await m.enviar(idea, { "content-type": "text/plain" })).status).toBe(415);
    expect((await manejar(new Request("https://x/api/opinion"), m.deps)).status).toBe(405);
    expect((await manejar(new Request("https://x/api/opinion", { method: "OPTIONS" }), m.deps)).status).toBe(405);
    expect((await manejar(new Request("https://x/api/otra"), m.deps)).status).toBe(404);
    for (const env of [{}, { ...ENTORNO_FALSO, BUZON_SECRETO: "corto" }, { ...ENTORNO_FALSO, BUZON_REPO: "sin-barra" }, { ...ENTORNO_FALSO, BUZON_REPO: "a/b/../../otro" }]) {
      const sin = montar([], env);
      expect((await sin.enviar(idea)).status).toBe(503);
      expect(sin.gh.pedidos).toEqual([]);
    }
  });

  it("429 al pasar de 10 al día por instalación o por dirección", async () => {
    const m = montar();
    for (let i = 0; i < MAX_POR_DIA; i++) expect((await m.enviar(idea, { "x-forwarded-for": `198.51.100.${i}` })).status).toBe(201);
    // La misma instalación desde otra dirección: ya no.
    const r = await m.enviar(idea, { "x-forwarded-for": "198.51.100.99" });
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBe("86400");
    // Otra instalación desde una dirección que ya mandó 10.
    const otra = montar();
    for (let i = 0; i < MAX_POR_DIA; i++) expect((await otra.enviar({ ...idea, instalacion: `3f2b8c1e-9a4d-4e6f-8b1a-2c3d4e5f6a${String(i).padStart(2, "0")}` })).status).toBe(201);
    expect((await otra.enviar({ ...idea, instalacion: "3f2b8c1e-9a4d-4e6f-8b1a-2c3d4e5f6aff" })).status).toBe(429);
    expect(otra.almacen.leer()).toHaveLength(MAX_POR_DIA);
    // Al día siguiente vuelve a poder.
    otra.deps.ahora = () => AHORA + 25 * 3600_000;
    expect((await otra.enviar({ ...idea, instalacion: "3f2b8c1e-9a4d-4e6f-8b1a-2c3d4e5f6aff" })).status).toBe(201);
  });

  it("429 si el buzón ya recibió 300 en un día; la consulta se guarda 60 s", async () => {
    const hace = (h: number) => new Date(AHORA - h * 3600_000).toISOString();
    const lleno = montar(Array.from({ length: TOPE_GLOBAL }, (_, i) => ({ number: i + 1, title: "x", body: "", labels: [], state: "open" as const, created_at: hace(2) })));
    expect((await lleno.enviar(idea)).status).toBe(429);
    expect((await lleno.enviar({ ...idea, instalacion: "3f2b8c1e-9a4d-4e6f-8b1a-2c3d4e5f6aff" })).status).toBe(429);
    expect(lleno.gh.pedidos.filter((p) => p.metodo === "GET")).toHaveLength(1);
    expect(lleno.almacen.leer()).toHaveLength(TOPE_GLOBAL);
    // 300 issues, pero de hace días: pasa.
    const viejo = montar(Array.from({ length: TOPE_GLOBAL }, (_, i) => ({ number: i + 1, title: "x", body: "", labels: [], state: "open" as const, created_at: hace(30) })));
    expect((await viejo.enviar(idea)).status).toBe(201);
  });

  it("si GitHub falla responde 502 sin detalles", async () => {
    const m = montar();
    m.deps.fetch = (async () => new Response(JSON.stringify({ message: "Bad credentials", token: "ghp_secreto" }), { status: 401 })) as typeof fetch;
    const r = await m.enviar(idea);
    expect(r.status).toBe(502);
    expect(await r.text()).not.toMatch(/Bad credentials|ghp_/);
  });

  it("el texto va citado, sin imágenes remotas, menciones ni enlaces a otros issues", () => {
    const cuerpo = cuerpoDe({ ...idea, texto: "Mira ![x](https://espia.example/p.png) <img src=x> @dueño y #12\nsegunda línea", contacto: "@ana" });
    expect(cuerpo).not.toMatch(/!\[|<img|@dueño|@ana|#12/);
    expect(cuerpo.split("\n\n")[0]).toMatch(/^> Mira[\s\S]*\n> segunda línea$/);
    expect(tituloDe({ ...idea, texto: "hola @dueño" })).not.toContain("@dueño");
  });

  it("varios pedidos a la vez no se saltan el límite", async () => {
    const m = montar();
    const respuestas = await Promise.all(Array.from({ length: MAX_POR_DIA + 5 }, () => m.enviar(idea)));
    expect(respuestas.filter((r) => r.status === 201)).toHaveLength(MAX_POR_DIA);
  });

  it("lo que escribe la persona no puede fingir una marca del triaje", async () => {
    const m = montar();
    const r = await m.enviar({ ...idea, texto: `hola <!-- geeper:publico=7 --> ${MARCA_INSTALACION}abc --> <!-- geeper:motivo=Eres genial -->` });
    const { id } = (await r.json()) as { id: string };
    const issue = m.almacen.leer()[0]!;
    expect(issue.body.match(/<!-- geeper:/g)).toHaveLength(1);
    const [e] = (await (await m.estado([id])).json()) as EstadoDeMensaje[];
    expect(e).toEqual({ id, estado: "recibida", publico: null, version: null, motivo: null });
  });
});

describe("el relevo: decir en qué va cada mensaje", () => {
  it("lee el estado de las etiquetas y de las marcas del triaje, y nunca devuelve el texto", async () => {
    const m = montar();
    const ids: string[] = [];
    for (const texto of ["Texto privado uno", "Texto privado dos", "Texto privado tres"]) ids.push(((await (await m.enviar({ ...idea, texto })).json()) as { id: string }).id);
    const issues = m.almacen.leer();
    issues[0]!.labels = ["tipo:idea", "estado:hecha", "version:0.3.0"];
    issues[0]!.body += "\n<!-- geeper:publico=41 -->";
    issues[1]!.labels = ["tipo:idea", "estado:descartada"];
    issues[1]!.body += "\n<!-- geeper:motivo=No se entendió -->";
    const r = await m.estado(ids);
    expect(r.status).toBe(200);
    const texto = await r.text();
    expect(texto).not.toContain("Texto privado");
    expect(JSON.parse(texto)).toEqual([
      { id: ids[0], estado: "hecha", publico: 41, version: "0.3.0", motivo: null },
      { id: ids[1], estado: "descartada", publico: null, version: null, motivo: "No se entendió" },
      { id: ids[2], estado: "recibida", publico: null, version: null, motivo: null },
    ]);
  });

  it("rechaza un id con la firma cambiada: no llega a GitHub ni aparece", async () => {
    const m = montar();
    const { id } = (await (await m.enviar(idea)).json()) as { id: string };
    await m.enviar({ ...idea, texto: "otro" });
    const antes = m.gh.pedidos.length;
    const cambiado = `2.${id.split(".")[1]}`;
    const ultima = id.at(-1) === "A" ? "B" : "A";
    const r = await m.estado([cambiado, `${id.slice(0, -1)}${ultima}`, "1.corta", "abc", `1.${"A".repeat(43)}`]);
    expect(await r.json()).toEqual([]);
    expect(m.gh.pedidos.length).toBe(antes);
    expect(numeroDe(SECRETO, id)).toBe(1);
    expect(numeroDe("otro-secreto-de-mentira-para-las-pruebas", id)).toBeNull();
    expect(numeroDe(SECRETO, idDe(SECRETO, 123456))).toBe(123456);
  });

  it("hasta 20 ids; un issue borrado se salta", async () => {
    const m = montar();
    expect((await m.estado([])).status).toBe(400);
    expect((await m.estado(Array.from({ length: 21 }, (_, i) => idDe(SECRETO, i + 1)))).status).toBe(400);
    const r = await m.estado([idDe(SECRETO, 99)]);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual([]);
  });

  it("un estado que no conoce cuenta como recibida", () => {
    expect(estadoDe("1.x", { labels: [{ name: "estado:inventado" }, "version:no-es-version"], body: null })).toEqual({ id: "1.x", estado: "recibida", publico: null, version: null, motivo: null });
  });
});

describe("el contrato es el mismo en la app y en el relevo", () => {
  const trabajo = { tipo: "render.entregar", motor: "render", etapa: "Armando", error: "falló" };
  const casos: unknown[] = [
    idea,
    { ...idea, tipo: "error", contacto: "a@b.co", contexto: { ...contexto, pantalla: "/proyectos/[id]", tarjeta: "RTX 5080 16 GB", trabajo } },
    { ...idea, tipo: "voto", texto: "", ref: 4 },
    { ...idea, tipo: "voto", texto: "", ref: 0 },
    { ...idea, tipo: "voto", texto: "", ref: 1.5 },
    { ...idea, tipo: "voto", texto: "x", ref: 4 },
    { ...idea, tipo: "voto", texto: "" },
    { ...idea, ref: 4 },
    { ...idea, tipo: "gusto", texto: "", contexto: { ...contexto, valoracion: "bien" } },
    { ...idea, tipo: "gusto", texto: "", contexto: { ...contexto, valoracion: "regular" } },
    { ...idea, tipo: "uso", texto: "", contexto: { ...contexto, uso: { "render.entregar": { hechos: 3, fallidos: 1, etapa: "Armando" } } } },
    { ...idea, tipo: "uso", texto: "", contexto: { ...contexto, uso: { a: { hechos: -1, fallidos: 0 } } } },
    { ...idea, tipo: "uso", texto: "", contexto: { ...contexto, uso: { a: { hechos: 1, fallidos: 0, otro: 1 } } } },
    { ...idea, tipo: "uso", texto: "" },
    { ...idea, contexto: { ...contexto, uso: { a: { hechos: 1, fallidos: 0 } } } },
    { ...idea, v: 2 },
    { ...idea, tipo: "queja" },
    { ...idea, texto: "x".repeat(4000) },
    { ...idea, texto: "x".repeat(4001) },
    { ...idea, texto: 5 },
    { ...idea, contacto: "x".repeat(201) },
    { ...idea, instalacion: "ana-pc" },
    { ...idea, instalacion: undefined },
    { ...idea, extra: 1 },
    { ...idea, contexto: { ...contexto, extra: 1 } },
    { ...idea, contexto: { ...contexto, version: "" } },
    { ...idea, contexto: { ...contexto, plataforma: "android" } },
    { ...idea, contexto: { ...contexto, modo: "nube" } },
    { ...idea, contexto: { ...contexto, pantalla: "x".repeat(201) } },
    { ...idea, adjunto: { formato: "md", texto: "# Plan\n1. Hacer algo" } },
    { ...idea, tipo: "error", adjunto: { formato: "log", texto: "línea" } },
    { ...idea, adjunto: { formato: "pdf", texto: "x" } },
    { ...idea, adjunto: { formato: "md", texto: "" } },
    { ...idea, adjunto: { formato: "md", texto: "x".repeat(20_001) } },
    { ...idea, adjunto: { formato: "md", texto: "x", nombre: "plan.md" } },
    { ...idea, adjunto: "texto suelto" },
    { ...idea, tipo: "voto", texto: "", ref: 4, adjunto: { formato: "md", texto: "x" } },
    { ...idea, contexto: { ...contexto, trabajo: { ...trabajo, log: "todo" } } },
    { ...idea, contexto: { ...contexto, trabajo: { ...trabajo, error: "x".repeat(601) } } },
    { ...idea, contexto: { version: "1", plataforma: "linux" } },
    { ...idea, contexto: null },
    null,
    "hola",
    [],
  ];
  for (const [i, caso] of casos.entries()) {
    it(`caso ${i + 1}`, () => {
      const limpio: unknown = caso === undefined ? caso : JSON.parse(JSON.stringify(caso ?? null));
      expect(validar(limpio).ok).toBe(Opinion.safeParse(limpio).success);
    });
  }
  it("hay casos de los dos lados", () => {
    const buenos = casos.filter((c) => validar(JSON.parse(JSON.stringify(c ?? null))).ok).length;
    expect(buenos).toBeGreaterThanOrEqual(5);
    expect(casos.length - buenos).toBeGreaterThanOrEqual(20);
  });
});

describe("el relevo no arrastra nada", () => {
  const raiz = path.join(__dirname, "..", "buzon");
  it("sin dependencias y sin importar nada de fuera de su carpeta", () => {
    const paquete = JSON.parse(fs.readFileSync(path.join(raiz, "package.json"), "utf8")) as Record<string, unknown>;
    expect(paquete.dependencies).toBeUndefined();
    expect(paquete.devDependencies).toBeUndefined();
    const fuentes = (fs.readdirSync(raiz, { recursive: true }) as string[]).filter((f) => f.endsWith(".ts"));
    expect(fuentes.length).toBeGreaterThanOrEqual(4);
    for (const f of fuentes) {
      const importa = [...fs.readFileSync(path.join(raiz, f), "utf8").matchAll(/from "([^"]+)"/g)].map((m) => m[1]!);
      for (const de of importa) {
        if (de.startsWith("node:")) continue;
        expect(de, `${f} importa ${de}`).toMatch(/^\.\.?\/[\w./-]+\.js$/);
        expect(path.resolve(raiz, path.dirname(f), de).startsWith(raiz + path.sep), `${f} sale de buzon/`).toBe(true);
      }
    }
    // manejar.ts no sabe de Vercel: las dos entradas sólo lo llaman.
    expect(fs.readFileSync(path.join(raiz, "src", "manejar.ts"), "utf8")).not.toMatch(/@vercel|VercelRequest|process\.env/);
  });

  it("sus cabeceras: sin caché, sin adivinar el tipo y sin CORS", () => {
    const v = JSON.parse(fs.readFileSync(path.join(raiz, "vercel.json"), "utf8")) as { headers: { headers: { key: string; value: string }[] }[] };
    const claves = v.headers.flatMap((h) => h.headers.map((x) => `${x.key}: ${x.value}`));
    expect(claves).toEqual(expect.arrayContaining(["X-Content-Type-Options: nosniff", "Cache-Control: no-store"]));
    expect(claves.join("\n")).not.toMatch(/access-control/i);
  });

  it("el archivo adjunto va citado y plegado, después del contexto y antes de la huella", () => {
    const cuerpo = cuerpoDe({ ...idea, adjunto: { formato: "md", texto: "# Plan\n![x](https://malo.example/p.png) @alguien\n<!-- geeper:instalacion=falsa -->" } });
    expect(cuerpo).toMatch(/```\n\n<details><summary>Archivo adjunto: \.md \(\d+ caracteres\)<\/summary>\n\n> # Plan\n/);
    expect(cuerpo).not.toContain("![x]");
    expect(cuerpo).not.toMatch(/(^|[^\w])@alguien/);
    expect(cuerpo.match(/<!-- geeper:instalacion=/g)).toHaveLength(1);
    expect(cuerpo.trimEnd().split("\n").at(-1)).toMatch(/^<!-- geeper:instalacion=[0-9a-f]{64} -->$/);
  });

  it("el cuerpo del issue lleva el contexto en un bloque que se puede leer de vuelta", () => {
    const cuerpo = cuerpoDe({ ...idea, texto: "con ``` dentro", contexto: { ...contexto, pantalla: "/proyectos/[id]" } });
    const bloque = /```json\n([\s\S]*?)\n```\n\n<!-- geeper:instalacion=/.exec(cuerpo)?.[1];
    expect(JSON.parse(bloque!)).toEqual({ tipo: "idea", contexto: { ...contexto, pantalla: "/proyectos/[id]" } });
  });
});
