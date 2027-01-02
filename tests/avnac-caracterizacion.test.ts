/** Fija lo que arma hoy disenoAvnac y lo que lee cambiosDesdeAvnac (refactor de complejidad): mismas salidas, mismas ramas. */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { cambiosDesdeAvnac, disenoAvnac, leerDisenoAvnac } from "@/lib/invitaciones/avnac";
import { basesDe } from "@/lib/invitaciones/compilar";
import { Entrada, Invitacion } from "@/lib/invitaciones/esquema";

const base = {
  tipo: "xv" as const, nombres: "Mariangel Campos Porras", fecha: "2030-02-20", hora: "12:00", zona: "America/Costa_Rica",
  lugar: { nombre: "Alajuela", direccion: "Salón Los Robles" }, whatsapp: "50688887777", regalos: "Lluvia de sobres", hashtag: "MariXV",
  dressCode: { estilo: "Formal", colores: ["#1f3d2b", "#c9a227"], evitar: "Blanco" },
};

function inv(x: Record<string, unknown> = {}, b: Record<string, unknown> = {}) {
  const { musicaEnlace: _m, plantilla: _p, ...resto } = Entrada.parse({ ...base, ...b });
  return Invitacion.parse({ ...resto, version: 1, slug: "xv-prueba-abc123", creada: "x", actualizada: "x", plantilla: "jardin", musica: { tipo: "ninguna" }, ...x });
}

const hash = (v: unknown) => createHash("sha1").update(JSON.stringify(v)).digest("hex");
const AHORA = Date.parse("2030-02-10T12:00:00Z");

describe("disenoAvnac (caracterización)", () => {
  const casos: [string, ReturnType<typeof inv>, { fotoB64?: string; qrB64?: string }][] = [
    ["jardin completo con QR", inv(), { qrB64: "iVBORw0KGgo=" }],
    ["vino-oro con foto", inv({ plantilla: "vino-oro", foto: "foto.webp" }), { fotoB64: "UklGRg==" }],
    ["minimal 24 h, sin dress ni regalos ni hashtag", inv({ plantilla: "minimal", formatoHora: "24" }, { regalos: undefined, hashtag: undefined, dressCode: { estilo: undefined, colores: [], evitar: undefined } }), {}],
    ["ocultas varias", inv({ ocultas: ["mensaje", "fecha", "cuenta", "lugar", "dress", "rsvp", "regalos", "comparte"] }), {}],
    ["boda", inv({}, { tipo: "boda", nombres: "Ana y Luis" }), { qrB64: "AAAA" }],
    ["cumpleaños", inv({ plantilla: "vino-oro" }, { tipo: "cumpleanos", nombres: "Sofía" }), {}],
  ];
  for (const [nombre, i, r] of casos) {
    it(nombre, () => {
      const d = disenoAvnac(i, r, AHORA);
      expect(d.pages.map((p) => `${p.id}:${p.objects.length}`)).toMatchSnapshot();
      expect(hash(d)).toMatchSnapshot();
    });
  }
  it("la fecha ya pasada deja 0 días y un día dice «día»", () => {
    const textos = (d: ReturnType<typeof disenoAvnac>) => d.pages.flatMap((p) => p.objects).flatMap((o) => (o.type === "text" ? [o.text] : []));
    expect(textos(disenoAvnac(inv(), {}, Date.parse("2031-01-01T00:00:00Z")))).toEqual(expect.arrayContaining(["0", "DÍAS"]));
    expect(textos(disenoAvnac(inv(), {}, Date.parse("2030-02-19T20:00:00Z")))).toEqual(expect.arrayContaining(["1", "DÍA"]));
  });
});

function comoLoGuardaAvnac(d: ReturnType<typeof disenoAvnac>) {
  return {
    kind: "avnac-multi-page-document", v: 1, currentPage: 0, pageNames: d.pages.map((p) => p.name),
    pages: d.pages.map((p) => ({
      v: 1, artboard: d.artboard, bg: p.bg,
      fabric: { objects: p.objects.map((o) => ({ avnacLayerId: o.id, avnacLayerName: o.name, type: o.type === "text" ? "textbox" : o.type, visible: o.visible, left: o.x, top: o.y, text: o.type === "text" ? o.text : undefined, fontFamily: o.type === "text" ? o.fontFamily : undefined, avnacFill: o.fill, fill: o.fill.color, avnacStroke: o.stroke, stroke: o.stroke.color, src: o.type === "image" ? o.src : undefined })) },
    })),
  };
}
type Guardado = ReturnType<typeof comoLoGuardaAvnac>;
const pieza = (g: Guardado, id: RegExp) => g.pages.flatMap((p) => p.fabric.objects).find((o) => id.test(o.avnacLayerId))!;

describe("cambiosDesdeAvnac (caracterización)", () => {
  it("sin cambios no hay nada", () => {
    const i = inv();
    const g = comoLoGuardaAvnac(disenoAvnac(i));
    expect(cambiosDesdeAvnac(i, leerDisenoAvnac(g)!)).toMatchSnapshot();
  });
  it("textos, colores, letras (válida e inválida), partes borradas y foto", () => {
    const i = inv({ foto: "foto.webp" });
    const g = comoLoGuardaAvnac(disenoAvnac(i, { fotoB64: "UklGRg==" }));
    pieza(g, /^mensaje--ed-saludo$/).text = "¡Te espero!";
    pieza(g, /^mensaje--ed-mensaje$/).text = "  \r\nOtro texto  ";
    pieza(g, /^portada--ed-pista$/).text = basesDe(i).pista!.toUpperCase();
    pieza(g, /^portada--ed-nombres$/).fontFamily = "Parisienne";
    pieza(g, /^mensaje--ed-mensaje$/).fontFamily = "Comic Sans MS";
    pieza(g, /^mensaje--tarjeta-\d+$/).avnacFill = { type: "solid", color: "#FFEEDD" };
    pieza(g, /^mensaje--ed-saludo$/).avnacFill = { type: "solid", color: "#654321" };
    pieza(g, /--marca-del-di-a-\d+$/).avnacStroke = { type: "solid", color: "#ABCDEF" };
    pieza(g, /^portada--foto-del-sobre-\d+$/).src = "data:image/png;base64,QUJD";
    const sinRegalos = { ...g, pages: g.pages.filter((p) => !p.fabric.objects.some((o) => o.avnacLayerId.startsWith("regalos--"))) };
    for (const o of sinRegalos.pages.flatMap((p) => p.fabric.objects)) if (o.avnacLayerId.startsWith("comparte--")) o.visible = false;
    expect(cambiosDesdeAvnac(i, leerDisenoAvnac(sinRegalos)!, "UklGRg==")).toMatchSnapshot();
    const mismaFoto = comoLoGuardaAvnac(disenoAvnac(i, { fotoB64: "UklGRg==" }));
    expect(cambiosDesdeAvnac(i, leerDisenoAvnac(mismaFoto)!, "UklGRg==").foto).toBeUndefined();
  });
  it("sin foto con foto-nombres, cambia letras de títulos válida y de texto válida", () => {
    const i = inv();
    const g = comoLoGuardaAvnac(disenoAvnac(i));
    pieza(g, /^portada--ed-nombres$/).fontFamily = "Parisienne";
    pieza(g, /^portada--ed-nombres$/).avnacFill = { type: "solid", color: "#123456" };
    pieza(g, /^mensaje--ed-mensaje$/).fontFamily = "Lora";
    pieza(g, /^portada--sobre-\d+$/).avnacFill = { type: "solid", color: "#111111" };
    pieza(g, /^portada--sello-\d+$/).avnacFill = { type: "solid", color: "#222222" };
    expect(cambiosDesdeAvnac(i, leerDisenoAvnac(g)!)).toMatchSnapshot();
  });
  it("un diseño sin marcas de Geeper se reconoce por el nombre de la capa y avisa", () => {
    const i = inv();
    const g = comoLoGuardaAvnac(disenoAvnac(i));
    for (const o of g.pages.flatMap((p) => p.fabric.objects)) o.avnacLayerId = `x${o.avnacLayerId.replace(/--/g, "_")}`;
    pieza(g, /^xmensaje_ed-saludo$/).text = "Hola de nuevo";
    const c = cambiosDesdeAvnac(i, leerDisenoAvnac(g)!);
    expect(c).toMatchSnapshot();
    expect(c.avisos.join(" ")).toMatch(/marcas de Geeper/);
  });
});
