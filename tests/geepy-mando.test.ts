import { afterEach, describe, expect, it, vi } from "vitest";
import { mandoHablado } from "@/lib/geepy-mando";
import { pasarVoz, soltarVoz, tomarVoz, vozPasada } from "@/components/voz-relevo";

describe("lo que manda sobre la conversación", () => {
  it.each(["Para.", "para eso", "Para esta.", "¡Detente!", "No, para ya", "Stop, please", "Cancélalo"])("para: %s", (x) => expect(mandoHablado(x)).toBe("para"));
  it.each(["Adiós.", "Gracias, eso es todo", "Hasta luego, Geepy", "Okay, goodbye", "That's all, thanks"])("se despide: %s", (x) => expect(mandoHablado(x)).toBe("adios"));
  it.each(["Para el video de mañana pon música", "¿Para qué sirve Clips?", "Gracias", "Cancela la publicación del lunes", "Nada", "", "Haz un video que diga adiós"])("es un pedido: «%s»", (x) =>
    expect(mandoHablado(x)).toBeNull());
});

describe("una sola conversación por voz", () => {
  afterEach(() => vi.useRealTimers());
  it("empezar otra termina la anterior: nunca dos micrófonos", () => {
    const a = vi.fn(), b = vi.fn();
    tomarVoz(a);
    tomarVoz(b);
    expect(a).toHaveBeenCalledOnce();
    expect(b).not.toHaveBeenCalled();
    soltarVoz(b);
  });
  it("sigue en el programa sólo si se estaba hablando, una vez y por poco tiempo", () => {
    vi.useFakeTimers();
    pasarVoz();
    expect(vozPasada()).toBe(false);
    const a = vi.fn();
    tomarVoz(a);
    pasarVoz();
    expect(a).toHaveBeenCalledOnce();
    expect(vozPasada()).toBe(true);
    expect(vozPasada()).toBe(false);
    tomarVoz(a);
    pasarVoz();
    vi.advanceTimersByTime(3 * 60_000);
    expect(vozPasada()).toBe(false);
  });
});
