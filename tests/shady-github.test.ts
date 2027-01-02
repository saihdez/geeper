import { expect, it } from "vitest";
import { lectorGithub } from "../src/servicios/shady/github";
import { sinCopias } from "../src/servicios/shady/repos-github";

const seguidos = async () => ["farol", "booka", "geeper"].map((producto) => ({ producto, nombre: producto, repo: `acme/${producto}` }));
const issue = (number: number, mas = {}) => ({ number, title: `T${number}`, state: "open", updated_at: "2026-12-20T10:00:00Z", user: { login: "ana" }, ...mas });

it("trae todas las páginas, distingue issues de PR y después sólo pide lo que cambió", async () => {
  const rutas: string[] = [];
  let farol: unknown[] = [
    ...Array.from({ length: 100 }, (_, i) => issue(i + 1)),
    issue(101, { draft: true, pull_request: { merged_at: null } }),
    issue(102, { pull_request: { merged_at: null } }),
    issue(103, { state: "closed", draft: true, pull_request: { merged_at: "2026-12-20T10:00:00Z" } }),
    issue(104, { state: "closed", pull_request: { merged_at: null } }),
  ];
  const leer = lectorGithub(async (ruta) => {
    rutas.push(ruta);
    const n = Number(/&page=(\d+)/.exec(ruta)![1]);
    return ruta.includes("/farol/") ? farol.slice((n - 1) * 100, n * 100) : [];
  }, seguidos);
  const [a, b] = await Promise.all([leer(), leer()]);
  expect(a).toBe(b);
  expect(a.elementos).toHaveLength(104);
  const columna = (d: typeof a, n: number) => d.elementos.find((e) => e.numero === n)?.columna;
  expect([1, 101, 102, 103, 104].map((n) => columna(a, n))).toEqual(["issue", "borrador", "revision", "fusionado", "cerrado"]);

  rutas.length = 0;
  await leer();
  expect(rutas).toEqual([]);
  farol = [issue(102, { state: "closed", updated_at: "2026-12-21T10:00:00Z", pull_request: { merged_at: "2026-12-21T10:00:00Z" } })];
  const c = await leer(true);
  expect(rutas.filter((r) => r.includes("/farol/"))).toEqual([expect.stringContaining("since=2026-12-20T10:00:00.000Z")]);
  expect(c.elementos).toHaveLength(104);
  expect(columna(c, 102)).toBe("fusionado");
});

it("si un repo falla, conserva lo que tenía, avisa y muestra los demás", async () => {
  let roto = false;
  const leer = lectorGithub(async (ruta) => {
    if (roto && ruta.includes("/booka/")) throw new Error("sin conexión");
    return ruta.includes("/booka/") || ruta.includes("/geeper/") ? [issue(1)] : [];
  }, seguidos);
  await leer();
  roto = true;
  const d = await leer(true);
  expect(d.fallos).toEqual(["booka"]);
  expect(d.elementos.map((e) => e.producto)).toEqual(["booka", "geeper"]);
});

it("sigue los repos de la persona: uno nuevo aparece sin reiniciar y uno quitado deja de verse", async () => {
  let lista = [{ producto: "mi-tienda", nombre: "Mi tienda", repo: "ana/tienda" }];
  const rutas: string[] = [];
  const leer = lectorGithub(async (ruta) => { rutas.push(ruta); return [issue(1)]; }, async () => lista);
  const a = await leer();
  expect(a.productos).toEqual(lista);
  expect(a.elementos).toMatchObject([{ producto: "mi-tienda", repo: "ana/tienda", numero: 1 }]);
  expect(rutas.every((r) => r.startsWith("repos/ana/tienda/"))).toBe(true);
  lista = [{ producto: "otra", nombre: "Otra", repo: "ana/otra" }];
  expect((await leer(true)).elementos.map((e) => e.producto)).toEqual(["otra"]);
  lista = [];
  expect(await leer(true)).toMatchObject({ productos: [], elementos: [], fallos: [] });
});

it("dos copias del mismo repo cuentan una vez, con el nombre del repo", () => {
  const r = (producto: string, repo: string) => ({ producto, nombre: producto, repo });
  expect(sinCopias([r("tienda-prueba", "ana/Tienda"), r("tienda", "ana/tienda"), r("blog", "ana/blog")]).map((x) => x.producto)).toEqual(["blog", "tienda"]);
});
