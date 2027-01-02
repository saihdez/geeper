/** Con qué navegador se lee una página: Obscura para la marca, Chrome si importa cómo se ve. */
import { beforeEach, expect, it, vi } from "vitest";

const orden: string[] = [];
vi.mock("playwright-core", () => ({ chromium: { launch: async () => { orden.push("chrome"); throw new Error("no hay"); } } }));
vi.mock("@/lib/obscura", () => ({ obscuraListo: async () => { orden.push("obscura"); return false; }, abrirObscura: vi.fn() }));
vi.mock("@/lib/anuncios/marca", () => ({ asegurarPublica: async () => {}, leerMarca: async () => { throw new Error("modo simple"); } }));

import { leerMarcaWeb } from "@/lib/marca-web";

beforeEach(() => void (orden.length = 0));

it("la marca: Obscura primero", async () => {
  await expect(leerMarcaWeb("mitienda.com")).rejects.toThrow("modo simple");
  expect(orden).toEqual(["obscura", "chrome"]);
});

it("cómo se ve: Chrome primero", async () => {
  await expect(leerMarcaWeb("mitienda.com", { aspecto: true })).rejects.toThrow("modo simple");
  expect(orden[0]).toBe("chrome");
});
