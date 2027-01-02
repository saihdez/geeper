import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/shady/[...ruta]/route";
import { pedirAShady, reiniciarShady } from "@/servicios/shady/cliente";

vi.mock("@/servicios/shady/cliente", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/servicios/shady/cliente")>(),
  pedirAShady: vi.fn(),
  reiniciarShady: vi.fn(),
}));
vi.mock("node:fs", async (importOriginal) => {
  const fs = await importOriginal<typeof import("node:fs")>();
  return { ...fs, readFileSync: (ruta: string, ...args: []) => {
    if (String(ruta).endsWith("/tareas/vacia01.json")) {
      return JSON.stringify({ id: "vacia01", repo: "demo", estado: "integrada", base: "a".repeat(40), commitIntegrado: "a".repeat(40) });
    }
    return fs.readFileSync(ruta, ...args);
  } };
});

const borrar = (id: string) => POST(new Request("http://localhost/api/shady/tareas/" + id + "/borrar", { method: "POST" }),
  { params: Promise.resolve({ ruta: ["tareas", id, "borrar"] }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(pedirAShady).mockImplementation(async (ruta) => {
    if (ruta === "/estado") return Response.json({ version: 44, trabajando: true });
    if (ruta === "/tareas") return Response.json({ tareas: [
      { id: "activa1", repo: "demo", estado: "trabajando" },
      { id: "publicada", repo: "demo", estado: "integrada", urlPr: "https://github.com/demo/demo/pull/1" },
      { id: "pendiente", repo: "demo", estado: "integrada" },
      { id: "vacia01", repo: "demo", estado: "integrada" },
    ] });
    return Response.json({ ok: true });
  });
});

it.each(["publicada", "vacia01"])("permite borrar la conversación %s con otras tareas activas", async id => {
  expect((await borrar(id)).status).toBe(200);
  expect(pedirAShady).toHaveBeenCalledWith("/tareas/" + id + "/borrar", expect.objectContaining({ method: "POST" }));
  expect(reiniciarShady).not.toHaveBeenCalled();
});

it("la publicación de otra tarea del repo no permite perder una integración pendiente", async () => {
  expect((await borrar("pendiente")).status).toBe(409);
  expect(vi.mocked(pedirAShady).mock.calls.some(([, op]) => op.method === "POST")).toBe(false);
  expect(reiniciarShady).not.toHaveBeenCalled();
});

it("delega en la versión que conserva las integraciones pendientes", async () => {
  vi.mocked(pedirAShady).mockResolvedValueOnce(Response.json({ version: 49, trabajando: true }));
  expect((await borrar("pendiente")).status).toBe(200);
  expect(pedirAShady).toHaveBeenCalledTimes(2);
});
