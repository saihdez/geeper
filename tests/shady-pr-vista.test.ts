/** Fija lo que muestra un PR abierto desde el tablero en cada momento y lo que pide cada botón. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VistaPr } from "@/components/shady-pr";
import type { Tarea } from "@/components/shady-detalle";
import type { Elemento, Producto } from "@/servicios/shady/github";
import type { PrTarea } from "@/servicios/shady/prs";
import { pintados, pulsar } from "./ayudas/elementos";
import { empezarPintada, esperar, olvidarEstado } from "./ayudas/estado";

const e = vi.hoisted(() => ({ efectos: [] as (() => (() => void) | undefined)[], fetch: vi.fn() }));
vi.mock("react/jsx-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react/jsx-dev-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react", async (original) => ({
  ...(await original<object>()), useState: (await import("./ayudas/estado")).useStateGuardado,
  useEffect: (f: () => (() => void) | undefined) => { e.efectos.push(f); },
}));
vi.mock("next-intl", async (original) => {
  const m = await original<typeof import("next-intl")>();
  const es = (await import("../src/i18n/mensajes-es")).default;
  return {
    ...m, useLocale: () => "es",
    useTranslations: (namespace?: string) => m.createTranslator({ locale: "es", messages: es, namespace: namespace as never }),
  };
});
vi.mock("@/components/media-ficha", () => ({ NotasMarkdown: ({ texto }: { texto: string }) => `[notas ${texto}]` }));
vi.mock("@/components/shady-detalle", () => ({ ListaEventos: ({ eventos }: { eventos: unknown[] }) => `[eventos ${eventos.length}]` }));

const elemento = (producto: Producto = "geeper"): Elemento & { nombre?: string } =>
  ({ producto, repo: producto === "geeper" ? "saihdez/geeper" : `dimerso-global/${producto}`, numero: 7, titulo: "Mejora", ...(producto === "delfin" ? { nombre: "Delfín" } : {}), pr: true, columna: "revision", autor: "ana", actualizado: 0 });
const PR: PrTarea = { producto: "geeper", numero: 7, titulo: "Mejora", cabeza: "mejora", base: "main", sha: "abc", fase: "plan" };
const tarea = (estado: Tarea["estado"], pr: Partial<PrTarea>) => ({ id: "t1", estado, pr: { ...PR, ...pr } });
const EVENTOS = [{ tipo: "texto", texto: "Leyendo el código" }, { tipo: "aviso", texto: "Aviso final" }];

let actual: { elemento: Elemento; tareaInicial?: string };
const volver = vi.fn();
const pintar = () => {
  empezarPintada();
  pintados.length = 0;
  e.efectos.length = 0;
  return renderToStaticMarkup(createElement(VistaPr, { ...actual, volver }));
};
const responder = (datos: object, ok = true) => e.fetch.mockResolvedValue({ ok, status: ok ? 200 : 500, json: async () => datos });
/** Abre el PR con esa tarea ya leída. */
const abrir = async (t: object, producto?: Producto, nuevos: object[] = EVENTOS) => {
  olvidarEstado();
  actual = { elemento: elemento(producto), tareaInicial: "t1" };
  responder({ ...t, nuevos });
  pintar();
  const cerrar = e.efectos[0]!()!;
  await esperar();
  cerrar();
  return pintar();
};
const botones = () => pintados.filter((p) => p.tipo === "button").length;
const pedido = () => {
  const [ruta, opciones] = e.fetch.mock.lastCall as [string, { body: string }];
  return [ruta, JSON.parse(opciones.body)];
};

beforeEach(() => {
  vi.stubGlobal("fetch", e.fetch);
  e.fetch.mockReset();
  volver.mockReset();
  olvidarEstado();
});
afterEach(() => { vi.unstubAllGlobals(); });

const LISTA = "lista", TRABAJANDO = "trabajando";
const MOMENTOS: [string, Tarea["estado"], Partial<PrTarea>, Producto?][] = [
  ["planeando", TRABAJANDO, {}],
  ["cambiando", TRABAJANDO, { fase: "implementar", plan: "Plan" }],
  ["cortada", "error", { plan: "Plan" }],
  ["plan vacío", LISTA, {}],
  ["aprobar", LISTA, { plan: "Plan" }],
  ["subiendo", LISTA, { fase: "subir", plan: "Plan", resumen: "Hecho" }],
  ["integrando", LISTA, { fase: "integrar", resumen: "Hecho", problema: "Oculto" }],
  ["integrando con pruebas", LISTA, { fase: "integrar", resumen: "Hecho", esperando: ["lint", "tipos"] }],
  ["listo", LISTA, { fase: "revisar", plan: "Plan", resumen: "Hecho" }],
  ["listo en Farol", LISTA, { fase: "revisar", resumen: "Hecho", base: "master" }, "farol"],
  ["listo en Farol, otra base", LISTA, { fase: "revisar", resumen: "Hecho" }, "farol"],
  ["listo en Booka", LISTA, { fase: "revisar", resumen: "Hecho" }, "booka"],
  ["listo en Delfín", LISTA, { fase: "revisar", resumen: "Hecho", base: "otra" }, "delfin"],
  ["sin pruebas", LISTA, { fase: "revisar", resumen: "Hecho", sinPruebas: true }, "delfin"],
  ["problema arreglable", LISTA, { fase: "revisar", resumen: "Hecho", problema: "Fallan", arreglable: true }],
  ["problema ajeno", LISTA, { fase: "revisar", resumen: "Hecho", problema: "Bloqueado" }, "delfin"],
  ["integrado", "integrada", { fase: "integrado", plan: "Plan", resumen: "Hecho" }],
  ["descartada", "descartada", { plan: "Plan" }],
];

describe("lo que se ve", () => {
  it.each(MOMENTOS)("%s", async (_nombre, estado, pr, producto) => {
    expect(await abrir(tarea(estado, { ...pr, producto: producto ?? "geeper" }), producto)).toMatchSnapshot();
  });
  it("si GitHub cerró el PR, muestra el cierre sin ofrecer integración ni ajustes", async () => {
    const html = await abrir(tarea(LISTA, { fase: "revisar", problema: "Alguien cerró este PR en GitHub." }));
    expect(html).toContain("El PR quedó cerrado");
    expect(html).not.toMatch(/Volver a intentar integrar|Pedir el ajuste/);
  });

  it("si no conviene integrarlo, lo primero es cerrarlo", async () => {
    const html = await abrir(tarea("lista", { fase: "plan", plan: "NO CONVIENE INTEGRAR" }));
    expect(html).toMatch(/boton-primario[^>]*>Cerrar el PR<.*>Hacerlo de todas formas</);
  });

  it("sin empezar, cargando y con un fallo al leer", async () => {
    actual = { elemento: elemento() };
    expect(pintar()).toMatchSnapshot();
    olvidarEstado();
    actual = { elemento: elemento(), tareaInicial: "t1" };
    expect(pintar()).toMatchSnapshot();
    expect(await abrir({ error: "No está" }, undefined, [])).toMatchSnapshot();
    responder({ error: "No está" }, false);
    olvidarEstado();
    pintar();
    const cerrar = e.efectos[0]!()!;
    await esperar();
    cerrar();
    expect(pintar()).toContain("No está");
  });
});

describe("lo que hace", () => {
  it("empieza el PR con quien se elija y sigue la tarea nueva", async () => {
    actual = { elemento: elemento() };
    pintar();
    const quien = pintados.find((p) => p.tipo === "select")!;
    (quien.props.onChange as (ev: unknown) => void)({ target: { value: "chatgpt" } });
    pintar();
    responder({ id: "nueva" });
    (pintados.filter((p) => p.tipo === "button")[1]!.props.onClick as () => void)();
    pintar();
    expect(pintados.filter((p) => p.tipo === "button")[1]!.props.disabled).toBe(true);
    expect(pedido()).toEqual(["/api/shady/prs", { producto: "geeper", numero: 7, con: "chatgpt" }]);
    await esperar();
    pintar();
    responder({ ...tarea("lista", { plan: "Plan" }), nuevos: [] });
    e.efectos[0]!()!();
    expect(e.fetch.mock.lastCall![0]).toBe("/api/shady/tareas/nueva?desde=0");
  });

  it.each([
    ["aprobar", "lista", { plan: "Plan" }, "Aprobar y hacerlo", "/api/shady/prs/t1/aprobar", { con: "claude" }],
    ["integrar", "lista", { fase: "revisar" }, "Integrar en main", "/api/shady/prs/t1/integrar", { con: "claude" }],
    ["integrar sin pruebas", "lista", { fase: "revisar", sinPruebas: true }, "Integrar sin pruebas", "/api/shady/prs/t1/integrar", { con: "claude", sinPruebas: true }],
    ["seguir una cortada", "error", {}, "Seguir donde quedó", "/api/shady/prs/t1/arreglar", { con: "claude" }],
    ["arreglar", "lista", { fase: "revisar", problema: "Fallan", arreglable: true }, "Que la IA lo arregle", "/api/shady/prs/t1/arreglar", { con: "claude" }],
    ["reintentar si se puede arreglar", "lista", { fase: "revisar", problema: "Fallan", arreglable: true }, "Volver a intentar", "/api/shady/prs/t1/integrar", { con: "claude" }],
    ["reintentar", "lista", { fase: "revisar", problema: "Bloqueado" }, "Volver a intentar", "/api/shady/prs/t1/integrar", { con: "claude" }],
    ["detener", "trabajando", {}, "Detener", "/api/shady/tareas/t1/detener", {}],
    ["cancelar la integración", "lista", { fase: "integrar" }, "Cancelar", "/api/shady/tareas/t1/detener", {}],
  ] as [string, Tarea["estado"], Partial<PrTarea>, string, string, object][])("%s", async (_nombre, estado, pr, boton, ruta, cuerpo) => {
    await abrir(tarea(estado, pr));
    pulsar(boton);
    expect(pedido()).toEqual([ruta, cuerpo]);
    await esperar();
  });

  it.each([
    ["sonnet", "Tus cuentas de Claude se quedaron sin uso.", "GPT 6.3 Astra", "astra"],
    ["chatgpt:gpt-6.3-astra", "Se agotó la cuota y no hay otro relevo automático.", "Claude Opus 5.6", "opus"],
  ])("continúa en la misma tarea al agotar %s", async (modelo, texto, nombre, con) => {
    await abrir({ ...tarea("error", { fase: "implementar" }), modelo }, undefined, [{ tipo: "aviso", texto }]);
    pulsar("Continuar con " + nombre);
    expect(pedido()).toEqual(["/api/shady/prs/t1/arreglar", { con }]);
    await esperar();
  });

  it("no ofrece cambiar de proveedor si se detuvo a mano", async () => {
    expect(await abrir({ ...tarea("error", {}), modelo: "opus" }, undefined, [
      { tipo: "aviso", texto: "Se agotó la cuota" }, { tipo: "aviso", texto: "Detenida." },
    ])).not.toContain("Continuar con GPT");
  });

  it("pide un ajuste y vacía el campo; si falla, lo conserva y lo dice", async () => {
    await abrir(tarea("lista", { plan: "Plan" }));
    const campo = () => pintados.find((p) => p.tipo === "textarea")!.props;
    const enviar = () => (pintados.find((p) => p.tipo === "form")!.props.onSubmit as (ev: unknown) => void)({ preventDefault: () => {} });
    const boton = () => pintados.find((p) => p.tipo === "button" && p.props.type === "submit")!.props.disabled;
    expect(boton()).toBe(true);
    (campo().onChange as (ev: unknown) => void)({ target: { value: "Más corto" } });
    pintar();
    expect(boton()).toBe(false);
    responder({ error: "Ocupado" }, false);
    enviar();
    await esperar();
    expect(pintar()).toContain("Ocupado");
    expect(campo().value).toBe("Más corto");
    responder({});
    enviar();
    expect(pedido()).toEqual(["/api/shady/prs/t1/pedir", { con: "claude", texto: "Más corto" }]);
    await esperar();
    expect(pintar()).not.toContain("Ocupado");
    expect(campo().value).toBe("");
  });

  it("muestra y oculta los cambios", async () => {
    const cerrados = await abrir(tarea("lista", { fase: "revisar", resumen: "Hecho" }));
    responder({ diff: "+nuevo" });
    pulsar("cambios");
    await esperar();
    expect(e.fetch.mock.lastCall![0]).toBe("/api/shady/tareas/t1/diff");
    expect(pintar()).toContain("+nuevo</pre>");
    pulsar("cambios");
    expect(pintar()).toBe(cerrados);
  });

  it("descarta sólo después de confirmar", async () => {
    const antes = await abrir(tarea("lista", { plan: "Plan" }));
    const n = botones();
    const ultimo = (desdeElFinal = 1) => (pintados.filter((p) => p.tipo === "button").at(-desdeElFinal)!.props.onClick as () => void)();
    const lecturas = e.fetch.mock.calls.length;
    ultimo();
    pintar();
    expect(botones()).toBe(n + 1);
    ultimo();
    expect(pintar()).toBe(antes);
    expect(e.fetch).toHaveBeenCalledTimes(lecturas);
    ultimo();
    pintar();
    ultimo(2);
    expect(pedido()).toEqual(["/api/shady/tareas/t1/descartar", {}]);
    await esperar();
    expect(pintar()).toBe(antes);
  });

  it("relee mientras Geeper trabaja, sin repetir pasos, y para cuando le toca a la persona", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const vaciar = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
    try {
      actual = { elemento: elemento(), tareaInicial: "t1" };
      responder({ ...tarea("trabajando", {}), nuevos: EVENTOS });
      pintar();
      const cerrar = e.efectos[0]!()!;
      await vaciar();
      responder({ ...tarea("lista", { plan: "Plan" }), nuevos: [] });
      vi.advanceTimersByTime(2500);
      expect(e.fetch.mock.lastCall![0]).toBe("/api/shady/tareas/t1?desde=2");
      await vaciar();
      vi.advanceTimersByTime(10_000);
      expect(e.fetch).toHaveBeenCalledTimes(2);
      cerrar();
    } finally { vi.useRealTimers(); }
  });
});
