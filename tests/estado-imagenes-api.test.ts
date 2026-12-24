import { expect, it, vi } from "vitest";
import { GET } from "@/app/api/estudio/route";

vi.mock("@/servicios/artcraft-motor/trabajos", () => ({}));
vi.mock("@/servicios/artcraft-motor/medios", () => ({
  leerMedio: async (token: string) => token === "falta" ? null : { clase: "image", quitado: token === "quitado" },
}));
vi.mock("@/servicios/estudio-imagenes", () => ({
  HERRAMIENTAS_IMAGEN: ["tablero"],
  trabajosDe: async () => [
    { id: "nuevo", estado: "corriendo", progreso: 0.5, medios: [] },
    { id: "pedido", estado: "hecho", progreso: 1, medios: ["foto", "quitado", "falta"] },
  ],
}));

const consultar = async (id: string) => (await GET(new Request("http://localhost/api/estudio?herramienta=tablero&estadoImagenes=" + id))).json();

it("cuenta sólo los archivos disponibles del pedido y no confunde un trabajo nuevo con el del plan", async () => {
  expect(await consultar("pedido")).toEqual({ estado: "hecho", cantidad: 1, progreso: 1 });
  expect(await consultar("")).toEqual({ estado: "corriendo", cantidad: 0, progreso: 0.5 });
  expect(await consultar("no-existe")).toEqual({ estado: "sinRegistro", cantidad: 0, progreso: 0 });
});
