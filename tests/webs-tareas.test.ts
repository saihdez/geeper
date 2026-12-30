import { expect, it, vi } from "vitest";
import { GET, POST, DELETE } from "@/app/api/webs/replicar/route";
import { POST as nueva } from "@/app/api/webs/route";
import { crearWebDesdeOtra, crearWeb, crearDesdeBase } from "@/servicios/webs/disco";
import type { TareaWeb } from "@/servicios/webs/tareas";
import type { Web } from "@/lib/webs/esquema";

vi.hoisted(async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  process.env.GEEPER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-tareas-web-"));
});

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
  expect((await listar()).find(t => t.tarea === tarea)?.negocioId).toBe("uno");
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

it("al reiniciar conserva el avance sin relanzar y deja ocultar el aviso", async () => {
  const { iniciarWeb, tareasWeb, ocultarTareaWeb } = await import("@/servicios/webs/tareas");
  const crear = vi.fn(async (_negocio, avance) => {
    avance({ etapa: "redactar" });
    return new Promise<Web>(() => {});
  });
  const { tarea } = iniciarWeb("Prueba", "editor", crear);
  await Promise.resolve();
  const reloj = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 7200000);
  try {
    delete (globalThis as typeof globalThis & { geeperTareasWeb?: unknown }).geeperTareasWeb;
    expect(tareasWeb().find(t => t.tarea === tarea)).toMatchObject({ interrumpida: true, etapa: "redactar" });
  } finally { reloj.mockRestore(); }
  expect(crear).toHaveBeenCalledTimes(1);
  ocultarTareaWeb(tarea);
  expect(tareasWeb().some(t => t.tarea === tarea)).toBe(false);
});

it("un doble clic envía una sola solicitud y permite un nuevo encargo al terminar", async () => {
  const { encargarWeb } = await import("@/components/tareas-web");
  const enviar = vi.fn(async () => Response.json({ tarea: "prueba" }));
  vi.stubGlobal("fetch", enviar);
  vi.stubGlobal("window", new EventTarget());
  try {
    const crear = () => encargarWeb(url, { nombre: "Prueba" });
    await Promise.all([crear(), crear()]);
    expect(enviar).toHaveBeenCalledTimes(1);
    await crear();
    expect(enviar).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});
