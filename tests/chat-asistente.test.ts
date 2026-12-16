import { describe, expect, it } from "vitest";
import { buscarAcciones, intencion, limpiarRespuestaChat, PedidoChat, promptChat, type AccionChat } from "@/lib/chat-asistente";
import { DESTINOS } from "@/lib/destinos";
import en from "../mensajes/en.json";
import es from "../mensajes/es.json";

/** Las del editor (acciones-proyecto.ts) y las secciones, como las ve el chat. */
const ACCIONES: AccionChat[] = [
  { id: "render", grupo: "Este proyecto", titulo: "Crear el video", palabras: "render renderizar exportar generar terminar control calidad qc revision" },
  { id: "silencios", grupo: "Este proyecto", titulo: "Acortar silencios largos", palabras: "pausas quitar silencio ritmo" },
  { id: "muletillas", grupo: "Este proyecto", titulo: "Quitar muletillas (eh, em, mmm…)", palabras: "muletillas relleno eh este" },
  { id: "formato:16:9", grupo: "Este proyecto", titulo: "Cambiar a horizontal 16:9 (YouTube)", palabras: "formato tamaño 16:9 horizontal youtube ancho pantalla" },
  { id: "voz", grupo: "Este proyecto", titulo: "Regenerar la voz de todo el guion", palabras: "voz audio narracion locucion tts" },
  ...DESTINOS.map((d) => ({ id: `ir:${d.ruta}`, grupo: "Ir a", titulo: es.destinos[d.id].titulo, palabras: es.destinos[d.id].palabras })),
];
const primera = (m: string) => buscarAcciones(m, ACCIONES)[0]?.id;

describe("chat del asistente: entender sin IA", () => {
  it.each([
    ["quita los silencios", "silencios"],
    ["quiero quitar las muletillas por favor", "muletillas"],
    ["ponlo horizontal para youtube", "formato:16:9"],
    ["sacar clips de un directo largo", "ir:/clips"],
    ["quiero un avatar que presente", "ir:/avatares"],
    ["crea el video", "render"],
    ["cambia la voz", "voz"],
    ["hacer una invitación de cumpleaños", "ir:/invitaciones/nueva"],
  ])("«%s» → %s", (mensaje, id) => {
    expect(primera(mensaje)).toBe(id);
  });

  it("lo que no tiene que ver con Geeper no encuentra nada", () => {
    expect(buscarAcciones("receta de pizza napolitana", ACCIONES)).toEqual([]);
    expect(buscarAcciones("por favor", ACCIONES)).toEqual([]);
  });

  it("reconoce saludos, agradecimientos, pedidos de consejo y de ayuda", () => {
    expect(intencion("hola")).toBe("saludo");
    expect(intencion("¡Gracias!")).toBe("gracias");
    expect(intencion("¿Qué le falta a mi video?")).toBe("recomendar");
    expect(intencion("qué hago ahora")).toBe("recomendar");
    expect(intencion("¿qué puedes hacer?")).toBe("ayuda");
    expect(intencion("quita los silencios")).toBeNull();
  });
});

describe("chat del asistente: en inglés", () => {
  const ACTIONS: AccionChat[] = [
    { id: "silencios", grupo: "This project", titulo: "Shorten long silences", palabras: "pauses remove silence rhythm" },
    { id: "formato:16:9", grupo: "This project", titulo: "Switch to horizontal 16:9 (YouTube)", palabras: "format size 16:9 horizontal youtube wide screen" },
    ...DESTINOS.map((d) => ({ id: `ir:${d.ruta}`, grupo: "Go to", titulo: `Go to ${en.destinos[d.id].titulo}`, palabras: `${en.destinos[d.id].titulo} ${en.destinos[d.id].palabras}` })),
  ];
  const first = (m: string) => buscarAcciones(m, ACTIONS)[0]?.id;

  it("las sugerencias que muestra el chat llevan a algo", () => {
    const [falta, nuevo, clips, puedes] = en.asistente.sugerenciasInicio;
    expect(intencion(falta!)).toBe("recomendar");
    expect(first(nuevo!)).toBe("ir:/nuevo");
    expect(first(clips!)).toBe("ir:/clips");
    expect(intencion(puedes!)).toBe("ayuda");
    const [faltaEste, silencios, horizontal] = en.asistente.sugerenciasProyecto;
    expect(intencion(faltaEste!)).toBe("recomendar");
    expect(first(silencios!)).toBe("silencios");
    expect(first(horizontal!)).toBe("formato:16:9");
  });

  it("reconoce saludos y agradecimientos", () => {
    expect(intencion("hi")).toBe("saludo");
    expect(intencion("Hello there")).toBe("saludo");
    expect(intencion("thanks!")).toBe("gracias");
    expect(intencion("help")).toBe("ayuda");
  });

  it("las sugerencias en español también llevan a algo", () => {
    expect(primera(es.asistente.sugerenciasInicio[1]!)).toBe("ir:/nuevo");
    expect(primera(es.asistente.sugerenciasInicio[2]!)).toBe("ir:/clips");
  });
});

describe("chat del asistente: con la IA local", () => {
  const pedido = PedidoChat.parse({
    mensaje: "¿cómo hago que se vea más profesional?",
    pagina: "Editor del proyecto «Faros»",
    acciones: ACCIONES.slice(0, 3).map(({ id, titulo }) => ({ id, titulo })),
    recomendaciones: ["Pon el gancho escrito en los primeros 2,6 s"],
  });

  it("el prompt lleva la página, las recomendaciones y los ids que puede usar", () => {
    const p = promptChat(pedido);
    expect(p).toContain("Editor del proyecto «Faros»");
    expect(p).toContain("- silencios: Acortar silencios largos");
    expect(p).toContain("«Pon el gancho escrito");
    expect(p.trimEnd().endsWith('{"respuesta": "tu respuesta", "acciones": ["id", ...]}')).toBe(true);
  });

  it("sólo deja acciones que existen: la IA no puede inventar botones", () => {
    const r = limpiarRespuestaChat({ respuesta: "  Acorta las pausas.\n", acciones: ["silencios", "borrar-todo", "silencios", "render", "muletillas", "voz"] }, ["silencios", "render", "muletillas"]);
    expect(r).toEqual({ respuesta: "Acorta las pausas.", acciones: ["silencios", "render", "muletillas"] });
    expect(limpiarRespuestaChat({ respuesta: "", acciones: [] }, []).respuesta).toMatch(/No tengo/);
  });

  it("rechaza pedidos demasiado grandes", () => {
    expect(() => PedidoChat.parse({ ...pedido, mensaje: "x".repeat(501) })).toThrow();
  });
});
