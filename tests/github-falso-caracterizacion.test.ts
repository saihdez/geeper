import { describe, expect, it } from "vitest";
import { almacenEnMemoria, githubFalso, type IssueFalso } from "../scripts/opiniones/github-falso";

const AHORA = Date.parse("2026-12-14T12:00:00Z");
const base = (n: number, extra: Partial<IssueFalso> = {}): IssueFalso => ({ number: n, title: `t${n}`, body: `b${n}`, labels: ["nuevo"], state: "open", created_at: "2026-01-01T00:00:00.000Z", ...extra });
const URL_BASE = "https://api.github.com/repos/falso/buzon";

function montar(issues: IssueFalso[] = []) {
  const almacen = almacenEnMemoria(issues);
  const gh = githubFalso(almacen, () => AHORA);
  const llamar = async (ruta: string, metodo = "GET", cuerpo?: unknown) => {
    const r = await gh.fetch(`${URL_BASE}${ruta}`, { method: metodo, headers: { Authorization: "Bearer x" }, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
    return { status: r.status, json: (await r.json()) as unknown };
  };
  return { almacen, gh, llamar };
}

describe("githubFalso (caracterización)", () => {
  it("una dirección que no es api.github.com falla como la red", async () => {
    const { gh } = montar();
    await expect(gh.fetch("https://example.com/x")).rejects.toThrow("fetch failed");
  });

  it("crea un issue con el número siguiente y lo guarda", async () => {
    const { almacen, llamar, gh } = montar([base(4), base(2)]);
    const r = await llamar("/issues", "POST", { title: "A", body: "B", labels: ["x", "y"] });
    expect(r.status).toBe(201);
    expect(r.json).toEqual({ number: 5, title: "A", body: "B", labels: [{ name: "x" }, { name: "y" }], state: "open", created_at: new Date(AHORA).toISOString() });
    expect(almacen.leer()).toHaveLength(3);
    expect(gh.pedidos[0]).toMatchObject({ metodo: "POST", ruta: "/issues", cuerpo: { title: "A" } });
    expect(gh.pedidos[0]!.cabeceras.authorization).toBe("Bearer x");
  });

  it("crea sin etiquetas", async () => {
    const { llamar } = montar();
    const r = await llamar("/issues", "POST", { title: "A", body: "B" });
    expect(r.json).toMatchObject({ number: 1, labels: [] });
  });

  it("lista: abiertos por defecto, de más nuevo a más viejo, con filtros, estado y paginación", async () => {
    const { llamar, gh } = montar([
      base(1, { labels: ["a", "b"] }), base(2, { state: "closed", labels: ["a"] }), base(3, { labels: ["a"] }), base(4, { labels: ["b"] }),
    ]);
    const nums = (x: unknown) => (x as { number: number }[]).map((i) => i.number);
    expect(nums((await llamar("/issues")).json)).toEqual([4, 3, 1]);
    expect(nums((await llamar("/issues?state=all")).json)).toEqual([4, 3, 2, 1]);
    expect(nums((await llamar("/issues?state=closed")).json)).toEqual([2]);
    expect(nums((await llamar("/issues?labels=a,b")).json)).toEqual([1]);
    expect(nums((await llamar("/issues?state=all&per_page=2&page=2")).json)).toEqual([2, 1]);
    expect(gh.pedidos.at(-1)!.ruta).toBe("/issues?state=all&per_page=2&page=2");
  });

  it("comenta un issue o da 404", async () => {
    const { llamar, almacen } = montar([base(1)]);
    expect(await llamar("/issues/1/comments", "POST", { body: "uno" })).toEqual({ status: 201, json: { id: 1 } });
    expect(await llamar("/issues/1/comments", "POST", { body: "dos" })).toEqual({ status: 201, json: { id: 2 } });
    expect(almacen.leer()[0]!.comentarios).toEqual(["uno", "dos"]);
    expect(await llamar("/issues/9/comments", "POST", { body: "x" })).toEqual({ status: 404, json: { message: "Not Found" } });
    expect((await llamar("/issues/1/comments", "GET")).status).toBe(404);
  });

  it("lee, cambia y no sabe borrar un issue", async () => {
    const { llamar, almacen } = montar([base(1)]);
    expect((await llamar("/issues/1")).json).toMatchObject({ number: 1, labels: [{ name: "nuevo" }] });
    const p = await llamar("/issues/1", "PATCH", { state: "closed", labels: ["estado:hecha"] });
    expect(p.status).toBe(200);
    expect(p.json).toMatchObject({ state: "closed", labels: [{ name: "estado:hecha" }] });
    expect(almacen.leer()[0]).toMatchObject({ state: "closed", labels: ["estado:hecha"] });
    expect((await llamar("/issues/1", "DELETE")).status).toBe(404);
    expect((await llamar("/issues/7")).status).toBe(404);
    expect((await llamar("/issues/7", "PATCH", {})).status).toBe(404);
    expect((await llamar("/otra")).status).toBe(404);
    expect((await llamar("/issues", "PUT", {})).status).toBe(404);
  });
});
