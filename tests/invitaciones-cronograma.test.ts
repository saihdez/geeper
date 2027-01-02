import { describe, expect, it } from "vitest";
import { compilar, basesDe } from "@/lib/invitaciones/compilar";
import {
  cronogramaDeIa,
  CronogramaIa,
  cronogramaDeTexto,
  cronogramaPulido,
  cronogramaSugerido,
  horaDeTexto,
  normalizarCronograma,
  ordenarMomentos,
  promptCronograma,
  type PedidoCronograma,
} from "@/lib/invitaciones/cronograma";
import { Entrada, Invitacion, TIPOS, type Momento } from "@/lib/invitaciones/esquema";
import { entradaDeRespuesta, mezclarConInvitacion, PREGUNTAS } from "@/servicios/invitaciones/formularios";
import { esquemaParaOllama } from "@/servicios/llm-local";

const base = {
  tipo: "xv" as const, nombres: "Mariangel", fecha: "2030-02-20", hora: "19:00", zona: "America/Mexico_City",
  lugar: { nombre: "Jardín Real" }, whatsapp: "525512345678",
};
/** Momentos como los escribe la gente (sin `detalle`) en una invitación ya leída. */
const cr = (m: Momento[]) => m as Invitacion["cronograma"];
function inv(x: Partial<Invitacion> = {}): Invitacion {
  const { musicaEnlace: _m, plantilla: _p, ...resto } = Entrada.parse(base);
  return Invitacion.parse({ ...resto, version: 1, slug: "xv-prueba-abc123", creada: "x", actualizada: "x", plantilla: "vino-oro", musica: { tipo: "ninguna" }, ...x });
}

describe("cronograma", () => {
  it("lee horas como las escribe la gente", () => {
    expect(["7:30 pm", "19.30", "19 h", "7 p. m.", "12 am", "25:00"].map(horaDeTexto)).toEqual(["19:30", "19:30", "19:00", "19:00", "00:00", undefined]);
  });

  it("ordena por hora con la madrugada al final", () => {
    const m = ordenarMomentos([{ hora: "01:00" }, { hora: "18:30" }, { hora: "22:00" }, { hora: "19:00" }], "19:00");
    expect(m.map((x) => x.hora)).toEqual(["18:30", "19:00", "22:00", "01:00"]);
  });

  it("lee el texto de Google Forms: una línea por momento, detalle y horas sin am/pm de noche", () => {
    const c = cronogramaDeTexto("19:00 Ceremonia\n8:30 Cena - en el jardín\n12:30 Pastel, 1:00 Tornafiesta\nsin hora", "19:00");
    expect(c).toEqual([
      { hora: "19:00", titulo: "Ceremonia", detalle: undefined, icono: "ceremonia" },
      { hora: "20:30", titulo: "Cena", detalle: "En el jardín", icono: "cena" },
      { hora: "00:30", titulo: "Pastel", detalle: undefined, icono: "pastel" },
      // Una línea sin hora es detalle del momento anterior.
      { hora: "01:00", titulo: "Tornafiesta", detalle: "Sin hora", icono: "despedida" },
    ]);
    // «7:00 Ambiente» no es de la mañana ni «21 Hora loca» es «21 h».
    expect(cronogramaDeTexto("7:00 Ambiente\n21 Hora loca", "19:00").map((m) => `${m.hora} ${m.titulo}`)).toEqual(["19:00 Ambiente", "21:00 Hora loca"]);
  });

  it("lee un cronograma pegado de organizador: rayas, viñetas, encabezados sin hora y mayúsculas", () => {
    const texto = [
      "15 AÑOS", "Mariangel Campos (CUMPLEAÑEROS)", "RECEPCIÓN", "Plaza Bella", "4:00p.m. / 20 de Febrero 2027", "",
      "__4:00p.m__ LLEGADA INVITADOS",
      "__4:30p.m. INICIO COCTEL DE BIENVENIDA ( DAIKIRI DE FRESA Y MARACUYA) Y SHOT DE CEVICHE",
      "• TELEFONO PARA MENSAJES", "2 PERSONAJES DE FANTASIA (SILBAWAK)",
      "__ 5:50p.m.__  CENA (FOTOS POR MESA)  MUSICA CON SAX",
      "__ 9:00p.m___ Salida caliente / Tipo estación (autoservicio) SOPA AZTECA",
      "__9:30p.m___ Comparsa (SILBAWAK)", "__ 10:30p.m___ Cierre",
    ].join("\n");
    const c = cronogramaDeTexto(texto, "16:00");
    expect(c.map((m) => `${m.hora} ${m.titulo} ${m.icono}`)).toEqual([
      "16:00 Llegada invitados llegada", "16:30 Inicio coctel de bienvenida coctel", "17:50 Cena cena",
      "21:00 Salida caliente cena", "21:30 Comparsa sorpresa", "22:30 Cierre despedida",
    ]);
    expect(c[1]!.detalle).toBe("Daikiri de fresa y maracuya y shot de ceviche · Telefono para mensajes · 2 personajes de fantasia (silbawak)");
    expect(c[3]!.detalle).toBe("Tipo estación autoservicio sopa azteca");
  });

  it("al pasar un texto con IA, el prompt pide quitar notas internas y sólo usa sus horas", () => {
    const momentos = cronogramaDeTexto("4:00 p.m. Llegada\n5:30 p.m. Bienvenida\n• dar espacio para cambiarse", "16:00");
    const pedido: PedidoCronograma = { modo: "texto", texto: "4:00 p.m. Llegada…", tipo: "xv", hora: "16:00", duracionHoras: 6, nombres: "Mariangel", momentos };
    expect(promptCronograma(pedido)).toMatch(/notas internas/);
    expect(promptCronograma(pedido)).toMatch(/16:00, 17:30/);
    const c = cronogramaDeIa({ momentos: [
      { hora: "16:00", titulo: "Llegada de invitados", icono: "llegada" },
      { hora: "17:30", titulo: "Desfile de Mariangel", icono: "entrada" },
      { hora: "17:30", titulo: "Vals con papá", icono: "vals" },
      { hora: "17:40", titulo: "Hora inventada" },
    ] }, pedido);
    expect(c.map((m) => `${m.hora} ${m.titulo}`)).toEqual(["16:00 Llegada de invitados", "17:30 Desfile de Mariangel", "17:30 Vals con papá"]);
  });

  it("sugiere uno típico de cada tipo que cabe en la duración", () => {
    for (const tipo of TIPOS) {
      const c = cronogramaSugerido(tipo, "18:00", 5);
      expect(c.length).toBeGreaterThanOrEqual(4);
      expect(c[0]!.hora).toBe("18:00");
      expect(c.every((m) => m.icono)).toBe(true);
      expect(() => Entrada.parse({ ...base, cronograma: c })).not.toThrow();
    }
  });

  it("limpia: sin repetidos, sin vacíos, máximo 12", () => {
    const muchos = Array.from({ length: 20 }, (_, i) => ({ hora: `${String(10 + (i % 10)).padStart(2, "0")}:00`, titulo: i < 10 ? `paso ${i}` : `paso ${i - 10}` }));
    const c = normalizarCronograma([...muchos, { hora: "", titulo: "x" }, { hora: "10:00", titulo: "" }], "10:00");
    expect(c).toHaveLength(10);
    expect(c[0]!.titulo).toBe("Paso 0");
  });

  describe("con IA", () => {
    const pedido: PedidoCronograma = {
      modo: "mejorar", tipo: "xv", hora: "19:00", duracionHoras: 6, nombres: "Mariangel", lugar: "Jardín Real",
      momentos: [{ hora: "19:00", titulo: "recepcion" }, { hora: "21:00", titulo: "cena" }],
    };

    it("el esquema entra en la gramática de Ollama y el prompt lleva las reglas", () => {
      expect(() => esquemaParaOllama(CronogramaIa)).not.toThrow();
      expect(promptCronograma(pedido)).toMatch(/NO cambies las horas/);
      expect(promptCronograma({ ...pedido, modo: "sugerir", momentos: [] })).toMatch(/Entre 4 y 8 momentos/);
    });

    it("al mejorar, respeta las horas: lo que la IA inventa se descarta y lo que quitó vuelve", () => {
      const c = cronogramaDeIa({ momentos: [
        { hora: "19:00", titulo: "Bienvenida al bosque", icono: "llegada", detalle: "Te esperamos en el jardín" },
        { hora: "20:00", titulo: "Inventado", icono: "baile" },
        { hora: "21:00", titulo: "Cena", icono: "no-existe" },
      ] }, pedido);
      expect(c).toEqual([
        { hora: "19:00", titulo: "Bienvenida al bosque", detalle: "Te esperamos en el jardín", icono: "llegada" },
        { hora: "21:00", titulo: "Cena", detalle: undefined, icono: "cena" },
      ]);
      const sinUno = cronogramaDeIa({ momentos: [{ hora: "19:00", titulo: "Bienvenida" }] }, pedido);
      expect(sinUno.map((m) => m.hora)).toEqual(["19:00", "21:00"]);
    });

    it("sin IA, pulir pone mayúscula e íconos", () => {
      expect(cronogramaPulido(pedido)).toEqual([
        { hora: "19:00", titulo: "Recepcion", detalle: undefined, icono: "llegada" },
        { hora: "21:00", titulo: "Cena", detalle: undefined, icono: "cena" },
      ]);
    });
  });

  it("llega desde Google Forms y, al pasar a otra invitación, sólo lo reemplaza si el cliente lo contestó", () => {
    const preguntas = Object.fromEntries(PREGUNTAS.map((p, i) => [p.campo, `q${i}`]));
    const r = (v: Record<string, string>) => ({ responseId: "r1", answers: Object.fromEntries(Object.entries(v).map(([c, val]) => [preguntas[c], { questionId: preguntas[c], textAnswers: { answers: [{ value: val }] } }])) });
    const { entrada, contestados } = entradaDeRespuesta({ preguntas, zona: "America/Mexico_City" }, r({ hora: "19:00", cronograma: "19:00 Recepción\n9 Vals" }));
    expect(entrada.cronograma).toEqual([
      { hora: "19:00", titulo: "Recepción", detalle: undefined, icono: "llegada" },
      { hora: "21:00", titulo: "Vals", detalle: undefined, icono: "vals" },
    ]);
    const previa = inv({ cronograma: cr([{ hora: "20:00", titulo: "Cena" }]) });
    expect(mezclarConInvitacion(previa, entrada, contestados).cronograma).toEqual(entrada.cronograma);
    const sin = entradaDeRespuesta({ preguntas, zona: "America/Mexico_City" }, r({ hora: "19:00" }));
    expect(mezclarConInvitacion(previa, sin.entrada, sin.contestados).cronograma).toEqual([{ hora: "20:00", titulo: "Cena" }]);
  });

  it("las horas en 12 o 24 horas, en el itinerario y en la fecha", () => {
    const i = inv({ hora: "16:00", cronograma: cr([{ hora: "16:00", titulo: "Llegada" }, { hora: "00:30", titulo: "Pastel" }]) });
    const doce = compilar(i, { fuentesCss: "" }).html;
    expect(doce).toContain(">4:00<i>p.m.</i></time>");
    expect(doce).toContain(">12:30<i>a.m.</i></time>");
    const veinticuatro = compilar({ ...i, formatoHora: "24" }, { fuentesCss: "" }).html;
    expect(veinticuatro).toContain(">16:00</time>");
    expect(veinticuatro).toContain(">00:30</time>");
    expect(veinticuatro).not.toContain("p.m.");
    expect(basesDe({ ...i, formatoHora: "24" }).hora).toBe("16:00");
  });

  it("en la página: línea de tiempo en orden, con íconos, textos corregibles y que se puede ocultar", () => {
    const i = inv({ cronograma: cr([
      { hora: "01:00", titulo: "Tornafiesta", icono: "despedida" },
      { hora: "19:00", titulo: "Recepción", detalle: "Te esperamos en el jardín", icono: "llegada" },
      { hora: "21:30", titulo: "Vals" },
    ]) });
    const { html } = compilar(i, { fuentesCss: "" });
    expect(html).toContain('class="crono"');
    expect(html).toContain("Itinerario");
    const orden = ["Recepción", "Vals", "Tornafiesta"].map((t) => html.indexOf(t));
    expect(orden).toEqual([...orden].sort((a, b) => a - b));
    expect(html).toContain('datetime="21:30"');
    expect(html).toContain("Te esperamos en el jardín");
    expect(basesDe(i)).toMatchObject({ cronograma: "Itinerario", "crono-0": "Recepción", "crono-0-detalle": "Te esperamos en el jardín", "crono-2": "Tornafiesta" });
    expect(compilar(inv(), { fuentesCss: "" }).html).not.toContain('class="crono"');
    expect(compilar({ ...i, ocultas: ["cronograma"] }, { fuentesCss: "" }).html).not.toContain('class="crono"');
  });
});
