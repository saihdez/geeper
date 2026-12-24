import { expect, it, vi } from "vitest";
import { GET, POST, DELETE } from "@/app/api/webs/replicar/route";
import { POST as nueva } from "@/app/api/webs/route";
import { crearWebDesdeOtra, crearWeb, crearDesdeBase } from "@/servicios/webs/disco";
import type { TareaWeb } from "@/servicios/webs/tareas";
import type { Web } from "@/lib/webs/esquema";

const activo = vi.hoisted(() => ({ id: "uno" }));
vi.mock("@/lib/perfil-disco", () => ({ leerNegocios: () => ({}) }));
vi.mock("@/lib/negocios", () => ({ negocioActivo: () => activo }));
vi.mock("@/servicios/webs/disco", async importar => ({
  ...await importar<typeof import("@/servicios/webs/disco")>(),
  crearWebDesdeOtra: vi.fn(), crearWeb: vi.fn(), crearDesdeBase: vi.fn(),
}));

const url = "http://localhost/api/webs/replicar";
const solicitud = (datos: object, ruta = url) => new Request(ruta, { method: "POST", body: JSON.stringify(datos) });
const listar = async (): Promise<TareaWeb[]> => (await (await GET(new Request(url + "?tareas=1"))).json()).tareas;
const resultado = { id: "sitio-1", negocio: { nombre: "Nuevo" } } as Web;

it("sigue sin la conexión de origen, conserva el negocio y permite volver a ver el avance", async () => {
  let terminar!: (w: Web) => void;
  const pendiente = new Promise<Web>(resolver => { terminar = resolver; });
  vi.mocked(crearWebDesdeOtra).mockImplementationOnce(async (_, avance) => {
    avance?.({ leidas: 2, encontradas: 5, omitidas: 1 });
    return pendiente;
  });
  const cierre = new AbortController();
  const req = new Request(solicitud({ url: "https://example.org/", propia: true, enSegundoPlano: true }), { signal: cierre.signal });
  const r = await POST(req);
  expect(r.status).toBe(202);
  const { tarea } = await r.json();
  cierre.abort();
  activo.id = "dos";
  const consulta = url + "?tarea=" + tarea;
  await DELETE(new Request(consulta));
  expect(await listar()).toContainEqual(expect.objectContaining({ tarea, nombre: "example.org", leidas: 2, omitidas: 1 }));
  expect(vi.mocked(crearWebDesdeOtra).mock.calls[0]?.[2]).toBe("uno");
  terminar(resultado);
  await vi.waitFor(async () => expect((await (await GET(new Request(consulta))).json()).id).toBe(resultado.id));
  expect(crearWebDesdeOtra).toHaveBeenCalledTimes(1);
  await DELETE(new Request(consulta));
  expect(await listar()).toHaveLength(0);
});

it("recupera las creaciones y las copias junto con los fallos de importación", async () => {
  vi.mocked(crearWeb).mockResolvedValueOnce(resultado);
  vi.mocked(crearDesdeBase).mockResolvedValueOnce(resultado);
  vi.mocked(crearWebDesdeOtra).mockRejectedValueOnce(new Error("No se pudo leer la página"));
  const datos = { negocio: { nombre: "Uno", preset: "generico", idioma: "es" }, objetivo: "mostrar" };
  expect((await nueva(solicitud(datos, url + "?fondo=sites"))).status).toBe(202);
  expect((await nueva(solicitud({ baseId: "sitio-2", nombre: "Dos" }, url + "?fondo=editor"))).status).toBe(202);
  expect((await POST(solicitud({ url: "https://example.org/", propia: false, enSegundoPlano: true }))).status).toBe(202);
  await vi.waitFor(async () => {
    const tareas = await listar();
    expect(tareas.filter(t => t.id).map(t => t.destino)).toEqual(["editor", "plantillas"]);
    expect(tareas[0]?.fallo).toBeTruthy();
  });
  for (const t of await listar()) await DELETE(new Request(url + "?tarea=" + t.tarea));
  vi.mocked(crearWeb).mockResolvedValueOnce(resultado);
  expect((await nueva(solicitud(datos))).status).toBe(201);
});
