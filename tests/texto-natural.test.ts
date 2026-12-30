import { describe, expect, it } from "vitest";
import { reconocerFrase } from "@/lib/frases-servidor";
import { frasesHechas, pideReacciones, sinInvisibles, textoNatural } from "@/lib/texto-natural";
import { arreglar, bloquea, revisarTexto } from "@/servicios/redes/revision-texto";

describe("texto natural", () => {
  it("quita lo que no se ve y deja enteros los emojis unidos y las banderas", () => {
    expect(sinInvisibles("Ho\u200Bla\u00A0Ana\uFEFF, pan\u200D casero\u{E0041}")).toBe("Hola Ana, pan casero");
    for (const t of ["👩‍🍳 cocina", "👨‍👩‍👧", "🏳️‍🌈", "🏴\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}", "❤️ ¿Qué tal? ñandú"]) expect(sinInvisibles(t)).toBe(t);
  });

  it.each([
    ["El pan — el de siempre — sale a las 6", "El pan, el de siempre, sale a las 6"],
    ["El pan—caliente", "El pan, caliente"],
    ["Así es —dijo ella—, y listo", "Así es, dijo ella, y listo"],
    ["Llegó tarde. — Ana", "Llegó tarde. Ana"],
    ["— Hola\n— ¿Qué tal?", "— Hola\n— ¿Qué tal?"],
    ["Abierto 9–18", "Abierto 9–18"],
  ])("cambia las rayas por comas: %s", (antes, despues) => expect(textoNatural(antes)).toBe(despues));

  it("señala frases hechas y no lo que se dice normalmente", () => {
    expect(frasesHechas("En el mundo actual, no es solo pan, es una experiencia. Lleva tu mesa al siguiente nivel")).toHaveLength(3);
    expect(frasesHechas("It’s not just bread, it’s a feeling")).toHaveLength(1);
    for (const t of ["Abrimos a las 6 y el pan sale caliente", "No es caro. Es pan de masa madre", "Así subo al siguiente nivelado"]) expect(frasesHechas(t), t).toEqual([]);
  });

  it("distingue pedir reacciones de invitar a conversar", () => {
    for (const t of ["Etiqueta a un amigo", "Dale like si te gustó", "Comenta SÍ y te lo mando", "Comenta PAN", "Tag a friend"]) expect(pideReacciones(t), t).toBe(true);
    for (const t of ["Comenta qué pan prefieres", "¿Qué pan comes los domingos?", "Comparte la mesa con alguien"]) expect(pideReacciones(t), t).toBe(false);
  });
});

describe("antes de publicar", () => {
  const p = { red: "facebook", titulo: "Pan\u200B", descripcion: "Un antes y un después. Dale like si te gusta" };

  it("avisa sin impedir publicar, y lo invisible se limpia con un toque", () => {
    const ps = revisarTexto(p);
    expect(ps.map((x) => x.id)).toEqual(["invisibles", "frases-hechas", "fb-pide-reacciones"]);
    expect(bloquea(ps)).toBe(false);
    expect(revisarTexto({ ...p, ...arreglar(p, "invisibles") }).map((x) => x.id)).not.toContain("invisibles");
    expect(revisarTexto({ ...p, red: "tiktok" }).map((x) => x.id)).not.toContain("fb-pide-reacciones");
  });

  it("cada aviso se puede decir en los dos idiomas", () => {
    for (const x of revisarTexto(p)) for (const f of [x.que, x.hacer, x.arreglo]) if (f) expect(reconocerFrase(f), f).not.toBeNull();
  });
});
