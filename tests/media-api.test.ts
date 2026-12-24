import { beforeEach, expect, it, vi } from "vitest";

const v = vi.hoisted(() => ({ catalogo: null as object | null, informe: null as object | null, ingles: false }));
vi.mock("@/lib/catalogo-launcher", () => ({ catalogoLauncher: async () => v.catalogo }));
vi.mock("@/lib/novedades", () => ({ leerCache: async () => v.informe }));
vi.mock("@/lib/catalogos-idioma", () => ({
  contextoIdioma: async () => ({ frase: (t: string) => (v.ingles ? `EN ${t}` : t), mensaje: (_: string, clave: string) => (v.ingles && clave.endsWith(".accion") ? `EN ${clave}` : null) }),
}));
vi.mock("@/lib/avnac", async (original) => ({ ...(await original<object>()), estadoAvnac: async () => ({ instalada: "1.0.0", falta: null }) }));
vi.mock("@/lib/craft-web", async (original) => ({ ...(await original<object>()), versionWeb: async () => "0.1.0", versionesWeb: async () => ["0.1.0"], instalacionWeb: () => null }));
vi.mock("@/lib/craft-escritorio", async (original) => ({ ...(await original<object>()), versionEscritorio: async () => null, versionesEscritorio: async () => [] }));

import { GET } from "@/app/api/media/route";
import { APPS_CRAFT, repoDe } from "@/lib/craft-web";

interface Fila { app: string; accion: string; peso?: string; instalada: string | null; ultima: { version: string; fecha: string } | null; comprobado: string | null }
const pedir = async () => (await (await GET(new Request("http://localhost/api/media"))).json()) as Fila[];
const web = APPS_CRAFT.find((a) => !a.soloEscritorio)!;
const catalogo = (mas: object) => ({ comprobado: "2026-12-01", apps: [{ id: web.app, repo: repoDe(web).toUpperCase(), version: "9.0.0", fecha: "2026-12-02T10:00:00Z", url: "http://u", web: true, ...mas }] });

beforeEach(() => Object.assign(v, { catalogo: null, informe: null, ingles: false }));

it("Avnac y ArtCraft van después de la primera app Craft", async () => {
  const ids = (await pedir()).map((a) => a.app);
  expect(ids).toEqual([APPS_CRAFT[0]!.app, "avnac", "artcraft", ...APPS_CRAFT.slice(1).map((a) => a.app)]);
});

it("la última versión sale del catálogo si publica la versión web; si no, de las novedades", async () => {
  const ultima = async () => (await pedir()).find((a) => a.app === web.app)!.ultima;
  expect(await ultima()).toBeNull();
  v.informe = { novedades: [{ id: web.app, nuevas: [{ version: "8.0.0", fecha: "", url: "", notas: "" }] }] };
  expect((await ultima())?.version).toBe("8.0.0");
  v.catalogo = catalogo({});
  expect(await ultima()).toMatchObject({ version: "9.0.0", fecha: "2026-12-02" });
  v.catalogo = catalogo({ web: false });
  expect((await ultima())?.version).toBe("8.0.0");
});

it("en inglés traduce lo que tiene texto y deja el resto como viene", async () => {
  v.ingles = true;
  const avnac = (await pedir()).find((a) => a.app === "avnac")!;
  expect(avnac).toMatchObject({ accion: "EN avnac.accion", peso: "EN unos 20 MB", instalada: "1.0.0" });
});
