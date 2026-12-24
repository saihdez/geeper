import { expect, it, vi } from "vitest";
import { listarBiblioteca, videos, medios } from "@/servicios/biblioteca";

const prueba = (i: number) => ({ id: String(i), slug: String(i), creado: new Date(2025, 0, 1, 0, 0, i), nombre: String(i), negocioId: "sol", renders: [] });
vi.mock("@/lib/perfil-disco", () => ({ leerNegocios: () => ({ negocios: [{ id: "sol", nombre: "El Sol" }] }) }));
vi.mock("@/lib/db", () => ({
  db: {
    proyecto: { findMany: async ({ skip, take }: { skip: number; take: number }) => Array.from({ length: 501 }, (_, i) => prueba(500 - i)).slice(skip, skip + take) },
    trabajo: { findMany: async () => [{ id: "t", proyecto: { negocioId: "sol" } }] },
  },
}));
vi.mock("@/servicios/artcraft-motor/medios", async (original) => ({
  ...await original<typeof import("@/servicios/artcraft-motor/medios")>(),
  listarMedios: async () => Array.from({ length: 1001 }, (_, i) => ({ token: String(1000 - i), creado: prueba(1000 - i).creado.toISOString(), clase: "video", trabajo: "t" })),
}));

it("encuentra los dos extremos de 501 proyectos y 1001 medios de video por negocio", async () => {
  const { elementos, fallaron } = await listarBiblioteca({ videos, medios });
  expect(fallaron).toEqual([]);
  expect(elementos).toHaveLength(1502);
  for (const clave of ["videos:0", "videos:500", "medio:0", "medio:1000"]) {
    expect(elementos.find((x) => x.clave === clave)).toMatchObject({ categoria: "videos", negocio: "El Sol", negocioId: "sol" });
  }
});
