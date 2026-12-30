import { describe, expect, it } from "vitest";
import { conTitulosOriginales, fechasDeCanal, leerShorts, titulosEnEspanol } from "@/lib/anuncios/espia";
import { comienzoDe, comprobar, conCambios, copiaDe, largoDe, losQueDestacan, medir, paraLaIA, patrones, pideDe, preguntasDe, primeraFrase, Referentes, type Pieza } from "@/lib/referentes";

const AHORA = Date.parse("2026-12-28T12:00:00Z");
const VIEJO = AHORA / 1000 - 30 * 86_400;
const pieza = (texto: string, valor: number | null, x: Partial<Pieza> = {}): Pieza => ({ url: `https://x.test/${encodeURIComponent(texto)}-${valor}`, texto, valor, fecha: VIEJO, duracion: 20, ...x });
const cuenta = (nombre: string, piezas: Pieza[], red = "tiktok") => ({ red, url: `https://x.test/${nombre}`, nombre, piezas });
const veces = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

/** Dos cuentas de tamaño muy distinto donde las preguntas destacan siempre y las cifras nunca. */
const muestra = (preguntas = 8) => Referentes.parse({
  cuentas: [1, 1000].map((escala, c) => cuenta(`@c${c}`, [
    ...veces(preguntas / 2, (i) => pieza(`¿Sabes por qué pasa ${i}?`, 500 * escala)),
    ...veces(14, (i) => pieza(`Una mañana tranquila en la tienda ${String.fromCharCode(97 + i)}`, (i < 4 ? 160 : 100) * escala)),
    ...veces(10, (i) => pieza(`Vendimos ${i + 20} cajas`, 60 * escala)),
  ])),
});

describe("cómo empieza un video", () => {
  it.each([
    ["¿Por qué tu café sabe mal? Te cuento", "pregunta"], ["Me equivoqué al abrir mi salón", "confesion"], ["No hagas esto con tu cabello", "advertencia"],
    ["5 trucos para vender más", "lista"], ["Cómo preparar un latte", "promesa"], ["Así se hace un corte perfecto", "promesa"], ["Agenda en papel vs. agenda digital", "contraste"],
    ["Cuando abrí la puerta no había nadie", "historia"], ["El 80% cancela tarde", "numero"], ["3 minutos de calma", "numero"], ["How to grow your salon", "promesa"],
    ["Buenos días a todos", null], ["", null],
  ])("«%s» → %s", (texto, tipo) => expect(comienzoDe(texto)).toBe(tipo));

  it("mira sólo la primera frase, sin etiquetas ni menciones", () => {
    expect(primeraFrase("Hola a todos. ¿Vienes? #hola @ana")).toBe("Hola a todos.");
    expect(comienzoDe("Nuestro local nuevo #top5 #2026")).toBeNull();
  });

  it("lo que no se sabe queda en null, no en una categoría", () => {
    expect(largoDe(null)).toBeNull();
    expect(largoDe(15)).toBe("corto");
    expect(largoDe(61)).toBe("extenso");
    expect(pideDe("Comenta PRECIO", "youtube")).toBeNull();
    expect(pideDe("Comenta PRECIO", "tiktok")).toBe("comentar");
    expect(pideDe("Un día en la tienda", "instagram")).toBe("nada");
  });
});

describe("medir", () => {
  it("compara cada video con lo normal de su cuenta, no con las vistas de otra", () => {
    const m = medir(muestra(), AHORA);
    const [chica, grande] = ["@c0", "@c1"].map((c) => m.filter((x) => x.cuenta === c).map((x) => x.veces));
    expect(chica).toEqual(grande);
  });

  it("sin cifra no es cero, y lo de esta semana todavía no cuenta", () => {
    const base = veces(6, (i) => pieza(`v${i}`, 100));
    const r = Referentes.parse({ cuentas: [cuenta("@a", [...base, pieza("sin", null), pieza("nuevo", 1, { fecha: AHORA / 1000 - 3600 })])] });
    expect(medir(r, AHORA)).toHaveLength(6);
    expect(medir(r, AHORA).every((x) => x.veces === 1)).toBe(true);
  });

  it("con menos de 5 videos, o con la mitad en cero, no se sabe qué es lo normal", () => {
    expect(medir(Referentes.parse({ cuentas: [cuenta("@a", veces(4, (i) => pieza(`v${i}`, 9)))] }), AHORA)).toEqual([]);
    expect(medir(Referentes.parse({ cuentas: [cuenta("@a", veces(6, (i) => pieza(`v${i}`, 0)))] }), AHORA)).toEqual([]);
  });
});

describe("patrones", () => {
  const de = (r: Referentes, k: string) => patrones(medir(r, AHORA)).find((p) => `${p.rasgo}.${p.valor}` === k);

  it("separa lo que funciona de lo que conviene dejar", () => {
    expect(de(muestra(), "comienzo.pregunta")).toMatchObject({ estado: "oportunidad", videos: 8, destacan: 8, cuentas: 2, deCada10: 10 });
    expect(de(muestra(), "comienzo.numero")).toMatchObject({ estado: "dejar", destacan: 0 });
    expect(de(muestra(), "largo.medio")?.estado).toBe("parejo");
  });

  it("si ya lo hacen muchos, lo dice", () => expect(de(muestra(24), "comienzo.pregunta")?.estado).toBe("comun"));

  it("con menos de 5 videos, o todo de una sola cuenta, no afirma nada", () => {
    expect(de(muestra(4), "comienzo.pregunta")?.estado).toBe("pocos");
    const r = muestra();
    r.cuentas[1]!.piezas = r.cuentas[1]!.piezas.filter((p) => !p.texto.includes("?"));
    r.cuentas[0]!.piezas.push(...veces(6, (i) => pieza(`¿Otra más ${i}?`, 500)));
    expect(de(r, "comienzo.pregunta")).toMatchObject({ cuentas: 1, estado: "pocos" });
  });

  it("el azar no se vuelve consejo: 2 de 5 frente a 3 de 10 queda parejo", () => {
    const r = Referentes.parse({ cuentas: ["@a", "@b"].map((n, c) => cuenta(n, [
      ...veces(c ? 2 : 3, (i) => pieza(`¿Pregunta ${i}?`, i === 0 ? 200 : 100)),
      ...veces(20, (i) => pieza(`Algo ${String.fromCharCode(97 + i)}`, i < 6 ? 200 : 100)),
    ])) });
    expect(de(r, "comienzo.pregunta")).toMatchObject({ videos: 5, destacan: 2, estado: "parejo" });
  });

  it("en los que destacan, una cuenta no tapa a las demás", () => {
    const l = losQueDestacan(medir(muestra(), AHORA));
    expect(l.filter((m) => m.cuenta === "@c0")).toHaveLength(3);
    expect(l.filter((m) => m.cuenta === "@c1")).toHaveLength(3);
  });
});

describe("comprobar un comienzo propio", () => {
  const m = medir(muestra(), AHORA);
  it("dice a qué se parece, con ejemplos reales", () => {
    const c = comprobar("¿Tu agenda también es un caos?", 20, m);
    expect(c).toMatchObject({ nivel: "bien", comienzo: "pregunta", copia: null });
    expect(c.ejemplos.length).toBeGreaterThan(0);
    expect(comprobar("Atendimos 40 mesas", 20, m).nivel).toBe("flojo");
  });
  it("sin nada parecido lo dice en vez de poner una nota", () => {
    expect(comprobar("Buenos días", null, m).nivel).toBe("sinDatos");
    expect(comprobar("¿Hola?", 20, []).nivel).toBe("sinDatos");
  });
  it("avisa si copia 5 palabras seguidas, sin mirar acentos ni signos", () => {
    const otros = [{ texto: "El café de la mañana, sin azúcar." }];
    expect(copiaDe("¡Prueba el CAFE de la manana hoy!", otros)).toBe(otros[0]);
    expect(copiaDe("El café de la tarde", otros)).toBeNull();
    expect(copiaDe("corto", otros)).toBeNull();
  });
});

describe("qué cambió", () => {
  it("avisa cuando algo deja de funcionar, sólo con las mismas cuentas", () => {
    const antes = conCambios(muestra(), AHORA);
    expect(antes.cambios).toBeNull();
    const baja = structuredClone(antes);
    for (const c of baja.cuentas) for (const p of c.piezas) if (p.texto.includes("?")) p.valor = p.valor! / 10;
    const despues = conCambios(baja, AHORA);
    expect(despues.cambios?.bajan).toEqual(["comienzo.pregunta"]);
    expect(conCambios(despues, AHORA + 86_400_000).cambios).toEqual(despues.cambios);
    expect(conCambios(despues, AHORA + 8 * 86_400_000).cambios).toBeNull();
    const otra = structuredClone(baja);
    otra.cuentas.pop();
    expect(conCambios(otra, AHORA).cambios).toBeNull();
  });
});

describe("lo que pregunta la gente", () => {
  const c = (texto: string, meGusta = 1, delAutor = false) => ({ texto, meGusta, url: "https://x.test/v", delAutor });
  it("se queda con preguntas y pedidos, los más apoyados primero", () => {
    const l = preguntasDe([c("Qué lindo video, felicitaciones a todos", 900), c("¿Cuánto cuesta la versión para dos personas?", 3), c("Por favor haz uno sobre cómo cobrar", 50), c("¿Cuánto cuesta la version para dos personas?", 1), c("¿Cómo se usa esto en el teléfono?", 9, true)]);
    expect(l.map((p) => [p.tipo, p.meGusta])).toEqual([["pedido", 50], ["pregunta", 3]]);
  });
  it("no guarda quién lo escribió ni datos de contacto", () => {
    expect(preguntasDe([c("@juan.perez ¿cómo se instala esto en casa?")])[0]!.texto).toBe("¿cómo se instala esto en casa?");
    expect(preguntasDe([c("¿Cómo te escribo? soy ana@correo.com"), c("¿Cuándo me llaman? mi número es 8888-1234 55"), c("¿Cómo ganar? mira https://estafa.test")])).toEqual([]);
  });
});

describe("lo que recibe la IA", () => {
  it("sólo formas con nuestras palabras, nunca títulos ni cuentas ajenas", () => {
    const x = paraLaIA(muestra(), AHORA)!;
    expect(x.datos).toEqual({ en_su_rubro_funciona: ["empezar con una pregunta"], en_su_rubro_no_funciona: ["empezar con una cifra"] });
    expect(JSON.stringify(x)).not.toMatch(/@c0|Sabes por qué/);
    expect(paraLaIA(Referentes.parse({}), AHORA)).toBeNull();
  });
});

describe("los Shorts de un canal", () => {
  const uno = (id: string, texto: string) => `"shortsLockupViewModel":{"entityId":"shorts-shelf-item-${id}","accessibilityText":${JSON.stringify(texto)},"onTap":{}}`;
  it("saca título y vistas de la página pública", () => {
    const html = [uno("1d1jVHOBHzQ", 'Un "título", con coma, 6.8 million views - play Short'), uno("ubTQ1TSgPDU", "Otro, 19 thousand views - play Short"), uno("AwwKGL3GUHw", "Tercero, 1,234 views - play Short"), uno("AwwKGL3GUH1", "Uno, 1 view - play Short"), uno("AwwKGL3GUH2", "Cero, No views - play Short")].join(",");
    expect(leerShorts(html).map((s) => [s.texto, s.valor])).toEqual([['Un "título", con coma', 6_800_000], ["Otro", 19_000], ["Tercero", 1234], ["Uno", 1], ["Cero", 0]]);
    expect(leerShorts(html)[0]!.url).toBe("https://www.youtube.com/shorts/1d1jVHOBHzQ");
    expect(leerShorts("<html></html>")).toEqual([]);
  });
  it("las fechas de los últimos salen del canal de noticias, para no contar los de esta semana", () => {
    const xml = "<entry><yt:videoId>1d1jVHOBHzQ</yt:videoId><title>x</title><published>2026-12-22T17:08:42+00:00</published></entry><entry><yt:videoId>ubTQ1TSgPDU</yt:videoId><published>mal</published></entry>";
    expect([...fechasDeCanal(xml)]).toEqual([["1d1jVHOBHzQ", Date.parse("2026-12-22T17:08:42Z") / 1000]]);
  });
});

describe("títulos que YouTube traduce", () => {
  const pagina = (...v: [string, string][]) => v.map(([id, t]) => `{"shortsLockupViewModel":{"entityId":"shorts-shelf-item-${id}","accessibilityText":${JSON.stringify(t)}`).join(",");
  const noticias = (...v: [string, string][]) => v.map(([id, t]) => `<entry><yt:videoId>${id}</yt:videoId><title>${t}</title></entry>`).join("");
  const A = "aaaaaaaaaaa", B = "bbbbbbbbbbb", C = "ccccccccccc";

  it("un canal en español se lee en español, también los que no salen en las noticias", () => {
    const en = leerShorts(pagina([A, "Rereading is deceptive, 1.6 thousand views - play Short"], [B, "13 Courses to Boost Sales, 846 views - play Short"], [C, "Do you know why?, 2 million views - play Short"]));
    const es = titulosEnEspanol(pagina([A, "Releer engaña, 1.6 mil vistas - reproducir Short"], [B, "13 cursos para vender más, 845 visualizaciones - reproducir Short"], [C, "¿Sabes por qué?, 2 millones de vistas - reproducir Short"]));
    const r = conTitulosOriginales(en, es, noticias([A, "Releer engaña"], [B, "13 cursos para vender más"]));
    expect(r.map((x) => [x.texto, x.valor])).toEqual([["Releer engaña", 1600], ["13 cursos para vender más", 846], ["¿Sabes por qué?", 2_000_000]]);
  });

  it("un canal en inglés no se traduce, aunque el título lleve signos escapados", () => {
    const en = leerShorts(pagina([A, "Guess & Win, 264 million views - play Short"]));
    const es = titulosEnEspanol(pagina([A, "Adivina y gana, 264 millones de vistas - reproducir Short"]));
    expect(conTitulosOriginales(en, es, noticias([A, "Guess &amp; Win"]))[0]!.texto).toBe("Guess & Win");
  });
});
