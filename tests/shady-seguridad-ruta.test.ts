import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/shady/[...ruta]/route";
import { pedirAShady, reiniciarShady } from "@/servicios/shady/cliente";
import { VERSION_SHADY } from "@/servicios/shady/texto";

vi.mock("@/servicios/shady/cliente", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/servicios/shady/cliente")>(),
  pedirAShady: vi.fn(),
  reiniciarShady: vi.fn(),
}));

const pedir = (f: typeof GET, method: string, ...ruta: string[]) =>
  f(new Request(`http://localhost/api/shady/${ruta.join("/")}`, { method, ...(method === "POST" ? { body: "{}" } : {}) }), { params: Promise.resolve({ ruta }) });

beforeEach(() => vi.clearAllMocks());

it("lo que usa la pantalla llega al servicio, y nada más", async () => {
  vi.mocked(pedirAShady).mockImplementation(async (ruta) => Response.json(ruta === "/estado" ? { version: VERSION_SHADY } : { ok: true }));
  expect((await pedir(GET, "GET", "seguridad")).status).toBe(200);
  expect((await pedir(POST, "POST", "seguridad", "mi-repo")).status).toBe(200);
  expect((await pedir(POST, "POST", "seguridad", "mi-repo", "decision")).status).toBe(200);
  expect(vi.mocked(pedirAShady).mock.calls.map(([r]) => r)).toEqual(expect.arrayContaining(["/seguridad", "/seguridad/mi-repo", "/seguridad/mi-repo/decision"]));
  expect((await pedir(GET, "GET", "seguridad", "mi-repo", "otra")).status).toBe(404);
});

it("con un servicio de antes que está trabajando, dice que falta actualizarlo y no lo corta", async () => {
  vi.mocked(pedirAShady).mockImplementation(async (ruta) => ruta === "/estado"
    ? Response.json({ version: VERSION_SHADY - 1, trabajando: true }) : Response.json({ error: "No existe." }, { status: 404 }));
  const r = await pedir(GET, "GET", "seguridad");
  expect(r.status).toBe(409);
  expect((await r.json()).error).toContain("se tiene que actualizar");
  expect(reiniciarShady).not.toHaveBeenCalled();
});
