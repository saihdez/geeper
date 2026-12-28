import { describe, expect, it } from "vitest";
import { filtrar, type AccionPaleta } from "@/components/paleta";
import { DESTINOS, destinoActual, pestanasDe } from "@/lib/destinos";
import en from "../mensajes/en.json";
import es from "../mensajes/es.json";

const irA: AccionPaleta[] = DESTINOS.map((d) => ({ id: d.ruta, ...es.destinos[d.id], grupo: "Ir a", palabras: es.destinos[d.id].palabras, hacer: () => {} }));
const goTo: AccionPaleta[] = DESTINOS.map((d) => ({ id: d.ruta, ...en.destinos[d.id], grupo: "Go to", hacer: () => {} }));

describe("secciones de la barra y del buscador", () => {
  it("el buscador encuentra Clips, Avatares y Workflows (antes respondía «No encontré nada»)", () => {
    expect(filtrar(irA, "clips")[0]?.id).toBe("/clips");
    expect(filtrar(irA, "avatares")[0]?.id).toBe("/avatares");
    expect(filtrar(irA, "workflows")[0]?.id).toBe("/workflows");
    expect(filtrar(irA, "estilos del canal")[0]?.id).toBe("/negocios");
    expect(filtrar(irA, "como les fue")[0]?.id).toBe("/resultados");
    expect(filtrar(irA, "  ").length).toBe(DESTINOS.length);
  });

  it("marca la sección actual, también dentro de sus páginas", () => {
    expect(destinoActual("/")?.ruta).toBe("/");
    expect(destinoActual("/proyectos/faros")?.ruta).toBe("/biblioteca");
    expect(destinoActual("/videos")?.ruta).toBe("/biblioteca");
    expect(destinoActual("/anuncios/abc")?.ruta).toBe("/anuncios");
    expect(destinoActual("/clipsx")).toBeNull();
    expect(destinoActual("/trabajos")?.ruta).toBe("/trabajos");
  });

  it("en inglés el buscador encuentra las secciones por su nombre y sus palabras", () => {
    expect(filtrar(goTo, "clips")[0]?.id).toBe("/clips");
    expect(filtrar(goTo, "settings")[0]?.id).toBe("/configuracion");
    expect(filtrar(goTo, "remove background")[0]?.id).toBe("/fondo");
    expect(filtrar(goTo, "how did it go")[0]?.id).toBe("/resultados");
    expect(filtrar(goTo, "language")[0]?.id).toBe("/configuracion");
  });

  it("cada sección tiene nombre y palabras en cada idioma, y nada sobra", () => {
    const ids = DESTINOS.map((d) => d.id).sort();
    expect(Object.keys(es.destinos).sort()).toEqual(ids);
    expect(Object.keys(en.destinos).sort()).toEqual(ids);
  });

  it("las páginas que comparten entrada salen como pestañas, sólo en la portada de cada una", () => {
    const de = (ruta: string) => pestanasDe(ruta).map((d) => d.ruta);
    const tresD = ["/escenas-3d", "/foto-a-3d", "/lugar-3d", "/modelos-3d"];
    for (const r of tresD) expect(de(r), r).toEqual(tresD);
    const video = ["/nuevo", "/video-modelo", "/foto-a-video", "/one-shot", "/clips", "/grabar", "/editar/video", "/editar/textos"];
    for (const r of video) expect(de(r), r).toEqual(video);
    const imagen = ["/imagen", "/tablero", "/editar/foto", "/fondo", "/angulos", "/elementos", "/varias-fotos", "/fotos-de-video", "/editar/portada"];
    for (const r of imagen) expect(de(r), r).toEqual(imagen);
    expect(de("/resultados")).toEqual(["/cuentas", "/resultados", "/que-funciona"]);
    expect(de("/webs")).toEqual(["/webs/nueva", "/invitaciones/nueva"]);
    expect(de("/sistema")).toEqual(["/configuracion", "/sistema"]);
    expect(de("/media")).toEqual(["/media", "/programas"]);
    for (const r of ["/", "/clips/abc", "/trabajos", "/tv", "/sistema/web"]) expect(de(r), r).toEqual([]);
  });

  it("ninguna entrada abre otra app de una: primero va una página de Geeper", () => {
    for (const d of DESTINOS) expect(d.ruta, d.id).not.toMatch(/^\/media\/./);
  });

  it("no repite rutas", () => {
    expect(new Set(DESTINOS.map((d) => d.ruta)).size).toBe(DESTINOS.length);
  });
});
