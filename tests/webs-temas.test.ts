/** Los estilos de las webs: se leen bien, traen su letra y salen según el negocio (docs/DECISIONES.md, Hallmark). */
import { describe, expect, it } from "vitest";
import en from "../mensajes/en/invitaciones.json";
import es from "../mensajes/es/invitaciones.json";
import { contraste, leerColor } from "@/lib/colores-marca";
import { esFamiliaLocal } from "@/lib/fuentes-letra";
import { IDS_PRESET } from "@/lib/perfil";
import { ESTILOS, temasPara } from "@/lib/webs/catalogo";
import { claridadDe } from "@/lib/webs/claridad";
import { TEMAS } from "@/lib/webs/esquema";
import { acentos, hojaEstilos } from "@/lib/webs/estilos-css";
import { mezclar } from "@/lib/webs/aspecto";
import { tenir, tonosMalla } from "@/lib/webs/malla";

const razon = (a: string, b: string) => contraste(leerColor(a)!, leerColor(b)!);

describe("estilos de las webs", () => {
  it.each(TEMAS)("«%s» se lee bien, trae su letra y tiene nombre en los dos idiomas", (id) => {
    const t = ESTILOS[id];
    for (const fondo of [t.fondo, t.superficie]) for (const letra of [t.tinta, t.tenue]) expect(razon(letra, fondo), `${letra} sobre ${fondo}`).toBeGreaterThanOrEqual(4.5);
    for (const f of [t.titulos, t.texto]) expect(esFamiliaLocal(f), f).toBe(true);
    // La franja que contrasta y los botones, con el color del estilo y con el del negocio.
    const franja = Object.fromEntries([.../\.sec\.f-oscura\{([^}]+)\}/.exec(hojaEstilos(t, undefined))![1]!.matchAll(/--([\w-]+):(#\w{6})/g)].map((m) => [m[1], m[2]!]));
    for (const letra of ["tinta", "tenue", "enlace"]) expect(razon(franja[letra]!, franja.fondo!), `franja ${letra}`).toBeGreaterThanOrEqual(4.5);
    expect(razon(franja["sobre-acento"]!, franja.acento!)).toBeGreaterThanOrEqual(4.5);
    for (const color of [undefined, "#c1121f", "#fefae0", "#052e16"]) {
      const a = acentos(t, color);
      expect(razon(a.sobreAcento, a.acento)).toBeGreaterThanOrEqual(4.5);
      expect(razon(a.enlace, t.fondo)).toBeGreaterThanOrEqual(4.5);
      expect(razon(a.acento, t.fondo), `botón ${color}`).toBeGreaterThanOrEqual(1.15);
    }
    for (const m of [es, en]) expect(m.catalogoWebs.estilos[id].nombre && m.catalogoWebs.estilos[id].descripcion).toBeTruthy();
  });

  it.each([undefined, "#c1121f", "#fefae0", "#052e16", "#0a84ff", "#ffe600", "#ffffff", "#000000"])("«Cristal» se lee sobre sus manchas y su vidrio con el color %s", (color) => {
    const t = tenir(ESTILOS.cristal, color);
    const { tonos, enlace } = tonosMalla(t, acentos(t, color).acento);
    for (const tono of [t.fondo, t.superficie, ...tonos, ...tonos.map((x) => mezclar(x, "#ffffff", 0.1))])
      for (const letra of [t.tinta, t.tenue, enlace]) expect(razon(letra, tono), `${letra} sobre ${tono}`).toBeGreaterThanOrEqual(4.5);
    expect(hojaEstilos(ESTILOS.cristal, color)).toContain(`--enlace:${enlace}`);
  });

  it("recomienda por lo que hace el negocio, siempre lo mismo y sin repetirlo en todo el rubro", () => {
    const de = (nombre: string, preset: (typeof IDS_PRESET)[number], descripcion = "") => temasPara({ nombre, preset, descripcion })[0];
    expect(de("La Espiga", "restaurante", "Pan de masa madre")).toBe("huerta");
    expect(de("Fuerza", "servicios", "Gimnasio y entrenamiento")).toBe("cancha");
    expect(de("Dra. Mora", "servicios", "Clínica de nutrición")).toBe("consulta");
    // «compañía», «algunas» y «te» no son pistas: queda el orden del rubro.
    expect(temasPara({ nombre: "Lirio", preset: "belleza", descripcion: "Una compañía aparte: te damos algunas ideas" })).toEqual(temasPara({ nombre: "Lirio", preset: "belleza" }));
    expect(new Set(["Uno", "Dos", "Tres", "Cuatro", "Cinco", "Seis"].map((n) => de(n, "tienda"))).size).toBeGreaterThan(1);
    for (const preset of IDS_PRESET) {
      const lista = temasPara({ nombre: "Casa Quesada", preset });
      expect([...lista].sort()).toEqual([...TEMAS].sort());
      expect(lista).toEqual(temasPara({ nombre: "Casa Quesada", preset }));
    }
  });

  it("avisa de una cifra que parece prueba, no de un precio, un horario ni una dirección", () => {
    const aviso = (texto: string, tipo: "beneficios" | "precios" = "beneficios") => claridadDe({ id: "x", tipo, variante: "lista", datos: { titulo: "Hola", texto } });
    for (const t of ["Más de 500 clientes felices", "+300 familias", "98% de satisfacción", "1.200 clientes"]) expect(aviso(t)?.clave, t).toBe("cifra");
    for (const t of ["Desde ₡3.500", "Abrimos de 8 a 17", "A 200 metros del parque", "Escríbenos al +506 8888 8888"]) expect(aviso(t), t).toBeNull();
    expect(aviso("15% menos al año", "precios")).toBeNull();
  });
});
