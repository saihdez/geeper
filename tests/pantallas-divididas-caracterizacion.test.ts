/** Fija lo que pintan y piden Tu teléfono, las tareas y la lista de webs, partir de otra web, Tu foto en video y el recuadro de tareas. */
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import es from "@/i18n/mensajes-es";
import { pintados, pulsar } from "./ayudas/elementos";
import { empezarPintada, esperar, olvidarEstado } from "./ayudas/estado";

vi.hoisted(() => { process.env.TZ = "UTC"; });
const e = vi.hoisted(() => ({ datos: {} as Record<string, unknown>, error: null as string | null, params: "", postJson: vi.fn(), pedir: vi.fn(), recargar: vi.fn(), push: vi.fn(), encargarWeb: vi.fn() }));
vi.mock("react/jsx-runtime", async (o) => (await import("./ayudas/elementos")).anotarJsx(await o<object>()));
vi.mock("react/jsx-dev-runtime", async (o) => (await import("./ayudas/elementos")).anotarJsx(await o<object>()));
vi.mock("react", async (o) => ({ ...(await o<object>()), useState: (await import("./ayudas/estado")).useStateGuardado }));
vi.mock("next-intl", async (o) => {
  const real = await o<typeof import("next-intl")>();
  return {
    ...real, useLocale: () => "es", useMessages: () => es, useFormatter: () => ({ dateTime: (d: Date) => d.toISOString() }),
    useTranslations: (namespace?: string) => real.createTranslator({ locale: "es", messages: es, namespace: namespace as never }),
  };
});
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: e.push }), useSearchParams: () => new URLSearchParams(e.params) }));
vi.mock("@/components/comun", async (o) => ({
  ...(await o<object>()), postJson: e.postJson, pedir: e.pedir,
  useSondeo: (url: string) => ({ datos: e.datos[url], error: e.error, recargar: e.recargar }),
}));
vi.mock("@/components/avisar-afuera", () => ({ OfrecerAviso: () => "[ofrecer aviso]" }));
vi.mock("@/components/dialogo-opinion", () => ({ AvisarFallo: () => "[avisar fallo]" }));
vi.mock("@/components/borrador-idea", () => ({ useBorradorIdea: () => ({ aviso: "[borrador]", quitar: vi.fn() }) }));
vi.mock("@/components/partir-de-web", () => ({ PartirDeOtraWeb: (p: { enlace: string }) => `[partir de ${p.enlace}]` }));
vi.mock("@/components/tareas-web", async (o) => ({ ...(await o<object>()), encargarWeb: e.encargarWeb }));
vi.mock("@/components/elementos", () => ({ ElegirElementos: (p: { tipos: string[]; valor: string[] }) => `[elementos ${p.tipos} ${p.valor}]` }));
vi.mock("@/components/use-productos", () => ({
  useProductos: () => ({ error: null, productos: [{ id: "delfin", nombre: "Delfín" }, { id: "booka", nombre: "Booka" }, { id: "farol", nombre: "Farol", destino: "https://farol.cr" }] }),
}));
vi.mock("@/components/estudio-comun", async (o) => ({
  ...(await o<object>()), useEstudio: () => ({ datos: { listo: true } }), AvisoModelos: () => "[modelos]",
  ElegirImagen: (p: { titulo: string; elegidas: string[] }) => `[elegir ${p.titulo}: ${p.elegidas}]`,
}));
const { Telefono } = await import("@/components/telefono");
const { TareasWeb } = await import("@/components/tareas-web");
const { PuntoDePartida } = await import("@/components/base-web");
const { PaginaFotoVideo } = await import("@/components/foto-video");
const { VistaSites } = await import("@/components/shady-sites");
const { TrabajosFlotantes } = await import("@/components/trabajos-flotantes");

vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-28T12:00:00Z") });
afterAll(() => vi.useRealTimers());
beforeEach(() => {
  vi.resetAllMocks();
  olvidarEstado();
  Object.assign(e, { datos: {}, error: null, params: "" });
});

const pintar = <P extends object>(c: ComponentType<P>, props = {} as P) => {
  empezarPintada();
  pintados.length = 0;
  return renderToStaticMarkup(createElement(c, props));
};
const campo = (cual: (p: Record<string, unknown>) => boolean) => pintados.findLast((p) => ["input", "textarea", "select"].includes(p.tipo) && cual(p.props))!.props;
const escribir = (cual: (p: Record<string, unknown>) => boolean, target: object) => (campo(cual).onChange as (x: unknown) => void)({ target });
const enviar = async () => { (pintados.findLast((p) => p.tipo === "form")!.props.onSubmit as (x: unknown) => void)({ preventDefault: vi.fn() }); await esperar(); };

describe("Tu teléfono", () => {
  const t = es.ajustes.telefono;
  const base = { sePuede: true, listo: true, avisos: true, instalacion: null, porCable: null, fija: false, conectados: [] as object[] };
  const uno = { id: "t1", nombre: "", visto: "2026-12-28T11:59:50Z" };
  const poner = (mas: object) => { e.datos["/api/telefono"] = { ...base, ...mas }; };

  it("pinta cada estado", () => {
    expect(pintar(Telefono)).toMatchSnapshot("cargando");
    e.error = "sin conexión";
    expect(pintar(Telefono)).toMatchSnapshot("error");
    e.error = null;
    for (const [nombre, mas] of Object.entries({
      "otro sistema": { sePuede: false, listo: false }, "sin instalar": { listo: false }, bajando: { listo: false, instalacion: { paso: "bajando", pct: 40 } },
      "falló la instalación": { listo: false, instalacion: { paso: "bajando", pct: 40, error: "Sin internet" } }, "sin teléfonos": {},
      "con teléfonos y cable": { fija: true, avisos: false, porCable: { nombre: "Pixel" }, conectados: [uno, { id: "t2", nombre: "Mi iPhone", visto: "2026-12-28T10:00:00Z" }] },
    })) { poner(mas); expect(pintar(Telefono)).toMatchSnapshot(nombre); }
  });

  it("conecta, prueba, fija la dirección, quita y avisa", async () => {
    poner({ conectados: [uno] });
    pintar(Telefono);
    e.postJson.mockResolvedValueOnce({ fija: false, codigo: "1234", direcciones: ["http://a"], qr: "data:x", comprobacion: "AB", vence: "2026-12-28T12:05:00Z" });
    pulsar(t.conectarOtro); await esperar();
    expect(pintar(Telefono)).toMatchSnapshot("esperando");
    poner({ conectados: [uno, { ...uno, id: "t2" }] });
    expect(pintar(Telefono)).toContain(t.conectado);
    for (const [respuesta, dice] of [[true, t.prueba.si], [false, t.prueba.no], [null, t.prueba.nadie]] as const) {
      e.postJson.mockResolvedValueOnce({ respuesta });
      pulsar(t.probar); await esperar();
      expect(pintar(Telefono)).toContain(dice);
    }
    e.postJson.mockResolvedValueOnce({ permiso: "https://permiso.test" });
    pulsar(t.fijar.boton); await esperar();
    expect(pintar(Telefono)).toContain("https://permiso.test");
    e.postJson.mockRejectedValueOnce(new Error("no se pudo"));
    pulsar(t.quitar); await esperar();
    expect(pintar(Telefono)).toContain("no se pudo");
    escribir((p) => p.type === "checkbox", { checked: false }); await esperar();
    expect(e.postJson.mock.calls.map((c) => c[1])).toEqual([{ accion: "conectar" }, ...Array(3).fill({ accion: "probar" }), { accion: "fijar" }, { accion: "quitar", id: "t2" }, { accion: "avisos", activos: false }]);
  });

  it("instala", async () => {
    poner({ listo: false });
    pintar(Telefono);
    pulsar(t.instalar); await esperar();
    expect(e.postJson).toHaveBeenCalledWith("/api/telefono", { accion: "instalar" });
  });
});

describe("tareas de webs", () => {
  const url = "/api/webs/replicar?tareas=1";
  const base = { negocioId: null, actualizado: 0, leidas: 0, encontradas: 0, omitidas: 0, destino: "editor" };
  const tareas = [
    { ...base, tarea: "a", nombre: "Leyendo", encontradas: 9, leidas: 3, omitidas: 1, marca: "Café" }, { ...base, tarea: "b", nombre: "Empieza" }, { ...base, tarea: "c", nombre: "Repo", etapa: "redactar" },
    { ...base, tarea: "d", nombre: "Leída", encontradas: 4, leidas: 4 }, { ...base, tarea: "e", nombre: "Falló", fallo: "No abre" }, { ...base, tarea: "f", nombre: "Cortada", fallo: "x", interrumpida: true },
    { ...base, tarea: "g", nombre: "Lista", id: "w1", destino: "ajustes", resumen: { repo: "mi-repo", commit: "abc", ia: true, fuentes: ["README.md"] } },
    { ...base, tarea: "h", nombre: "Plantilla", id: "w2", destino: "plantillas", resumen: { repo: "otro", commit: "def", ia: false, fuentes: [] } },
  ];
  it("pinta cada una y permite ocultarla", async () => {
    expect(pintar(TareasWeb)).toBe("");
    e.datos[url] = { tareas };
    expect(pintar(TareasWeb)).toMatchSnapshot("suelta");
    expect(pintar(TareasWeb, { alTerminar: async () => undefined })).toMatchSnapshot("dentro de Webs");
    e.pedir.mockRejectedValueOnce(new Error("sigue en uso"));
    pulsar(es.shadySites.fondo.ocultar); await esperar();
    expect(e.pedir).toHaveBeenCalledWith("/api/webs/replicar?tarea=h", { method: "DELETE" });
    expect(pintar(TareasWeb)).toContain("sigue en uso");
  });
});

const webs = [
  { id: "w-000001", nombre: "Café", libre: true, actualizada: "2026-12-20T10:00:00Z", cobertura: { leidas: 3, encontradas: 5, omitidas: 1 } },
  { id: "w-000002", nombre: "Tienda", libre: false, actualizada: "2026-12-21T10:00:00Z" },
  { id: "w-000003", nombre: "Tienda", libre: false, actualizada: "2026-12-21T10:00:00Z" },
];

describe("partir de otra web", () => {
  const elegir = vi.fn();
  const props = (id: string) => ({ webs, ocupado: false, seleccion: [id, elegir] as [string, (id: string) => void], children: "[desde cero]" });
  const nombre = (p: Record<string, unknown>) => p.maxLength === 80;
  it("copia con otro nombre", async () => {
    expect(pintar(PuntoDePartida, props(""))).toMatchSnapshot("sin elegir");
    expect(pintar(PuntoDePartida, props("w-000002"))).toMatchSnapshot("copia");
    escribir(nombre, { value: " Otra " });
    pintar(PuntoDePartida, props("w-000002"));
    e.encargarWeb.mockRejectedValueOnce(new Error("sin espacio"));
    await enviar();
    expect(pintar(PuntoDePartida, props("w-000002"))).toContain("sin espacio");
    await enviar();
    expect(e.encargarWeb.mock.calls).toEqual(Array(2).fill(["/api/webs?fondo=ajustes", { baseId: "w-000002", nombre: "Otra" }]));
    expect(elegir).toHaveBeenLastCalledWith("");
  });
  it("con un repo, primero lo busca", async () => {
    pintar(PuntoDePartida, props("w-000001"));
    pulsar(es.shadySites.repo.usar);
    expect(pintar(PuntoDePartida, props("w-000001"))).toMatchSnapshot("buscando repos");
    await enviar();
    expect(e.encargarWeb).not.toHaveBeenCalled();
  });
});

describe("Tu foto en video", () => {
  const foto = `m_${"a".repeat(32)}`;
  it.each(["producto", "persona", "giro", "transicion"])("pinta: %s", (modo) => {
    e.params = `modo=${modo}&foto=${foto}`;
    expect(pintar(PaginaFotoVideo)).toMatchSnapshot();
  });
  it("sin foto no deja crear; con ella envía lo del modo y, si falla, lo dice", async () => {
    expect(pintar(PaginaFotoVideo)).toMatchSnapshot("sin foto");
    olvidarEstado();
    e.params = `modo=producto&foto=${foto}`;
    pintar(PaginaFotoVideo);
    escribir((p) => p.id === "foto-video-texto", { value: "Taza azul" });
    escribir((p) => p.id === "foto-video-musica", { value: "" });
    expect(pintar(PaginaFotoVideo)).toMatchSnapshot("sin música");
    e.postJson.mockRejectedValueOnce(new Error("sin turno"));
    await enviar();
    expect(pintar(PaginaFotoVideo)).toContain("sin turno");
    e.postJson.mockResolvedValueOnce({ id: "p9" });
    await enviar();
    expect(e.postJson.mock.lastCall).toEqual(["/api/foto-video", { modo: "producto", fotos: [foto], texto: "Taza azul", formato: "9:16", animo: undefined, lugar: "estudio" }]);
    expect(e.push).toHaveBeenCalledWith("/proyectos/p9");
  });
});

describe("Páginas web de ShadyAI", () => {
  const t = es.shadySites;
  const ver = () => pintar(VistaSites, { ir: () => undefined });
  const describir = (value: string) => { escribir((p) => p.id === "sites-describe", { value }); return ver(); };
  it("pinta la lista, busca y manda a la papelera", async () => {
    e.datos["/api/webs"] = { webs: [] };
    expect(ver()).toMatchSnapshot("vacía");
    e.datos["/api/webs"] = { webs };
    expect(ver()).toMatchSnapshot("con webs");
    escribir((p) => p.type === "search", { value: "café" });
    expect(ver()).not.toContain("Vista de Tienda");
    escribir((p) => p.type === "search", { value: "zzz" });
    expect(ver()).toContain(t.sinResultados);
    pulsar(t.verTodas);
    ver();
    pulsar(t.eliminar);
    expect(ver()).toMatchSnapshot("confirmar");
    e.pedir.mockRejectedValueOnce(new Error("está en uso"));
    pulsar(t.papelera); await esperar();
    expect(ver()).toContain("está en uso");
    pulsar(t.papelera); await esperar();
    expect(e.pedir).toHaveBeenLastCalledWith("/api/webs/w-000003", { method: "DELETE" });
    expect(e.recargar).toHaveBeenCalledTimes(1);
    expect(ver()).toMatchSnapshot("eliminada");
  });
  it("de lo escrito decide si es una descripción o un enlace", async () => {
    ver();
    expect(describir("https://farol.cr/")).toMatchSnapshot("enlace");
    expect(describir("Una web como https://farol.cr/ para mi café")).toMatchSnapshot("texto con enlace");
    pulsar(t.usarEnlace);
    expect(ver()).toContain("[partir de https://farol.cr/]");
    expect(describir("x".repeat(401))).toMatchSnapshot("muy largo");
    await enviar();
    expect(e.encargarWeb).not.toHaveBeenCalled();
    describir("Un café de barrio");
    e.encargarWeb.mockRejectedValueOnce(new Error("sin cupo"));
    await enviar();
    expect(ver()).toContain("sin cupo");
    await enviar();
    expect(e.encargarWeb.mock.lastCall).toMatchSnapshot("pedido");
    ver();
    // El primero es el de «Partir de una web pública»; el otro, la idea.
    (pintados.find((p) => p.tipo === "button" && p.props.children === "Farol")!.props.onClick as () => void)();
    expect(ver()).toContain("[partir de https://farol.cr/]");
  });
});

describe("recuadro de tareas", () => {
  const url = "/api/trabajos/activos";
  const tarea = (estado: string, mas = {}) => ({ id: estado, tipo: "accion.crear", motor: "mpt", estado, etapa: "", progreso: 0.4, error: null, iniciado: "2026-12-28T11:58:00Z", proyecto: null, soloAMano: false, ...mas });
  const ver = (trabajos: object[], webs?: object[], workerVivo = true) => { e.datos[url] = { ahora: Date.now(), workerVivo, trabajos, webs }; return pintar(TrabajosFlotantes); };
  const lista = { tarea: "1", nombre: "Café", id: "w1", error: false };
  const casos: [string, object[], object[]?, boolean?][] = [
    ["en marcha", [tarea("corriendo"), tarea("pendiente"), tarea("pausado")], [lista], false],
    ["pausadas", [tarea("pausado"), tarea("fallido", { error: "x", proyecto: { id: "p", nombre: "Mi video" } })]],
    ["por reintentar", [tarea("hecho"), tarea("fallido", { proyecto: { id: "p", nombre: "Mi video" } })]],
    ["terminadas", [tarea("hecho"), tarea("cancelado")].slice(0, 1)],
    ["webs en marcha", [tarea("hecho")], [{ ...lista, id: undefined }, lista]],
    ["webs por revisar", [], [{ ...lista, id: undefined, error: true }, lista]],
    ["webs listas", [], [lista, { ...lista, tarea: "2" }, { ...lista, tarea: "3" }, { ...lista, tarea: "4" }]],
  ];
  it.each(casos)("abierto y achicado: %s", (_, trabajos, webs, vivo) => {
    expect(ver(trabajos, webs, vivo)).toMatchSnapshot("abierto");
    pulsar(es.flotantes.achicar);
    expect(ver(trabajos, webs, vivo)).toMatchSnapshot("achicado");
  });
  it("sin nada no se ve, y ocultar la última lo cierra", () => {
    expect(ver([])).toBe("");
    ver([tarea("fallido")]);
    pulsar(es.flotantes.ocultar);
    expect(ver([tarea("fallido")])).toBe("");
  });
  it("si una acción falla, lo dice", async () => {
    ver([tarea("corriendo")]);
    e.postJson.mockRejectedValueOnce(new Error("no responde"));
    pulsar(es.trabajos.pausar); await esperar();
    expect(ver([tarea("corriendo")])).toContain("no responde");
    expect(e.postJson).toHaveBeenCalledWith("/api/trabajos/corriendo", { accion: "pausar" });
  });
});
