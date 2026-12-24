/** El plan del asistente avanza un paso a la vez, se para si algo falla y publica sólo con un «sí». */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { guardarPlan, useAvancePlan, type PasoPlan, type Plan } from "@/components/plan-asistente";

const m = vi.hoisted(() => ({ postJson: vi.fn(), pedir: vi.fn(), push: vi.fn(), confirmar: vi.fn(), asignar: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: m.push }) }));
vi.mock("@/components/comun", () => ({ postJson: m.postJson, pedir: m.pedir }));
// Los ganchos corren al llamarlos: aquí interesa lo que hace el efecto, no el pintado.
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useEffect: (f: () => void) => f(),
  useRef: (current: unknown) => ({ current }),
  useSyncExternalStore: (_: unknown, leer: () => unknown) => leer(),
}));

const almacen = () => { const d = new Map<string, string>(); return { getItem: (k: string) => d.get(k) ?? null, setItem: (k: string, v: string) => void d.set(k, v), removeItem: (k: string) => void d.delete(k) }; };
const paso = (mas: Partial<PasoPlan> = {}) => ({ mano: "video.crear", resumen: "", datos: {}, faltan: [], campos: [], estado: "pendiente", ...mas }) as unknown as PasoPlan;
const alDelegar = vi.fn();
const guardado = () => JSON.parse(localStorage.getItem("geeper:asistente:plan")!) as Plan;
function Motor() {
  useAvancePlan(alDelegar);
  return null;
}

/** Una vuelta del plan. Devuelve cómo quedó. */
async function avanzar(pasos: PasoPlan[], mas: Partial<Plan> = {}) {
  guardarPlan({ id: "plan", pasos, proyecto: null, estado: "corriendo", ...mas });
  renderToStaticMarkup(createElement(Motor));
  await vi.advanceTimersByTimeAsync(20_000);
  return guardado();
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.stubGlobal("localStorage", almacen());
  vi.stubGlobal("sessionStorage", almacen());
  vi.stubGlobal("confirm", m.confirmar);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { location: { assign: m.asignar } }));
});

it("hace el primer pendiente y guarda el video que dejó", async () => {
  m.postJson.mockResolvedValue({ proyecto: "v1", esperar: true });
  const p = await avanzar([paso(), paso()]);
  expect(m.postJson).toHaveBeenCalledExactlyOnceWith("/api/asistente/manos", { accion: "hacer", mano: "video.crear", datos: {}, proyecto: null });
  expect(p).toMatchObject({ proyecto: "v1", estado: "corriendo", pasos: [{ estado: "esperando" }, { estado: "pendiente" }] });
});

it("el último paso no espera y termina el plan", async () => {
  m.postJson.mockResolvedValue({ proyecto: "v1", esperar: true });
  expect(await avanzar([paso({ estado: "hecho" }), paso()])).toMatchObject({ estado: "hecho", pasos: [{ estado: "hecho" }, { estado: "hecho" }] });
  expect(await avanzar([paso({ estado: "hecho" })])).toMatchObject({ estado: "hecho" });
});

it("si el paso falla se para con el motivo", async () => {
  m.postJson.mockRejectedValue(new Error("sin red"));
  expect(await avanzar([paso(), paso()])).toMatchObject({ estado: "error", pasos: [{ estado: "error", error: "sin red" }, { estado: "pendiente" }] });
});

it("publica sólo si la persona confirma lo que revisó", async () => {
  const publicar = paso({ mano: "video.publicar", datos: { red: "yt" } });
  m.postJson.mockResolvedValueOnce({ pregunta: "¿Publico?", confirmacion: "sello" });
  m.confirmar.mockReturnValue(false);
  expect(await avanzar([publicar], { proyecto: "v" })).toMatchObject({ estado: "cancelado", pasos: [{ estado: "haciendo" }] });
  expect(m.postJson).toHaveBeenCalledExactlyOnceWith("/api/asistente/manos", { accion: "revisarEnvio", datos: { red: "yt" }, proyecto: "v" });

  m.postJson.mockResolvedValueOnce({ pregunta: "¿Publico?", confirmacion: "sello" }).mockResolvedValueOnce({});
  m.confirmar.mockReturnValue(true);
  expect(await avanzar([publicar], { proyecto: "v" })).toMatchObject({ estado: "hecho" });
  expect(m.confirmar).toHaveBeenLastCalledWith("¿Publico?");
  expect(m.postJson).toHaveBeenLastCalledWith("/api/asistente/manos", { accion: "hacer", mano: "video.publicar", datos: { red: "yt", confirmacion: "sello" }, proyecto: "v" });
});

it("si paran el plan mientras se revisa el envío, no pregunta ni publica", async () => {
  m.postJson.mockImplementationOnce(async () => {
    guardarPlan({ ...guardado(), estado: "cancelado" });
    return { pregunta: "¿Publico?", confirmacion: "sello" };
  });
  expect(await avanzar([paso({ mano: "video.publicar" })])).toMatchObject({ estado: "cancelado" });
  expect(m.confirmar).not.toHaveBeenCalled();
  expect(m.postJson).toHaveBeenCalledTimes(1);
});

it("lleva el pedido a quien lo hace", async () => {
  m.postJson.mockResolvedValueOnce({ delegar: { a: "shady", pedido: "arregla" } });
  await avanzar([paso()]);
  expect(alDelegar).toHaveBeenCalledWith("shady");
  expect(sessionStorage.getItem("geeper:shady:pedido")).toBe("arregla");
  m.postJson.mockResolvedValueOnce({ delegar: { a: "app", app: "Foto X", pedido: "a b" } });
  await avanzar([paso()]);
  expect(m.push).toHaveBeenLastCalledWith("/programa-chat?app=Foto%20X&pedido=a%20b");
  m.postJson.mockResolvedValueOnce({ delegar: { a: "programas", pedido: "a b" }, abrir: "https://red.test" });
  await avanzar([paso()]);
  expect(m.push).toHaveBeenLastCalledWith("/programas?pedido=a%20b");
  expect(m.asignar).toHaveBeenCalledExactlyOnceWith("https://red.test");
});

it("espera a que el video quede libre dos veces seguidas", async () => {
  const trabajo = (estado: string) => ({ trabajos: [{ estado, error: null, nombre: "Render", terminado: null, proyecto: { id: "v" } }] });
  m.pedir.mockResolvedValueOnce(trabajo("corriendo")).mockResolvedValueOnce({ trabajos: [] }).mockRejectedValueOnce(new Error("sin red")).mockResolvedValue({ trabajos: [] });
  expect(await avanzar([paso({ estado: "esperando", desde: 1 }), paso()], { proyecto: "v" })).toMatchObject({ estado: "corriendo", pasos: [{ estado: "hecho" }, { estado: "pendiente" }] });
  expect(m.pedir).toHaveBeenCalledTimes(5);
});

it("si el trabajo del video falla, el plan se para y dice cuál", async () => {
  m.pedir.mockResolvedValue({ trabajos: [{ estado: "fallido", error: "sin espacio", nombre: "Render", terminado: new Date().toISOString(), proyecto: { id: "v" } }] });
  expect(await avanzar([paso({ estado: "esperando", desde: Date.now() }), paso()], { proyecto: "v" })).toMatchObject({ estado: "error", pasos: [{ estado: "error", error: "Render: sin espacio" }, { estado: "pendiente" }] });
});
