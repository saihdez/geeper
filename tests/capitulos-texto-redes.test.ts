import { describe, expect, it } from "vitest";
import { capitulos, marcaDeTiempo, textoCapitulos } from "@/lib/capitulos";
import type { Proyecto } from "@/lib/esquema";
import { descripcionPara, enlaceUsable, textoParaOtrasRedes } from "@/lib/texto-redes";
import { armarSugerencia, promptPublicacion, type DatosTexto } from "@/servicios/texto-publicacion";

/** Proyecto mínimo: una escena por duración, con su narración. */
function proyecto(duraciones: number[], o: { formato?: string; narracion?: (i: number) => string; textos?: object[] } = {}): Proyecto {
  const clips = duraciones.map((d, i) => ({ id: `c${i}`, escena: `e${i}`, rango: { inicio: 0, duracion: d } }));
  return {
    formato: o.formato ?? "16:9",
    textos: o.textos ?? [],
    pistas: [{ id: "voz", clips }, { id: "visual", clips }],
    escenas: Object.fromEntries(duraciones.map((_, i) => [`e${i}`, { id: `e${i}`, texto: o.narracion?.(i) ?? `Paso ${i + 1}. Y sigue.`, recortes: [] }])),
  } as unknown as Proyecto;
}

describe("capítulos de YouTube", () => {
  it("no hay en videos cortos ni verticales", () => {
    expect(capitulos(proyecto([30, 30, 30]))).toEqual([]);
    expect(capitulos(proyecto([60, 60, 60], { formato: "9:16" }))).toEqual([]);
  });

  it("junta escenas cortas: cada capítulo dura 10 s o más y el primero es 0:00", () => {
    const cs = capitulos(proyecto(Array<number>(50).fill(3)));
    expect(cs[0]).toEqual({ inicio: 0, nombre: "Paso 1" });
    for (let i = 1; i < cs.length; i++) expect(cs[i]!.inicio - cs[i - 1]!.inicio).toBeGreaterThanOrEqual(10);
    expect(150.3 - cs.at(-1)!.inicio).toBeGreaterThanOrEqual(10);
    expect(textoCapitulos(cs).startsWith("0:00 Paso 1\n0:")).toBe(true);
  });

  it("usa el rótulo de la escena y sin nombre corto no pone ninguno", () => {
    const larga = () => "Esta es una frase muy larga que no sirve como nombre de capítulo porque no termina nunca.";
    expect(capitulos(proyecto([50, 50, 50], { narracion: larga }))).toEqual([]);
    const textos = [0, 1, 2].map((i) => ({ texto: `Parte ${i + 1}`, inicio: i * 50 + 0.3, estilo: "titulo" }));
    expect(capitulos(proyecto([50, 50, 50], { narracion: larga, textos })).map((c) => c.nombre)).toEqual(["Parte 1", "Parte 2", "Parte 3"]);
  });

  it("con menos de 3 capítulos no pone ninguno, y escribe las horas", () => {
    expect(capitulos(proyecto([70, 70]))).toEqual([]);
    expect(marcaDeTiempo(3729)).toBe("1:02:09");
  });
});

const base: DatosTexto = { red: "youtube", guion: "Hacemos pan.", nombre: "Pan", duracion: 150 };
const respuesta = (descripcion: string) => JSON.stringify({ titulo: "Pan del día", descripcion, hashtags: ["pan"] });

describe("sugerencia con ciudad, enlace y capítulos", () => {
  it("la ciudad va en el pedido sólo si la hay", () => {
    expect(promptPublicacion(base)).not.toContain("ciudad");
    expect(promptPublicacion({ ...base, ciudad: "Mérida" })).toContain("«Mérida»");
  });

  it("pega el enlace al final en YouTube, no en TikTok, y quita los que invente el modelo", () => {
    const enlace = "https://pan.example";
    const yt = armarSugerencia(respuesta("Ven a verlo en https://inventado.example hoy."), { ...base, enlace });
    expect(yt.descripcion.endsWith(`#pan\n\n${enlace}`)).toBe(true);
    expect(yt.descripcion).not.toContain("inventado");
    expect(armarSugerencia(respuesta("Ven."), { ...base, red: "tiktok", enlace }).descripcion).not.toContain(enlace);
  });

  it("si no entra en los bytes de YouTube, saca los capítulos y conserva el enlace", () => {
    const s = armarSugerencia(respuesta("ñandú ".repeat(700)), { ...base, enlace: "https://pan.example", capitulos: "0:00 Uno\n0:50 Dos\n1:40 Tres" });
    expect(new TextEncoder().encode(s.descripcion).length).toBeLessThanOrEqual(5000);
    expect(s.descripcion).not.toContain("0:00");
    expect(s.descripcion.endsWith("https://pan.example")).toBe(true);
  });
});

describe("llevar el texto a otras redes", () => {
  it("ignora el enlace del perfil genérico", () => {
    expect(enlaceUsable("-")).toBeUndefined();
    expect(enlaceUsable(" wa.me/52 ")).toBe("wa.me/52");
  });

  it("agrega el enlace en YouTube y Facebook y quita el párrafo suelto en las demás", () => {
    const e = "https://pan.example";
    expect(descripcionPara("facebook", "Hola", e)).toBe(`Hola\n\n${e}`);
    expect(descripcionPara("youtube", `Hola\n\n${e}`, e)).toBe(`Hola\n\n${e}`);
    expect(descripcionPara("tiktok", `Hola\n\n${e}`, e)).toBe("Hola");
    expect(descripcionPara("instagram", `Escribe a ${e} hoy`, e)).toBe(`Escribe a ${e} hoy`);
    expect(textoParaOtrasRedes("Pan", "Hola", e)).toBe(`Pan\n\nHola\n\n${e}`);
  });
});
