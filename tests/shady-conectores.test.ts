import { describe, expect, it, vi } from "vitest";
import { agruparConectores } from "@/servicios/shady/conectores";
import { conectoresDeClaude, complementos } from "@/servicios/shady/complementos";
import { correr } from "@/lib/proceso";
import { POST } from "@/app/api/shady/complementos/conectar/route";

vi.mock("@/lib/proceso", async importar => ({ ...await importar<typeof import("@/lib/proceso")>(), correr: vi.fn() }));
vi.mock("@/servicios/shady/complementos", async importar => ({ ...await importar<typeof import("@/servicios/shady/complementos")>(), complementos: vi.fn() }));

const conectores = conectoresDeClaude([
  "claude.ai Google Docs: https://privado - ✓ Connected",
  "plugin:small-business:gmail: https://privado - ✔ Connected",
  "plugin:small-business:stripe: https://privado - ✗ Disconnected",
  "local: node privado - Pending approval",
].join("\n"));
const datos = { conectores, skills: [], parecidas: [] };
const id = "plugin:small-business:stripe";
function conectar(nombre: string, host = "localhost:3300") {
  return POST(new Request("http://" + host + "/api/shady/complementos/conectar", {
    method: "POST", headers: { host }, body: JSON.stringify({ accion: "conectar", de: "Claude Code", id: nombre }),
  }));
}

describe("Conectores de Plugins", () => {
  it("sólo muestra conexiones confirmadas, separa por categoría y conserva los identificadores para autorizar", () => {
    const { activos, pendientes } = agruparConectores(conectores, "");
    expect(activos.total).toBe(2);
    expect(activos.grupos.map(g => g.categoria)).toEqual(["documentos", "comunicacion"]);
    expect(pendientes.grupos.flatMap(g => g.elementos.map(c => c.conectado))).toEqual([false, null]);
    expect(agruparConectores(conectores, "STRIPE").pendientes.grupos[0]?.elementos[0]).toMatchObject({ id, titulo: "Stripe" });
    expect(JSON.stringify(conectores)).not.toContain("privado");
  });

  it("rechaza pedidos remotos, opciones de CLI y nombres ajenos al inventario", async () => {
    vi.mocked(complementos).mockResolvedValue(datos);
    expect((await conectar(id, "remoto.test")).ok).toBe(false);
    expect((await conectar("--help")).ok).toBe(false);
    expect((await conectar("otro")).status).toBe(404);
    expect((await conectar("claude.ai Google Docs")).ok).toBe(true);
    expect(correr).not.toHaveBeenCalled();
  });

  it("autoriza el identificador local y vuelve a consultar el estado sin exponer la salida del CLI", async () => {
    vi.mocked(complementos).mockResolvedValueOnce(datos).mockResolvedValueOnce({ ...datos, conectores: conectores.map(c => c.id === id ? { ...c, conectado: true } : c) });
    vi.mocked(correr).mockResolvedValue({ codigo: 0, stdout: "secreto", stderr: "" });
    const r = await (await conectar(id)).json();
    expect(correr).toHaveBeenCalledWith(expect.any(String), ["mcp", "login", id], expect.any(Object));
    expect(complementos).toHaveBeenLastCalledWith(true);
    expect(r.conectores[2].conectado).toBe(true);
    expect(JSON.stringify(r)).not.toContain("secreto");
  });

  it("un fallo de autorización mantiene la conexión pendiente", async () => {
    vi.mocked(complementos).mockResolvedValue(datos);
    vi.mocked(correr).mockRejectedValue(new Error("secreto"));
    expect(await (await conectar(id)).json()).toEqual({ autorizado: false, conectores });
  });
});
