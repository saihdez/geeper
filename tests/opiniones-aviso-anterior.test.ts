import { expect, it } from "vitest";
import { avisoAnterior } from "../scripts/opiniones/automatizar";

const pie = "Para autorizar la publicación del plan, implementación, pruebas y entrega en el canal de integración, comenta en una línea:\n\n"
  + "`/aprobar abc123`\n\nPara retirar el permiso antes del envío usa `/cancelar abc123`.";

it("el aviso público del formato anterior es sólo el pie con el código", () => {
  expect(avisoAnterior(null, "abc123")).toBe(pie);
});

it("el aviso privado del formato anterior lleva el título y el plan antes del pie", () => {
  expect(avisoAnterior("### Título\n\nPlan", "abc123")).toBe("### Título\n\nPlan\n\n" + pie);
});
