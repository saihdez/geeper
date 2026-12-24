import { expect, it, vi } from "vitest";
import { reservarParaCharla } from "../scripts/shady/gpu-charla";

it("identifica la tarea de código que reserva la GPU y explica cómo detenerla", async () => {
  await expect(reservarParaCharla(async (_, op) => {
    op.alEsperar?.("geeper:ShadyAI: cambiar un repo #93e62b992e");
    return null;
  })).rejects.toThrow(/#93e62b992e.*Detener/);
});

it("espera la descarga del modelo anterior sin soltar la GPU durante la charla", async () => {
  const liberar = vi.fn();
  const reserva = await reservarParaCharla(async (_, op) => {
    expect(op.esperar).toBe(true);
    expect(op.signal).toBeDefined();
    expect(op.soltarAlCancelar).toBe(false);
    op.alEsperar?.("geeper:ShadyAI: cambiar un repo");
    return { liberar };
  });
  expect(liberar).not.toHaveBeenCalled();
  reserva.liberar();
  expect(liberar).toHaveBeenCalledOnce();
});
