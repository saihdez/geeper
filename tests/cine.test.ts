import { expect, it } from "vitest";
import { conEnsayo, PedidoAccion, PedidoEnsayo, PlanAccion } from "@/lib/accion";
import { CINE, dirigir, tiempo, type Cine } from "@/lib/cine";
import { camaraEn } from "@/lib/ensayo";

const base = { que: "Una ciclista avanza por la pista", formato: "16:9" };
const toma = { cuadro: "A cyclist on a long track", movimiento: "She pedals along the track" };
it.each([["orbita",18],["flecha",5],["vuelo",39],["concierto",20],["calle",17],["nieve",40],["portales",30]] as const)("conserva tiempos y cámara de %s hasta la cola", (cine: Cine, total) => {
  const tomas = CINE[cine].length;
  const pedido = { ...base, tomas, cine };
  expect(PedidoEnsayo.parse(pedido)).toMatchObject({ cine, tomas });
  const plan = dirigir(conEnsayo(PlanAccion.parse({ sujeto: "A cyclist", lugar: "An open stadium", tomas: Array(tomas).fill(toma) })), cine);
  const guardado = conEnsayo(PedidoAccion.parse({ ...pedido, plan }).plan!);
  expect(tiempo(guardado, tomas)).toBe(total);
  expect(guardado.tomas).toEqual(plan.tomas);
  for (const [i,t] of plan.tomas.entries()) {
    expect(t.segundos).toBeLessThanOrEqual(5);
    expect(camaraEn(guardado,i,0)).not.toEqual(camaraEn(guardado,i,0.8));
  }
});
it("no admite ocho tomas sin ensayo ni una duración inventada", () => {
  expect(PedidoAccion.safeParse({...base,tomas:8}).success).toBe(false);
  expect(PedidoEnsayo.safeParse({...base,tomas:2,cine:"nieve"}).success).toBe(false);
  expect(PlanAccion.safeParse({ sujeto: "A cyclist", lugar: "An open stadium", tomas: [{...toma, segundos: 90}] }).success).toBe(false);
});

it("respeta la cámara elegida incluso si se repite al cortar", async () => {
  const { movimientoBlender } = await import("@/servicios/ensayo-blender");
  const plan = dirigir(conEnsayo(PlanAccion.parse({ sujeto: "A cyclist", lugar: "An open stadium", tomas: Array(4).fill(toma) })), "calle");
  plan.tomas[1]!.camara = plan.tomas[0]!.camara;
  const guardado = conEnsayo(PlanAccion.parse(plan));
  expect(guardado.tomas[1]!.camara).toEqual(plan.tomas[0]!.camara);
  const { cuadros } = movimientoBlender(guardado, "16:9");
  expect(cuadros).toHaveLength(17 * 24);
  expect(cuadros[120]).toMatchObject({ toma: 2, ...camaraEn(plan, 1, 0) });
  expect(cuadros[407]).toMatchObject(camaraEn(plan, 3, 71 / 72));
});

it("la persecución empieza detrás del sujeto y conserva ese ángulo en el video", async () => {
  const { promptCuadro, promptMovimiento, promptPlanAccion } = await import("@/servicios/accion");
  const plan = dirigir(conEnsayo(PlanAccion.parse({ sujeto: "A cyclist", lugar: "An open stadium", tomas: [toma] })), "flecha");
  for (const texto of [promptCuadro(plan, 0), promptMovimiento(plan, 0), promptPlanAccion(base.que, 1, "flecha")]) {
    expect(texto).toContain("rear three-quarter view");
  }
  expect(promptPlanAccion(base.que,1,"flecha")).not.toContain("side view");
});
