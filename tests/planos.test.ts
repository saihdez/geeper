import { describe, expect, it } from "vitest";
import { compilar } from "@/lib/compilador";
import { aplicarEdicion } from "@/lib/ediciones";
import { validarProyecto } from "@/lib/esquema";
import { PLANTILLAS_INICIALES } from "@/lib/plantillas";
import { PLANOS, TIPOS_PLANO } from "@/lib/planos-catalogo";
import { proyectoDePrueba } from "./fixtures";

const plantilla = PLANTILLAS_INICIALES[0]!.datos;
const html = (p: ReturnType<typeof proyectoDePrueba>) => compilar(p, plantilla, "/m.wav", "/p").html;

/** Proyecto con dos capturas sueltas para los planos. */
function conImagenes() {
  const p = proyectoDePrueba();
  for (const i of [1, 2]) p.assets[`cap-${i}`] = { ...p.assets["clip-01"]!, id: `cap-${i}`, tipo: "imagen", ruta: `assets/cap-${i}.png` };
  return validarProyecto(p);
}

const base = { inicio: 0, duracion: 3, puntos: [] as string[] };

describe("planos de lanzamiento", () => {
  it("hay 6 y cada uno dice cuándo conviene", () => {
    expect(TIPOS_PLANO).toHaveLength(6);
    for (const t of TIPOS_PLANO) expect(PLANOS[t].cuando.length).toBeGreaterThan(20);
  });

  it("sin planos el HTML no cambia", () => {
    expect(html(proyectoDePrueba())).not.toContain("plano");
  });

  it("cada tipo se compila con lo escrito y nada más, y todo lo que se anima existe", () => {
    let p = conImagenes();
    const pedidos = [
      { tipo: "titulo" as const, titulo: "Agenda sin llamadas", puntos: ["Para barberías"] },
      { tipo: "tarjeta" as const, titulo: "Plan tienda", puntos: ["Pedidos", "Cobros"], imagenes: ["cap-1"] },
      { tipo: "selector" as const, titulo: "¿Qué haces hoy?", puntos: ["Cobrar", "Anotar"] },
      { tipo: "rejilla" as const, titulo: "Todo junto", imagenes: ["cap-1", "cap-2"] },
      { tipo: "barras" as const, titulo: "Minutos por pedido", datos: [{ nombre: "Antes", valor: 12.5 }, { nombre: "Ahora", valor: 3 }] },
      { tipo: "cierre" as const, titulo: "Pruébalo", puntos: ["Entra"] },
    ];
    pedidos.forEach((x, i) => { p = aplicarEdicion(p, { tipo: "agregarPlano", plano: { ...base, ...x, inicio: i } }); });
    const comp = compilar(p, plantilla, "/m.wav", "/p");
    expect(comp.html.match(/class="clip plano"/g)).toHaveLength(6);
    expect(comp.html).toContain(">12,5<");
    expect(comp.html).not.toContain("Ejemplo");
    expect(Object.keys(comp.archivos)).toContain("assets/cap-2.png");
    const anims = JSON.parse(/const ANIMS = (.*);\n/.exec(comp.html)![1]!) as { id: string; t: number }[];
    for (const a of anims) expect(comp.html, a.id).toContain(`id="${a.id}"`);
  });

  it("rechaza lo incompleto, y quitar devuelve el proyecto a como estaba", () => {
    const p = conImagenes();
    const agregar = (x: object) => aplicarEdicion(p, { tipo: "agregarPlano", plano: { ...base, tipo: "rejilla", titulo: "x", ...x } });
    expect(() => agregar({ imagenes: ["cap-1"] })).toThrow(/imágenes/);
    expect(() => agregar({ imagenes: ["cap-1", "clip-01"] })).toThrow(/no está/);
    expect(() => agregar({ tipo: "barras" })).toThrow(/cifras/);
    const con = agregar({ imagenes: ["cap-1", "cap-2"] });
    expect(Object.keys(con.assets)).toContain("cap-1");
    expect(aplicarEdicion(con, { tipo: "quitarPlano", id: "plano-1" }).planos).toBeUndefined();
  });
});
