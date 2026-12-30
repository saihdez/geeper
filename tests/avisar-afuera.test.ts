/** Lo que se dice cuando la persona está en otra ventana: una vez, al final de la tanda. */
import { describe, expect, it } from "vitest";
import { queTermino, tituloConAvance, type TareaAfuera } from "@/lib/avisar-afuera";

const t = (id: string, estado: string, mas: Partial<TareaAfuera> = {}): TareaAfuera => ({ id, estado, tipo: "clip.crear", progreso: 0.426, proyecto: null, ...mas });
const deVideo = (id: string, estado: string, tipo: string, video = "v1") => t(id, estado, { tipo, proyecto: { id: video } });

it("el título dice el avance de lo que corre y vuelve al de siempre", () => {
  expect(tituloConAvance("Clips · Geeper", [t("a", "pendiente"), t("b", "corriendo")])).toBe("43 % · Clips · Geeper");
  expect(tituloConAvance("Clips · Geeper", [t("a", "pendiente"), t("b", "hecho")])).toBe("Clips · Geeper");
});

describe("qué terminó", () => {
  it("lo cuenta una sola vez, aunque ya no venga en la lista", () => {
    expect(queTermino([t("a", "corriendo")], [t("a", "hecho")])).toEqual(["a"]);
    expect(queTermino([t("a", "hecho")], [])).toEqual([]);
    expect(queTermino([t("a", "corriendo")], [])).toEqual(["a"]);
  });
  it("lo que ya estaba terminado al salir no es noticia", () => {
    expect(queTermino([], [t("a", "hecho"), t("b", "fallido")])).toEqual([]);
  });
  it("los pasos de un video se cuentan al final; el de otro video no lo frena", () => {
    const voz = deVideo("voz", "corriendo", "voz.regenerar");
    expect(queTermino([voz], [deVideo("voz", "hecho", "voz.regenerar"), deVideo("r", "pendiente", "render.final")])).toEqual([]);
    expect(queTermino([voz], [deVideo("r", "corriendo", "render.final", "v2")])).toEqual(["voz"]);
  });
  it("una tanda de tareas iguales se dice una vez, al terminar la última", () => {
    expect(queTermino([t("a", "corriendo"), t("b", "pendiente")], [t("b", "corriendo")])).toEqual([]);
    expect(queTermino([t("a", "corriendo"), t("b", "corriendo")], [])).toEqual(["b"]);
  });
  it("un fallo se dice enseguida, aunque quede algo por hacer", () => {
    expect(queTermino([t("a", "corriendo"), t("b", "pendiente")], [t("a", "fallido"), t("b", "corriendo")])).toEqual(["a"]);
  });
  it("lo que la persona detuvo o puso en pausa no se avisa", () => {
    expect(queTermino([t("a", "corriendo"), t("b", "corriendo", { tipo: "x.y" })], [t("a", "cancelado"), t("b", "pausado", { tipo: "x.y" })])).toEqual([]);
  });
});
