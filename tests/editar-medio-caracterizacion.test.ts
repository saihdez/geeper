/** Fija cómo «Abrir en…» carga el archivo en su editor y qué hace con lo que el editor entrega (refactor de EditarMedio). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditarMedio } from "@/components/editar-medio";
import { empezarPintada, olvidarEstado } from "./ayudas/estado";

type Oyente = (e: unknown) => unknown;
interface Efecto { deps: unknown[]; quitar?: () => void }

const d = vi.hoisted(() => ({
  params: {} as Record<string, string>, instalada: true, marco: null as object | null, pedir: vi.fn(), atajo: vi.fn(),
  refs: [] as { current: unknown }[], turnoRef: 0,
  porCorrer: [] as { hacer: () => void | (() => void); deps: unknown[] }[],
  salir: undefined as undefined | ((e: { preventDefault: () => void }) => void),
}));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useState: (await import("./ayudas/estado")).useStateGuardado,
  useRef: (inicial: unknown) => (d.refs[d.turnoRef++] ??= { current: inicial === null ? d.marco : inicial }),
  useEffect: (hacer: () => void, deps: unknown[]) => { d.porCorrer.push({ hacer, deps }); },
}));
// El traductor es el mismo entre pintadas, como en la app: si cambiara, los efectos volverían a correr.
vi.mock("next-intl", async (original) => {
  const real = await original<typeof import("next-intl")>();
  const es = (await import("../src/i18n/mensajes-es")).default;
  const t = real.createTranslator({ locale: "es", messages: es, namespace: "media.editarMedio" as never });
  return { ...real, useTranslations: () => t };
});
vi.mock("next/navigation", () => ({ useSearchParams: () => ({ get: (k: string) => d.params[k] ?? null }) }));
vi.mock("next/link", () => ({ default: (p: { href: string; children: string; onClick: typeof d.salir }) => { d.salir = p.onClick; return createElement("a", { href: p.href }, p.children); } }));
vi.mock("@/components/instalar-app", () => ({ useAppCraft: (app: string | null) => ({ app: app && { instalada: d.instalada } }), FaltaApp: ({ nombre }: { nombre: string }) => `[falta ${nombre}]` }));
vi.mock("@/components/abrir-filmcraft", () => ({ pulsarAtajo: d.atajo }));
vi.mock("@/components/comun", async (original) => ({ ...(await original<object>()), pedir: d.pedir }));

class Oyentes {
  lista = new Map<string, Oyente>();
  addEventListener = (tipo: string, f: Oyente) => { this.lista.set(tipo, f); };
  removeEventListener = (tipo: string, f: Oyente) => { if (this.lista.get(tipo) === f) this.lista.delete(tipo); };
  emitir = (tipo: string, e: unknown = {}) => this.lista.get(tipo)?.(e);
}
class Evento { constructor(public type: string, public datos: { dataTransfer?: { files: File[] } } = {}) {} }
class Transferencia { files: File[] = []; items = { add: (f: File) => this.files.push(f) }; }

/** La ventana del editor: `acepta` dice si el lienzo ya escucha lo que se le suelta. */
function ventana() {
  const w = {
    acepta: true, soltados: [] as File[], hayLienzo: true, postMessage: vi.fn(),
    DataTransfer: Transferencia, File, DragEvent: Evento, Event: Evento,
    HTMLInputElement: class { type = "file"; files: File[] = []; eventos: string[] = []; click() { this.eventos.push("click"); } dispatchEvent(e: Evento) { this.eventos.push(e.type); } },
    document: Object.assign(new Oyentes(), { querySelector: () => (w.hayLienzo ? lienzo : null) }),
  };
  const lienzo = {
    dataset: {}, getBoundingClientRect: () => ({ width: 100, height: 50 }),
    dispatchEvent: (e: Evento) => { if (e.type === "drop") w.soltados.push(...e.datos.dataTransfer!.files); return !w.acepta; },
  };
  return w;
}

let w: ReturnType<typeof ventana>;
let pagina: Oyentes;
let efectos: Efecto[];
let descargados: string[];
const buscar = vi.fn();

const asentar = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };
/** Pinta y corre los efectos cuyas dependencias cambiaron, como React. */
function pintar() {
  empezarPintada();
  d.turnoRef = 0;
  d.porCorrer = [];
  const html = renderToStaticMarkup(createElement(EditarMedio));
  d.porCorrer.forEach(({ hacer, deps }, i) => {
    if (efectos[i] && efectos[i].deps.every((x, j) => Object.is(x, deps[j]))) return;
    efectos[i]?.quitar?.();
    efectos[i] = { deps, quitar: hacer() || undefined };
  });
  return html;
}
const desmontar = () => efectos.forEach((x) => x.quitar?.());
const respuesta = (tipo: string, extra: { ok?: boolean; largo?: string } = {}) => ({
  ok: extra.ok ?? true, headers: new Headers({ "content-type": tipo, "content-length": extra.largo ?? "3" }), blob: async () => new Blob(["abc"], { type: tipo }),
});
/** Abre la pantalla con un archivo de ese tipo, ya bajado y con el editor cargando. */
async function abrir(tipo: string) {
  buscar.mockResolvedValue(respuesta(tipo));
  pintar();
  await asentar();
  return pintar();
}
const segundos = (n: number) => vi.advanceTimersByTime(n * 1000);
const enlace = (download: string, href = "blob:x") => ({ target: { closest: () => ({ download, href }) }, preventDefault: vi.fn() });
const mensaje = (data: unknown, extra: object = {}) => pagina.emitir("message", { origin: "http://geeper", source: w, data, ...extra });

beforeEach(() => {
  vi.clearAllMocks();
  buscar.mockReset();
  olvidarEstado();
  w = ventana();
  pagina = new Oyentes();
  efectos = [];
  descargados = [];
  Object.assign(d, { params: { m: "a/b", n: " Mi: foto " }, instalada: true, marco: { contentWindow: w }, refs: [] });
  d.pedir.mockResolvedValue({});
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
  vi.stubGlobal("fetch", buscar);
  vi.stubGlobal("addEventListener", pagina.addEventListener);
  vi.stubGlobal("removeEventListener", pagina.removeEventListener);
  vi.stubGlobal("location", { origin: "http://geeper" });
  vi.stubGlobal("confirm", vi.fn(() => false));
  vi.stubGlobal("document", { createElement: () => ({ download: "", click() { descargados.push(this.download); } }) });
});
afterEach(() => { desmontar(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("EditarMedio: lo que pinta", () => {
  it.each(["image/jpeg", "audio/mpeg", "video/quicktime"])("%s", async (tipo) => {
    expect(await abrir(tipo)).toMatchSnapshot();
    expect(buscar).toHaveBeenCalledOnce();
    expect(String(buscar.mock.calls[0]![0])).toContain("/api/biblioteca/a%2Fb");
  });
  it("antes de bajar y sin nombre", () => {
    d.params = {};
    buscar.mockReturnValue(new Promise(() => {}));
    expect(pintar()).toMatchSnapshot();
  });
  it("sin el programa instalado no toca el marco", async () => {
    d.instalada = false;
    expect(await abrir("image/png")).toMatchSnapshot();
    segundos(5);
    expect(d.atajo).not.toHaveBeenCalled();
  });
  it.each([
    ["no existe", respuesta("image/png", { ok: false })],
    ["no es un medio", respuesta("text/html")],
    ["pesa mucho", respuesta("video/mp4", { largo: String(512 * 1024 * 1024 + 1) })],
  ])("%s", async (_, r) => {
    buscar.mockResolvedValue(r);
    pintar();
    await asentar();
    expect(pintar()).toMatchSnapshot();
  });
});

describe("EditarMedio: cargar el archivo", () => {
  it("SoundCraft: lo suelta cuando el lienzo ya escucha, una sola vez", async () => {
    w.acepta = false;
    await abrir("audio/mpeg");
    segundos(2);
    expect(w.soltados).toEqual([]);
    w.acepta = true;
    segundos(3);
    expect(w.soltados.map((f) => [f.name, f.type])).toEqual([["Mi  foto.mp3", "audio/mpeg"]]);
    expect(pintar()).toMatchSnapshot();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("PhotoCraft: contesta su selector de archivos y deja el «click» como estaba", async () => {
    await abrir("image/jpeg");
    const original = w.HTMLInputElement.prototype.click;
    segundos(1);
    expect(d.atajo).toHaveBeenCalledWith(w, expect.anything(), "o");
    const otro = new w.HTMLInputElement();
    otro.type = "text";
    otro.click();
    expect(otro.eventos).toEqual(["click"]);
    const campo = new w.HTMLInputElement();
    campo.click();
    expect(campo.files.map((f) => f.name)).toEqual(["Mi  foto.jpg"]);
    expect(campo.eventos).toEqual(["change"]);
    expect(w.HTMLInputElement.prototype.click).toBe(original);
    segundos(1);
    expect(d.atajo).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("si no arranca en 90 s lo dice y deja de insistir", async () => {
    w.hayLienzo = false;
    await abrir("audio/wav");
    segundos(90);
    expect(vi.getTimerCount()).toBe(1);
    segundos(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(pintar()).toMatchSnapshot();
  });

  it("FilmCraft: le manda el video cuando avisa que está listo", async () => {
    await abrir("video/mp4");
    await mensaje({ type: "filmcraft:ready" }, { origin: "http://otro" });
    await mensaje({ type: "filmcraft:ready" }, { source: {} });
    expect(w.postMessage).not.toHaveBeenCalled();
    await mensaje({ type: "filmcraft:ready" });
    expect(w.postMessage).toHaveBeenCalledOnce();
    const [datos, origen, pasados] = w.postMessage.mock.calls[0]!;
    expect(datos).toMatchObject({ type: "filmcraft:open", name: "Mi  foto.mp4" });
    expect(origen).toBe("http://geeper");
    expect(pasados).toEqual([datos.bytes]);
    segundos(2);
    expect(w.soltados).toEqual([]);
    expect(pintar()).toMatchSnapshot();
  });

  it("FilmCraft: si falla al arrancar lo dice", async () => {
    await abrir("video/mp4");
    await mensaje({ type: "filmcraft:failed", error: "sin WebGL" });
    expect(pintar()).toContain("sin WebGL");
  });

  it("al salir suelta todo", async () => {
    await abrir("video/mp4");
    segundos(1);
    expect([...w.document.lista.keys()]).toEqual(["click", "pointerdown", "keydown"]);
    expect([...pagina.lista.keys()].sort()).toEqual(["beforeunload", "message"]);
    desmontar();
    expect(w.document.lista.size + pagina.lista.size + vi.getTimerCount()).toBe(0);
  });
});

describe("EditarMedio: lo que entrega el editor", () => {
  it("lo exportado vuelve a la Biblioteca como copia", async () => {
    await abrir("audio/wav");
    segundos(1);
    const e = enlace("mezcla.wav");
    w.document.emitir("click", e);
    await asentar();
    expect(e.preventDefault).toHaveBeenCalledOnce();
    expect(d.pedir).toHaveBeenCalledOnce();
    const [url, { method, body }] = d.pedir.mock.calls[0]!;
    expect([url, method, body.get("archivo").name, body.get("nombre"), body.get("de")]).toMatchSnapshot();
    expect(descargados).toEqual([]);
    expect(pintar()).toMatchSnapshot();
  });

  it("si no se puede guardar, lo descarga y lo dice", async () => {
    d.pedir.mockRejectedValue(new Error("disco lleno"));
    await abrir("video/mp4");
    await mensaje({ type: "filmcraft:save", name: "corte.mp4", bytes: new ArrayBuffer(2) });
    await asentar();
    expect(descargados).toEqual(["corte.mp4"]);
    expect(pintar()).toContain("disco lleno");
  });

  it("el proyecto de FilmCraft se descarga", async () => {
    await abrir("video/mp4");
    await mensaje({ type: "filmcraft:save", name: "corte.film", bytes: new ArrayBuffer(2) });
    await mensaje({ type: "filmcraft:save", name: "sin-datos.mp4" });
    await asentar();
    expect(descargados).toEqual(["corte.film"]);
    expect(d.pedir).not.toHaveBeenCalled();
    expect(pintar()).toContain("corte.film");
  });

  it("los demás enlaces siguen su camino", async () => {
    await abrir("audio/wav");
    segundos(1);
    for (const e of [enlace("proyecto.sound"), enlace("x.wav", "http://otro/x.wav"), enlace(""), { target: null, preventDefault: vi.fn() }]) {
      w.document.emitir("click", e);
      expect(e.preventDefault).not.toHaveBeenCalled();
    }
    expect(d.pedir).not.toHaveBeenCalled();
  });

  it("avisa antes de salir sólo si hay cambios sin guardar", async () => {
    await abrir("audio/wav");
    segundos(1);
    const sale = () => {
      const [cerrar, volver] = [{ preventDefault: vi.fn() }, { preventDefault: vi.fn() }];
      pagina.emitir("beforeunload", cerrar);
      d.salir!(volver);
      return [cerrar.preventDefault.mock.calls.length, volver.preventDefault.mock.calls.length];
    };
    expect(sale()).toEqual([0, 0]);
    w.document.emitir("keydown");
    expect(sale()).toEqual([1, 1]);
    w.document.emitir("click", enlace("proyecto.sound"));
    expect(sale()).toEqual([0, 0]);
  });
});
