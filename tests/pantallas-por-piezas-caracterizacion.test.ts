/** Fija lo que pintan y piden el editor de una web, el chat de un programa, los efectos de sonido, publicar, Imágenes, Seguridad y tus escenas 3D. */
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import es from "@/i18n/mensajes-es";
import { TIPOS_SECCION } from "@/lib/webs/esquema";
import { pintados, pulsar } from "./ayudas/elementos";
import { empezarPintada, esperar, olvidarEstado } from "./ayudas/estado";

vi.hoisted(() => { process.env.TZ = "UTC"; });
type Props = Record<string, unknown>;
const e = vi.hoisted(() => ({
  datos: {} as Record<string, unknown>, error: null as string | null, params: "", vista: null as number | null,
  dobles: {} as Record<string, Record<string, unknown>>, postJson: vi.fn(), pedir: vi.fn(), recargar: vi.fn(),
  /** Un componente que sólo dice que está y guarda sus propiedades, para llamarlas. */
  doble: (nombre: string) => (p: Record<string, unknown>) => { e.dobles[nombre] = p; return `[${nombre}]`; },
}));
vi.mock("react/jsx-runtime", async (o) => (await import("./ayudas/elementos")).anotarJsx(await o<object>()));
vi.mock("react/jsx-dev-runtime", async (o) => (await import("./ayudas/elementos")).anotarJsx(await o<object>()));
vi.mock("react", async (o) => {
  const { useStateGuardado } = await import("./ayudas/estado");
  return { ...(await o<object>()), useState: useStateGuardado, useRef: (current: unknown) => useStateGuardado({ current })[0] };
});
vi.mock("react-dom", async (o) => ({ ...(await o<object>()), createPortal: (hijos: unknown) => hijos }));
vi.mock("next-intl", async (o) => {
  const real = await o<typeof import("next-intl")>();
  return {
    ...real, useLocale: () => "es", useMessages: () => es, useNow: () => new Date(), useFormatter: () => ({ dateTime: (d: Date) => d.toISOString(), number: String, relativeTime: () => "hace poco" }),
    useTranslations: (namespace?: string) => real.createTranslator({ locale: "es", messages: es, namespace: namespace as never }),
  };
});
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(e.params) }));
vi.mock("@/components/comun", async (o) => ({
  ...(await o<object>()), postJson: e.postJson, pedir: e.pedir,
  useSondeo: (url: string) => ({ datos: e.datos[url], error: e.error, recargar: e.recargar }),
}));
vi.mock("@/components/ventanas", async (o) => {
  const todas = ({ items }: { items: (false | { titulo: string; contenido: unknown })[] }) => items.map((x, i) => x && createElement("section", { key: i }, x.titulo, x.contenido as never));
  return { ...(await o<object>()), GrupoVentanas: todas, Secciones: todas };
});
vi.mock("@/components/buscar-libre", () => ({ BuscarLibre: e.doble("buscar libre"), archivoLibre: async () => new File(["<svg/>"], "libre.svg", { type: "image/svg+xml" }) }));
vi.mock("@/components/selector-modelo", () => ({ SelectorModelo: e.doble("modelo") }));
vi.mock("@/components/shady-voz", () => ({ ConversarPorVoz: e.doble("voz") }));
vi.mock("@/components/panel-app", () => ({ usePanelApp: () => ({ chat: {}, botones: {} }), cambiarPanelApp: vi.fn() }));
vi.mock("@/components/abrir-apps", async (o) => ({ ...(await o<object>()), usePantallaCompleta: () => undefined, enEstaComputadora: () => true, dondeAbrir: () => "aqui", useVistaLista: () => e.vista }));
vi.mock("@/components/editar-en-blender", () => ({ EditarEnBlender: e.doble("blender") }));
vi.mock("@/components/de-negocio", async (o) => ({ ...(await o<object>()), useDeNegocio: (visibles: unknown) => ({ visibles, barra: null, vacio: null }) }));
vi.mock("@/components/ver-en-biblioteca", () => ({ VerEnBiblioteca: () => null }));

const { VistaWeb } = await import("@/components/webs");
const { ChatPrograma } = await import("@/components/chat-programa");
const { PanelEfectosSonido } = await import("@/components/panel-efectos-sonido");
const { VistaImagenes } = await import("@/components/shady-imagenes");
const { VistaSeguridad } = await import("@/components/shady-seguridad");
const { PanelPublicar } = await import("@/components/panel-publicar");
const { PaginaEscenas3d } = await import("@/components/escenas-3d");

vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-28T12:00:00Z") });
vi.stubGlobal("confirm", () => true);
afterAll(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("window", undefined);
  olvidarEstado();
  Object.assign(e, { datos: {}, error: null, params: "", vista: null, dobles: {} });
});

const pintar = <P extends object>(c: ComponentType<P>, props = {} as P) => {
  empezarPintada();
  pintados.length = 0;
  return renderToStaticMarkup(createElement(c, props));
};
const campos = () => pintados.filter((p) => ["input", "textarea", "select"].includes(p.tipo)).map((p) => p.props);
const escribir = (p: Props, target: object) => (p.onChange as (x: unknown) => void)({ target });
const enviar = async () => { (pintados.findLast((p) => p.tipo === "form")!.props.onSubmit as (x: unknown) => void)({ preventDefault: vi.fn() }); await esperar(); };

/** Sólo el trozo que interesa de una página larga. */
const trozo = (html: string, desde: string, hasta: string) => { const i = html.indexOf(desde); expect(i).toBeGreaterThan(-1); return html.slice(i, html.indexOf(hasta, i)); };

describe("editar una sección de una web", () => {
  const t = es.invitaciones.webSeccion;
  const item = { titulo: "Uno", texto: "Texto", precio: "₡100", puntos: ["a", " "], imagen: "foto.webp" };
  const poner = (tipo: string, datos: object = {}) => {
    vi.stubGlobal("window", { innerHeight: 900 });
    e.datos["/api/webs/w1"] = { deshacer: true, web: { id: "w1", nombre: "Café", elegido: true, libre: false, estilo: { tema: "limpio", movimiento: "suave" }, negocio: {}, secciones: [{ id: "s1", tipo, variante: "a", fondo: "base", borrador: true, datos: { titulo: "Título", items: [item, { titulo: "", texto: "" }], ...datos } }] } };
  };
  const ver = () => trozo(pintar(VistaWeb, { id: "w1" }), 'id="edita-s1"', "</section>");
  const mandado = () => JSON.parse((e.pedir.mock.lastCall![1] as { body: string }).body) as unknown;

  it.each(TIPOS_SECCION)("cerrada y con sus campos: %s", async (tipo) => {
    poner(tipo);
    expect(ver()).toMatchSnapshot("cerrada");
    pulsar(t.cambiarTexto);
    expect(ver()).toMatchSnapshot("editando");
    for (const i of campos().keys()) if (campos()[i]!.type !== "file") { escribir(campos()[i]!, { value: "Nuevo" }); ver(); }
    await enviar();
    expect(mandado()).toMatchSnapshot("guardado");
  });

  it("quita y suma puntos", () => {
    poner("beneficios");
    ver(); pulsar(t.cambiarTexto); ver();
    pulsar(t.agregarPunto);
    expect(ver()).toMatchSnapshot("uno más");
  });

  it("la portada lleva dibujo o foto, y si no sube lo dice", async () => {
    poner("portada");
    ver(); pulsar(t.ponerDibujo);
    expect(ver()).toMatchSnapshot("dibujos");
    e.pedir.mockResolvedValue({ data: [{ name: "n.webp" }] });
    const elegir = e.dobles["buscar libre"]!.elegir as (m: object) => Promise<void>;
    await elegir({ id: "1" });
    expect(e.pedir.mock.calls[0]![0]).toBe("/api/webs/w1/medios");
    expect(mandado()).toEqual({ accion: "foto", seccion: "s1", imagen: "n.webp" });
    poner("portada", { imagenes: ["a.webp"] });
    expect(ver()).toMatchSnapshot("con foto");
    pulsar(t.quitarFoto); await esperar();
    expect(mandado()).toEqual({ accion: "foto", seccion: "s1", imagen: null });
    e.pedir.mockRejectedValue(new Error("sin espacio"));
    escribir(campos().find((c) => c.type === "file")!, { files: [new File(["<svg/>"], "x.svg", { type: "image/svg+xml" })], value: "" });
    await vi.waitFor(() => expect(ver()).toContain("sin espacio"));
  });
});

describe("chat de un programa", () => {
  const t = es.shady.chatPrograma;
  const url = "/api/programa-chat/blender";
  const base = { nombre: "Blender", instalada: "5.2", instalacion: null, abierto: true, vista: 9000, claude: true, carpeta: "Videos", notas: ["Usa metros"], pedidos: ["Haz un cubo"] };
  const poner = (mas: object = {}) => { e.params = "app=blender"; e.datos[url] = { ...base, ...mas }; };
  const ver = () => pintar(ChatPrograma);
  const voz = () => e.dobles.voz!.decir as (dicho: string, avisar: (x: string) => void) => Promise<string | null>;
  /** La respuesta partida en trozos que cortan las líneas por la mitad. */
  const responder = (eventos: object[], cola = "") => {
    const todo = new TextEncoder().encode(eventos.map((x) => `${JSON.stringify(x)}\n`).join("") + cola);
    const trozos = Array.from({ length: Math.ceil(todo.length / 17) }, (_, i) => todo.slice(i * 17, i * 17 + 17));
    const llamar = vi.fn(async () => new Response(new ReadableStream({ start(c) { trozos.forEach((x) => c.enqueue(x)); c.close(); } })));
    vi.stubGlobal("fetch", llamar);
    return llamar;
  };

  it("pinta cada estado", () => {
    expect(ver()).toMatchSnapshot("sin elegir");
    e.params = "app=blender";
    expect(ver()).toMatchSnapshot("cargando");
    for (const [nombre, mas, vista] of [
      ["sin instalar", { instalada: null, abierto: false }], ["bajando", { instalada: null, abierto: false, instalacion: { fase: "descargando", progreso: 0.3, detalle: "Bajando" } }],
      ["cerrado", { abierto: false }], ["en su ventana", { vista: null, notas: [], pedidos: [] }], ["abriendo", { claude: false }], ["dentro", {}, 9000],
    ] as [string, object, number?][]) { olvidarEstado(); e.vista = vista ?? null; poner(mas); expect(ver()).toMatchSnapshot(nombre); }
    e.error = "sin conexión";
    expect(ver()).toContain("sin conexión");
  });

  it("cada suceso de la respuesta hace lo suyo", async () => {
    e.vista = 9000;
    poner(); ver();
    const llamar = responder([
      { tipo: "modo", modo: "ensenar" }, { tipo: "senal", marcas: [{ n: 1, texto: "Aquí", x: 0.5, y: 0.9, ancho: 0.1, alto: 0.1 }] }, { tipo: "desconocido" }, { tipo: "herramienta", texto: "mcp__programa__mover_el_cubo" },
      { tipo: "toque", x: 0.2, y: 0.3 }, { tipo: "permiso", texto: "Borrar el cubo. ", riesgo: "borra" }, { tipo: "cedido" }, { tipo: "aviso", texto: "Ojo" },
      { tipo: "comprobado", requisitos: [{ que: "Hay un cubo", estado: "cumplido", foto: "data:x" }] }, { tipo: "texto", texto: "Listo" }, { tipo: "fin", texto: "Listo" },
    ], '{"tipo":"texto","texto":"cortado"');
    const avisar = vi.fn();
    expect(await voz()("Haz un cubo", avisar)).toBe("Listo");
    expect(avisar.mock.calls).toMatchSnapshot("en voz alta");
    expect(ver()).toMatchSnapshot("respuesta");
    const pedido = () => JSON.parse((llamar.mock.lastCall as unknown as [string, { body: string }])[1].body) as Props;
    expect(pedido()).toMatchObject({ accion: "pedir", texto: "Haz un cubo", nueva: true, antes: "hacer", voz: true });
    pulsar(t.queSigue); await vi.waitFor(() => expect(llamar).toHaveBeenCalledTimes(2)); await esperar();
    expect(pedido()).toMatchObject({ texto: t.queSigue, nueva: false, antes: "ensenar", modo: "ensenar", voz: false });
  });

  it("mientras espera el «sí» lo muestra, y manda lo que se decide", async () => {
    poner(); ver();
    let mandar!: ReadableStreamDefaultController;
    vi.stubGlobal("fetch", async () => new Response(new ReadableStream({ start(c) { mandar = c; } })));
    e.pedir.mockResolvedValue({});
    const termina = voz()("Bórralo", vi.fn());
    await esperar();
    const linea = async (x: object) => { mandar.enqueue(new TextEncoder().encode(`${JSON.stringify(x)}\n`)); await esperar(); };
    await linea({ tipo: "permiso", texto: "Borrar", riesgo: "borra", escribe: "rm" });
    await linea({ tipo: "toque", x: 0.2, y: 0.3 });
    e.vista = 9000;
    expect(ver()).toMatchSnapshot("permiso");
    pulsar(t.permisoSi); await esperar();
    expect(JSON.parse((e.pedir.mock.lastCall![1] as { body: string }).body)).toEqual({ accion: "permiso", si: true });
    expect(ver()).not.toContain("alertdialog");
    await linea({ tipo: "permiso", texto: "Borrar", riesgo: "borra" });
    await linea({ tipo: "permiso-cerrado" });
    expect(ver()).not.toContain("alertdialog");
    mandar.close();
    expect(await termina).toBe("");
  });

  it("devuelve lo último dicho, y nada si falló", async () => {
    poner(); ver();
    responder([{ tipo: "directo", hecho: "anotado" }, { tipo: "fin", texto: "Otra cosa" }]);
    expect(await voz()("Anota", vi.fn())).toBe("Otra cosa");
    expect(e.recargar).toHaveBeenCalled();
    ver();
    responder([{ tipo: "error", texto: "Se cayó" }, { tipo: "fin", texto: "Fin" }]);
    expect(await voz()("Otra", vi.fn())).toBeNull();
    ver();
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ error: "Ocupado" }), { status: 409 }));
    expect(await voz()("Otra", vi.fn())).toBeNull();
    expect(ver()).toMatchSnapshot("conversación");
  });
});

describe("efectos de sonido", () => {
  const t = es.paneles.efectosSonido;
  const datos = {
    instalado: true, grupos: { transicion: "Cambios", fondo: "De fondo" }, presets: [{ id: "p1", nombre: "Puerta" }], biblioteca: [{ id: "b1", nombre: "Campana", segundos: 2, muestra: "b.mp3" }],
    libres: [{ id: "l1", nombre: "Paso rápido", grupo: "transicion", segundos: 1, muestra: "l1.mp3" }, { id: "l2", nombre: "Lluvia", grupo: "fondo", segundos: 20, muestra: "l2.mp3" }],
  };
  const props = { proyectoId: "p", escenas: [{ numero: 1, inicio: 0 }, { numero: 2, inicio: 4 }], total: 10, comercial: false, ocupado: false, alCambiar: vi.fn() };
  const ver = (mas: Partial<typeof props> = {}) => pintar(PanelEfectosSonido, { ...props, ...mas });
  const elegir = (id: string, value: string) => { escribir(campos().find((c) => c.id === id || c["aria-label"] === id)!, { value }); return ver(); };
  const agregar = async (boton = t.agregar) => { ver(); e.postJson.mockResolvedValueOnce({ listo: true, efecto: "Uno" }); pulsar(boton); await esperar(); return e.postJson.mock.lastCall![1] as unknown; };

  it("pinta según lo que hay", () => {
    expect(ver()).toMatchSnapshot("cargando");
    e.datos["/api/efectos"] = { instalado: false, grupos: {}, presets: [], biblioteca: [], libres: [] };
    expect(ver()).toBe("");
    e.datos["/api/efectos"] = datos;
    expect(ver()).toMatchSnapshot("con sonidos");
    expect(ver({ ocupado: true })).toMatchSnapshot("ocupado");
  });

  it("cada tipo de sonido se agrega en su momento", async () => {
    e.datos["/api/efectos"] = datos;
    ver(); pulsar("Campana"); ver();
    expect(elegir("cuando-efecto", "escena-2")).toMatchSnapshot("ya creado");
    expect(await agregar()).toEqual({ biblioteca: "b1", inicio: 4 });
    elegir(t.grupo, "fondo"); pulsar("Lluvia");
    expect(ver()).toMatchSnapshot("de fondo");
    expect(await agregar()).toEqual({ libre: "l2", inicio: 4, durante: 6 });
    elegir("cuando-efecto", "escena-1");
    expect(await agregar()).toEqual({ libre: "l2", inicio: 0, durante: 4 });
    elegir("cuando-efecto", "exacto");
    expect(ver()).toMatchSnapshot("segundo exacto");
    pulsar("Puerta");
    expect(ver()).toMatchSnapshot("por crear");
    pulsar(t.otro); ver();
    elegir(t.describe, "Un trueno");
    expect(ver()).toMatchSnapshot("descrito");
    const libre = e.dobles["buscar libre"]!.elegir as (m: object) => Promise<void>;
    await libre({ busqueda: "b", id: "m1", titulo: "" });
    expect(e.postJson).toHaveBeenLastCalledWith("/api/proyectos/p/medios-libres", { busqueda: "b", medio: "m1", inicio: 0 });
    ver(); pulsar("Campana"); ver();
    e.postJson.mockRejectedValueOnce(new Error("sin espacio"));
    pulsar(t.agregar); await esperar();
    expect(ver()).toContain("sin espacio");
  });
});

describe("publicar", () => {
  const cuenta = (id: string, estado: string, alias?: string) => ({ id, usuario: `canal-${id}`, alias, red: "youtube", estado, negocios: [] });
  const datos = { vpn: { ok: true }, negocioActivo: null, negocios: [], redes: [{ id: "youtube", formatos: ["9:16"], nombre: "YouTube" }], cuentas: [cuenta("a", "conectada")] };
  it.each([["cargando", undefined, null], ["error", undefined, "sin conexión"], ["sin cuentas", { ...datos, cuentas: [] }, null],
    ["por reconectar", { ...datos, vpn: { ok: false }, cuentas: [cuenta("a", "reconectar", "Mi canal"), cuenta("b", "reconectar")] }, null], ["con cuentas", datos, "un tropiezo"],
  ] as [string, object | undefined, string | null][])("avisa de las cuentas: %s", (_, cuentas, error) => {
    Object.assign(e, { error });
    e.datos["/api/cuentas"] = cuentas;
    expect(pintar(PanelPublicar, { proyectoId: "p", render: { id: "r", perfil: "9:16", informeQc: null }, nombre: "Video", tema: "Tema", publicaciones: [], alCambiar: vi.fn() })).toMatchSnapshot();
  });
});

describe("Imágenes", () => {
  const foto = `m_${"a".repeat(32)}`;
  it.each([["sola", ""], ["con una foto", `foto=${foto}`], ["foto que no vale", "foto=../x"], ["una acción", `foto=${foto}&accion=quitar`], ["acción que no existe", "accion=nada"]])("pinta: %s", (_, params) => {
    e.params = params;
    e.datos["/api/shady/imagenes"] = { listo: true, trabajos: [], guardadas: [] };
    expect(pintar(VistaImagenes)).toMatchSnapshot("en ShadyAI");
    olvidarEstado();
    expect(pintar(VistaImagenes, { pagina: true })).toMatchSnapshot("en su página");
  });
});

describe("Seguridad", () => {
  const revision = { fecha: "2026-12-28T10:00:00Z", commit: "abc", problemas: [], fallos: {} };
  const repos = [{ repo: "geeper", nombre: "Geeper", trabajando: false, revision: null }, { repo: "farol", nombre: "Farol", trabajando: true, revision }];
  const ir = vi.fn();
  const ver = (datos?: object, id?: string) => { e.datos["/api/shady/seguridad"] = datos; return pintar(VistaSeguridad, { id, ir, pedirCambio: vi.fn() as never }); };
  it("pinta la lista y avisa lo que falta", async () => {
    const t = es.shadySeguridad;
    expect(ver()).toMatchSnapshot("cargando");
    expect(ver({ instalado: false, repos: [] })).toMatchSnapshot("vacía");
    expect(ver({ instalado: true, repos, skills: { resumen: null, trabajando: false } })).toMatchSnapshot("con repos");
    pulsar(t.abrir);
    expect(ir.mock.calls).toMatchSnapshot("abre");
    e.postJson.mockRejectedValueOnce(new Error("no se pudo"));
    ver({ instalado: true, repos: repos.slice(0, 1) });
    pulsar(t.revisar); await esperar();
    expect(e.postJson.mock.lastCall).toEqual(["/api/shady/seguridad/geeper", {}]);
    expect(ver({ instalado: true, repos }, "geeper")).toMatchSnapshot("un repo");
    pulsar(t.volver);
    expect(ir).toHaveBeenLastCalledWith({ tipo: "seguridad" });
  });
});

describe("Tus escenas 3D", () => {
  const c = (id: string, mas: object) => ({ id, titulo: `Escena ${id}`, creada: "2026-12-28T10:00:00Z", estado: "hecha", pedido: { plantilla: "titulo", formato: "9:16", duracion: 5 }, video: null, transparente: null, imagen: null, portada: null, ...mas });
  const casos: [string, object][] = [
    ["imagen", { imagen: "a.png" }], ["imagen sin fondo", { imagen: "a.png", pedido: { plantilla: "titulo", formato: "1:1", duracion: 5, fondo_salida: "transparente" } }], ["video", { video: "a.mp4", portada: "p.png" }],
    ["video sin fondo", { video: "a.mp4", transparente: "a.webm" }], ["falló", { estado: "fallida", error: "Sin memoria" }], ["falló sin motivo", { estado: "fallida" }], ["a medias", { estado: "preparada" }],
  ];
  const poner = (corridas: object[]) => { vi.stubGlobal("window", { location: { hash: "" } }); e.datos["/api/escenas-3d"] = { blender: { listo: false, version: null, instalacion: { fase: "", progreso: 0, detalle: "", disponible: true, mb: 1 } }, describirConIa: false, corridas, trabajos: [] }; };
  it.each(casos)("pinta: %s", (_, mas) => {
    poner([c("a", mas)]);
    expect(trozo(pintar(PaginaEscenas3d), 'id="escena-a"', "</li>")).toMatchSnapshot();
  });
  it("borra, y si no puede lo dice", async () => {
    poner([]);
    expect(pintar(PaginaEscenas3d)).toContain(es.escenas.escenas3d.ninguna);
    olvidarEstado();
    poner([c("a", {})]);
    pintar(PaginaEscenas3d);
    e.pedir.mockRejectedValueOnce(new Error("está en uso"));
    pulsar(es.escenas.escenas3d.borrar); await esperar();
    expect(e.pedir).toHaveBeenCalledWith("/api/escenas-3d/a", { method: "DELETE" });
    expect(pintar(PaginaEscenas3d)).toContain("está en uso");
  });
});
