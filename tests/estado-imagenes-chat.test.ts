import { expect, it, vi } from "vitest";
import { alLiberarGpu, consultaImagenes } from "@/lib/estado-imagenes-chat";

it("reconoce el seguimiento de imágenes y conserva las órdenes nuevas", () => {
  expect(consultaImagenes("ya estan las imagenes", "")).toBe(true);
  expect(consultaImagenes("¿Ya están listas las tres imágenes?", "")).toBe(true);
  expect(consultaImagenes("¿Cómo vas?", "Voy a generar las imágenes")).toBe(true);
  expect(consultaImagenes("como vas", "un sitio web")).toBe(false);
  expect(consultaImagenes("ya están las imágenes, ahora anímalas", "")).toBe(false);
});

it("reintenta sólo la charla rechazada por GPU y se detiene al recibir la respuesta", async () => {
  const pedir = vi.fn().mockRejectedValueOnce(new Error("La tarjeta de video está ocupada con otro trabajo. Prueba con Nemotron o espera un poco."))
    .mockResolvedValueOnce("listo");
  const esperar = vi.fn(async () => {});
  expect(await alLiberarGpu(pedir, esperar)).toBe("listo");
  expect(esperar).toHaveBeenCalledOnce();
  expect(pedir).toHaveBeenCalledTimes(2);
});

it("cancelar la espera o perder la conexión no reenvía el pedido", async () => {
  const pedir = vi.fn().mockRejectedValueOnce(new Error("La tarea de código #abcd reserva la tarjeta."))
    .mockRejectedValueOnce(new Error("sin red"));
  const cancelar = vi.fn(async () => { throw new Error("cancelado"); });
  await expect(alLiberarGpu(pedir, cancelar)).rejects.toThrow("cancelado");
  await expect(alLiberarGpu(pedir, cancelar)).rejects.toThrow("sin red");
  expect(cancelar).toHaveBeenCalledOnce();
  expect(pedir).toHaveBeenCalledTimes(2);
});
