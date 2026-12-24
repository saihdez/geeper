/** «De foto a 3D»: qué pedido sale en grande, su versión liviana y los intentos fallidos que ya no importan. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import type { TrabajoEstudio } from "@/components/estudio-comun";
import { FotoA3d, pedidosVisibles } from "@/components/foto-a-3d";

const d = vi.hoisted(() => ({ foto3d: [] as object[], liviano: [] as object[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), useSearchParams: () => ({ get: () => null }) }));
vi.mock("@/components/comun", async (original) => ({ ...(await original<typeof import("@/components/comun")>()), useSondeo: () => ({ datos: undefined, error: null, recargar: vi.fn() }) }));
vi.mock("@/components/use-negocios", () => ({ useNegocios: () => ({ lista: null, error: "sin lista" }) }));
vi.mock("@/components/estudio-comun", async (original) => ({ ...(await original<typeof import("@/components/estudio-comun")>()), useEstudio: (h: "foto3d" | "liviano") => ({ datos: { listo: { foto3d: { comfyui: true, porBajar: { objeto: 0 } } }, trabajos: d[h] }, error: null, recargar: vi.fn() }) }));
vi.mock("@/components/visor3d", () => ({ Visor3d: ({ src }: { src: string }) => `visor:${src}` }));

const trabajo = (id: string, mas: Partial<TrabajoEstudio> = {}): TrabajoEstudio => ({ id, estado: "hecho", etapa: "", progreso: 1, error: null, creado: "2026-12-24T12:00:00Z", origen: ["foto"], que: "Modelo 3D", medios: [], modo: "objeto", ...mas });
const liviana = (mas: Partial<TrabajoEstudio>) => trabajo("l", { modo: undefined, origen: ["m1"], que: "Versión liviana", ...mas });
const pintar = () => renderToStaticMarkup(createElement(FotoA3d, { pagina: "objeto" }));
beforeEach(() => Object.assign(d, { foto3d: [], liviano: [] }));

it("esconde los fallos de una foto que después salió bien, no los demás", () => {
  const fallo = (id: string, mas = {}) => trabajo(id, { estado: "fallido", ...mas });
  const lista = [liviana({ estado: "interrumpido" }), fallo("nuevo"), trabajo("bien", { medios: ["m1"] }), fallo("viejo"), fallo("otra", { origen: ["otra"] }), trabajo("no", { estado: "cancelado" })];
  expect(pedidosVisibles(lista).map((x) => x.id)).toEqual(["nuevo", "bien", "otra"]);
});

it("abre el último que salió; la liviana cortada se pide de nuevo ahí mismo y no es un pedido aparte", () => {
  d.foto3d = [liviana({ estado: "interrumpido" }), trabajo("a", { medios: ["m1"] })];
  const html = pintar();
  expect(html).toContain("visor:/api/biblioteca/m1");
  expect(html).toContain("Crear versión liviana");
  expect(html).not.toContain("Lo que hiciste");
});

it("con la liviana lista se elige entre las dos", () => {
  d.foto3d = [trabajo("a", { medios: ["m1"] })];
  d.liviano = [liviana({ medios: ["m2"] })];
  const html = pintar();
  expect(html).toMatch(/aria-pressed="true"[^>]*>Completa.*aria-pressed="false"[^>]*>Liviana/s);
  expect(html).not.toContain("Crear versión liviana");
});

it("lo que está en marcha va en grande con su avance, y lo que no salió se puede reintentar", () => {
  d.foto3d = [trabajo("a", { estado: "corriendo", etapa: "Generando", progreso: 0.4 }), trabajo("b", { medios: ["m1"], modo: "forma" })];
  expect(pintar()).toMatch(/Generando.*Cancelar.*Lo que hiciste.*En marcha/s);
  d.foto3d = [trabajo("a", { estado: "fallido", error: "sin memoria" })];
  expect(pintar()).toMatch(/sin memoria.*Volver a intentar/s);
});
