import { describe, expect, it } from "vitest";
import { CATEGORIAS, listarBiblioteca, type ElementoBiblioteca } from "@/lib/biblioteca";
import { DESTINOS, destinoActual } from "@/lib/destinos";

const el = (categoria: ElementoBiblioteca["categoria"], fecha: string): ElementoBiblioteca => ({ clave: `${categoria}:${fecha}`, categoria, titulo: categoria, fecha, miniatura: null, abrir: "/" });

describe("Biblioteca", () => {
  it("junta todas las fuentes, de lo más nuevo a lo más viejo", async () => {
    const r = await listarBiblioteca({
      videos: async () => [el("videos", "2026-12-01T00:00:00Z")],
      avatares: async () => [el("avatares", "2026-12-10T00:00:00Z"), el("avatares", "2026-11-01T00:00:00Z")],
    });
    expect(r.elementos.map((e) => e.clave)).toEqual(["avatares:2026-12-10T00:00:00Z", "videos:2026-12-01T00:00:00Z", "avatares:2026-11-01T00:00:00Z"]);
    expect(r.fallaron).toEqual([]);
  });

  it("si una fuente falla, las demás se muestran y se dice cuál faltó", async () => {
    const r = await listarBiblioteca({ webs: async () => { throw new Error("disco"); }, juegos: async () => [el("juegos", "2026-12-01T00:00:00Z")] });
    expect(r.elementos).toHaveLength(1);
    expect(r.fallaron).toEqual(["webs"]);
  });

  it("cada categoría tiene a dónde ir a crear, y esa página existe en el menú o dentro de una sección", () => {
    for (const c of CATEGORIAS) expect(destinoActual(c.crear.ruta), c.id).not.toBeNull();
  });

  it("las secciones que van directo a crear se siguen marcando en sus otras páginas", () => {
    expect(destinoActual("/webs/abc")?.titulo).toBe("Webs");
    expect(destinoActual("/invitaciones/boda-ana")?.titulo).toBe("Invitaciones");
    expect(DESTINOS.find((d) => d.titulo === "Webs")?.ruta).toBe("/webs/nueva");
    // «Editar una foto» no se confunde con «Apps» (sin `seccion`, cada una con lo suyo).
    expect(destinoActual("/media/photocraft")?.titulo).toBe("Editar una foto");
  });
});
