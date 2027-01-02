/**
 * Instala Tailscale de verdad, como lo hace «Conectar esta computadora». CAMBIA EL EQUIPO: sólo en las máquinas de GitHub,
 * al lanzar «Escritorio» a mano en una rama de trabajo. En Mac no: pide la contraseña en una ventana.
 */
import { describe, expect, it } from "vitest";
import { estadoTailscale, rutaTailscale } from "@/lib/tailscale";
import { instalar } from "@/servicios/pcs/conectar";

const { GITHUB_ACTIONS, GITHUB_EVENT_NAME, GITHUB_REF_NAME = "" } = process.env;
// Nunca en las ramas que publican una versión: si el sitio de Tailscale falla, el instalador tiene que salir igual.
const toca = GITHUB_ACTIONS === "true" && GITHUB_EVENT_NAME === "workflow_dispatch" && !GITHUB_REF_NAME.startsWith("integracion/") && process.platform !== "darwin";

describe.skipIf(!toca)("instalar Tailscale", () => {
  it("queda instalado, contesta y espera la cuenta", async () => {
    expect(rutaTailscale()).toBeNull();
    await instalar({ paso: "bajando", pct: 0, enlace: null, error: null });
    expect(rutaTailscale()).not.toBeNull();
    await expect.poll(async () => (await estadoTailscale()).responde, { timeout: 60_000, interval: 1000 }).toBe(true);
    expect((await estadoTailscale()).estado).toBe("sin-conectar");
  }, 10 * 60_000);
});
