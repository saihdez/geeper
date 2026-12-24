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
