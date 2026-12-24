import { beforeEach, expect, it, vi } from "vitest";

/** El paso de /api/shady/* al servicio de ShadyAI, con el servicio simulado: qué pide y qué devuelve. */
const servicio = vi.hoisted(() => ({
  respuestas: {} as Record<string, (init: { method: string; body?: string }) => Response>,
  pedidos: [] as string[],
  reinicios: 0,
  apagado: false,
}));

vi.mock("@/servicios/shady/cliente", () => {
  class ShadyApagado extends Error {}
  return {
    ShadyApagado,
    avisoNoEnciende: () => "No enciende.",
    integradaSinCambios: () => false,
    encenderShady: async () => true,
    reiniciarShady: async () => { servicio.reinicios++; return true; },
    pedirAShady: async (ruta: string, init: { method: string; body?: string }) => {
      if (servicio.apagado) throw new ShadyApagado("ShadyAI está apagado.");
      servicio.pedidos.push(`${init.method} ${ruta}${init.body ? ` ${init.body}` : ""}`);
      const r = servicio.respuestas[ruta.split("?")[0]!];
      return r ? r(init) : Response.json({ error: "No existe." }, { status: 404 });
    },
  };
});

const github = vi.hoisted(() => ({ cerrados: [] as string[], falla: false }));
vi.mock("@/servicios/shady/cerrar-pr", async (original) => ({
  ...(await original<typeof import("@/servicios/shady/cerrar-pr")>()),
  cerrarEnGithub: async (pr: { producto: string; numero: number }) => {
    if (github.falla) throw new Error("GitHub no dejó cerrar el PR. Ábrelo en GitHub para ver el motivo.");
    github.cerrados.push(`${pr.producto}#${pr.numero}`);
  },
}));

const { GET, POST } = await import("@/app/api/shady/[...ruta]/route");
const { VERSION_SHADY } = await import("@/servicios/shady/texto");

const pedir = (metodo: "GET" | "POST", ruta: string, cuerpo?: unknown) => {
  const req = new Request(`http://localhost/api/shady/${ruta}`, { method: metodo, headers: { host: "localhost" }, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
  return (metodo === "GET" ? GET : POST)(req, { params: Promise.resolve({ ruta: ruta.split("?")[0]!.split("/") }) });
};

beforeEach(() => {
  servicio.respuestas = {};
  servicio.pedidos = [];
  servicio.apagado = false;
  github.cerrados = [];
  github.falla = false;
});

it("rechaza las rutas que no están permitidas sin llamar al servicio", async () => {
  const r = await pedir("GET", "otra/cosa");
  expect(r.status).toBe(404);
  expect(servicio.pedidos).toEqual([]);
});

it("pasa la consulta y el cuerpo tal cual y devuelve el estado del servicio", async () => {
  servicio.respuestas["/tareas"] = (init) => Response.json({ recibido: init.body ?? null }, { status: 202 });
  const r = await pedir("POST", "tareas?x=1", { a: 1 });
  expect(r.status).toBe(202);
  expect(await r.json()).toEqual({ recibido: '{"a":1}' });
  expect(servicio.pedidos).toEqual(['POST /tareas?x=1 {"a":1}']);
});

it("con el servicio apagado responde 503 con `apagado`", async () => {
  servicio.apagado = true;
  const r = await pedir("GET", "tareas");
  expect(r.status).toBe(503);
  expect(await r.json()).toMatchObject({ apagado: true });
  const pagina = await pedir("GET", "mapas/demo/pagina");
  expect(pagina.status).toBe(503);
});

it("una página de Archify que falla se devuelve como JSON con su estado", async () => {
  servicio.respuestas["/mapas/demo/pagina"] = () => Response.json({ error: "Sin mapa." }, { status: 404 });
  const r = await pedir("GET", "mapas/demo/pagina");
  expect(r.status).toBe(404);
  expect(r.headers.get("content-type")).toBe("application/json");
});

it("el estado agrupa los modelos y reinicia un servicio viejo que no trabaja", async () => {
  let version = VERSION_SHADY - 1;
  servicio.respuestas["/estado"] = () => Response.json({ version, trabajando: false, nube: false, modelos: [] });
  const reiniciar = servicio.respuestas["/estado"];
  servicio.respuestas["/estado"] = (init) => { const r = reiniciar!(init); version = VERSION_SHADY; return r; };
  const r = await pedir("GET", "estado");
  expect(r.status).toBe(200);
  expect(servicio.reinicios).toBe(1);
  expect((await r.json()).version).toBe(VERSION_SHADY);
});

it("frena borrar una tarea integrada si el servicio es viejo y no se puede poner al día", async () => {
  servicio.respuestas["/estado"] = () => Response.json({ version: 1, trabajando: true });
  servicio.respuestas["/tareas"] = () => Response.json({ tareas: [{ id: "abcdef1", estado: "integrada" }] });
  servicio.respuestas["/tareas/abcdef1/borrar"] = () => Response.json({ ok: true });
  const r = await pedir("POST", "tareas/abcdef1/borrar", {});
  expect(r.status).toBe(409);
  expect(servicio.pedidos.some((p) => p.startsWith("POST /tareas/abcdef1/borrar"))).toBe(false);
});

it("deja borrar con un servicio al día", async () => {
  servicio.respuestas["/estado"] = () => Response.json({ version: 49 });
  servicio.respuestas["/tareas/abcdef1/borrar"] = () => Response.json({ ok: true });
  const r = await pedir("POST", "tareas/abcdef1/borrar", {});
  expect(r.status).toBe(200);
});

it("repos/pendientes con un servicio viejo ocupado pide volver a abrir ShadyAI", async () => {
  servicio.respuestas["/estado"] = () => Response.json({ version: 1, trabajando: true });
  const r = await pedir("GET", "repos/pendientes?repo=geeper");
  expect(r.status).toBe(409);
});

/** Un servicio de antes, ocupado, con un PR que no conviene, otro por aprobar y otro que todavía se revisa. */
const servicioDeAntes = () => {
  const pr = (numero: number, plan?: string) => ({ producto: "farol", numero, fase: "plan", plan });
  servicio.respuestas["/estado"] = () => Response.json({ version: 62, trabajando: true });
  servicio.respuestas["/tareas"] = () => Response.json({ tareas: [
    { id: "aaaaaa1", estado: "lista", pr: pr(1, "NO CONVIENE INTEGRAR") },
    { id: "aaaaaa2", estado: "lista", pr: pr(2, "FALTA TERMINARLO") },
    { id: "aaaaaa3", estado: "trabajando", pr: pr(3, "NO CONVIENE INTEGRAR") },
  ] });
  for (const n of [1, 2, 3]) servicio.respuestas[`/tareas/aaaaaa${n}/descartar`] = () => Response.json({ ok: true });
  servicio.respuestas["/prs/lote"] = () => Response.json({ lote: null });
};
const descartadas = () => servicio.pedidos.filter((p) => p.includes("/descartar"));

it("cierra un PR aunque el servicio sea de antes y siga ocupado, sin detener nada", async () => {
  servicioDeAntes();
  const r = await pedir("POST", "prs/aaaaaa1/cerrar", { con: "claude" });
  expect(r.status).toBe(200);
  expect(await r.json()).toMatchObject({ id: "aaaaaa1", estado: "descartada" });
  expect(github.cerrados).toEqual(["farol#1"]);
  expect(descartadas()).toEqual(["POST /tareas/aaaaaa1/descartar {}"]);
});

it("no cierra un PR que sí conviene ni uno que se está revisando", async () => {
  servicioDeAntes();
  for (const id of ["aaaaaa2", "aaaaaa3"]) expect((await pedir("POST", `prs/${id}/cerrar`, {})).status).toBe(409);
  const r = await pedir("POST", "prs/lote", { modo: "cerrar", prs: [1, 2, 3].map((numero) => ({ producto: "farol", numero })) });
  expect(r.status).toBe(200);
  expect(github.cerrados).toEqual(["farol#1"]);
});

it("si GitHub no deja cerrarlo, lo dice y el PR se sigue viendo", async () => {
  servicioDeAntes();
  github.falla = true;
  const r = await pedir("POST", "prs/aaaaaa1/cerrar", {});
  expect(r.ok).toBe(false);
  expect((await r.json()).error).toContain("GitHub no dejó cerrar el PR");
  expect(descartadas()).toEqual([]);
});

it("con un servicio al día, cerrar lo hace el servicio", async () => {
  servicio.respuestas["/estado"] = () => Response.json({ version: VERSION_SHADY, trabajando: true });
  servicio.respuestas["/prs/aaaaaa1/cerrar"] = () => Response.json({ id: "aaaaaa1" });
  expect((await pedir("POST", "prs/aaaaaa1/cerrar", {})).status).toBe(200);
  expect(github.cerrados).toEqual([]);
});

it("una acción que el servicio de antes no conoce dice que falta actualizar, no «No existe.»", async () => {
  servicioDeAntes();
  const r = await pedir("POST", "programadas/aaaaaa1/visto", {});
  expect(r.status).toBe(409);
  expect((await r.json()).error).toContain("se tiene que actualizar");
});

it("elegir cuántos PR van a la vez con un servicio de antes y ocupado pide actualizarlo, sin mandárselo", async () => {
  servicioDeAntes();
  const r = await pedir("POST", "prs/lote/cuantos", { aLaVez: 3 });
  expect(r.status).toBe(409);
  expect(servicio.pedidos.some((p) => p.includes("cuantos"))).toBe(false);
});
