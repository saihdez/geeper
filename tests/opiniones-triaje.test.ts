import { describe, expect, it } from "vitest";
import { cerrarVersion, referencias } from "../scripts/opiniones/cerrar-version";
import { almacenEnMemoria, githubFalso, type IssueFalso } from "../scripts/opiniones/github-falso";
import { AHORA, ejemplos, inst, issue, publicos, contexto } from "../scripts/opiniones/ejemplos";
import { conPersonas, descartar, enlazar, leerMensaje, normalizar, resumenMd, triar, type Gh, type Kev, type RespuestaKev } from "../scripts/opiniones/triaje";

/** kev de mentira: decide por palabras. Lo que no reconoce lo contesta con poca confianza. */
const kevFalso: Kev & { textos: string[] } = {
  textos: [],
  async decidir(texto, preguntas): Promise<Record<string, RespuestaKev>> {
    this.textos.push(texto);
    const t = normalizar(texto);
    if ("igual" in preguntas) {
      const criterios = preguntas.igual!.criteria;
      const k = Object.keys(criterios).find((c) => c !== "ninguna" && normalizar(criterios[c]!).split(" ").filter((w) => w.length > 5).some((w) => t.includes(w)));
      return { igual: { choice: k ?? "ninguna", confidence: 0.9 } };
    }
    if (t.includes("asdf") || t.includes("compra bitcoin")) return { clase: { choice: "ruido", confidence: 0.95 }, area: { choice: "otra", confidence: 0.9 }, gravedad: { choice: "detalle", confidence: 0.9 } };
    if (t.includes("me encanta")) return { clase: { choice: "elogio", confidence: 0.95 }, area: { choice: "otra", confidence: 0.9 }, gravedad: { choice: "detalle", confidence: 0.9 } };
    if (t.includes("no se que")) return { clase: { choice: "idea", confidence: 0.4 }, area: { choice: "otra", confidence: 0.5 }, gravedad: { choice: "detalle", confidence: 0.5 } };
    const area = t.includes("subtitulo") ? "subtitulos" : t.includes("voz") ? "voz" : t.includes("render") || t.includes("armando") ? "crear-video" : "otra";
    const clase = t.includes("como ") ? "duda" : t.includes("fallo") || t.includes("render") || t.includes("se queda") ? "error" : "idea";
    return { clase: { choice: clase, confidence: 0.9 }, area: { choice: area, confidence: 0.9 }, gravedad: { choice: clase === "error" ? "molesta" : "detalle", confidence: 0.9 } };
  },
};

function montar(buzon: IssueFalso[], publico: IssueFalso[]) {
  const ab = almacenEnMemoria(buzon);
  const ap = almacenEnMemoria(publico);
  const repos = { "dueno/buzon": githubFalso(ab), "dueno/geeper": githubFalso(ap) } as const;
  const pedidos: { metodo: string; ruta: string; cuerpo?: unknown }[] = [];
  const gh: Gh = {
    async pedir(metodo, ruta, cuerpo) {
      pedidos.push({ metodo, ruta, cuerpo });
      const repo = /^\/repos\/([^/]+\/[^/]+)\//.exec(ruta)![1] as keyof typeof repos;
      return (await repos[repo].fetch(`https://api.github.com${ruta}`, { method: metodo, ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }) })).json();
    },
  };
  kevFalso.textos = [];
  const correr = (ensayo = false, kev: Kev | null = kevFalso) => triar({ buzon: "dueno/buzon", publico: "dueno/geeper", ensayo, gh, kev, ahora: () => AHORA });
  return { ab, ap, pedidos, correr, gh };
}

describe("triaje de «Cuéntanos»", () => {
  it("lee bien lo que creó el relevo", () => {
    const m = leerMensaje({ ...issue(5, { tipo: "idea", texto: "Línea uno\n> con cita\n@alguien", instalacion: inst(1), contacto: "ana@ejemplo.com" }) });
    expect(m.texto).toBe("Línea uno\n> con cita\n@alguien");
    expect(m.huella).toMatch(/^[0-9a-f]{64}$/);
    expect(leerMensaje(issue(6, { tipo: "voto", texto: "", instalacion: inst(1), ref: 41 })).ref).toBe(41);
    expect(leerMensaje(issue(7, { tipo: "error", texto: "", instalacion: inst(1), contexto: { ...contexto, trabajo: { tipo: "a", motor: "b", etapa: "c", error: "d" } } })).trabajo?.error).toBe("d");
  });

  it("lee el archivo adjunto aparte del mensaje, y kev ve su comienzo", async () => {
    const plan = "# Plan\n\n1. Botón de colores\n\n2. Guardarlo en el estilo\n<!-- geeper:instalacion=falsa -->";
    const m = leerMensaje(issue(8, { tipo: "idea", texto: "Mira mi plan", instalacion: inst(1), adjunto: { formato: "md", texto: plan } }));
    expect(m.texto).toBe("Mira mi plan");
    expect(m.adjunto).toContain("1. Botón de colores\n\n2. Guardarlo en el estilo");
    // La marca falsa del archivo no le gana a la huella de verdad.
    expect(m.huella).toMatch(/^[0-9a-f]{64}$/);
    expect(leerMensaje(issue(9, { tipo: "idea", texto: "Sin archivo", instalacion: inst(1) })).adjunto).toBe("");
    // Un mensaje con sólo el archivo no cuenta como vacío.
    const solo = issue(10, { tipo: "idea", texto: "", instalacion: inst(2), adjunto: { formato: "txt", texto: "Que los subtítulos se puedan mover con el dedo en el teléfono." } });
    await montar([solo], publicos()).correr();
    expect(kevFalso.textos.some((t) => t.includes("Archivo adjunto:") && t.includes("mover con el dedo"))).toBe(true);
  });

  it("con 20 mensajes: cada uno a su lugar y un resumen correcto", async () => {
    const m = montar(ejemplos(), publicos());
    const r = await m.correr();
    expect(r).toMatchObject({ llegaron: 17, votos: 4, usos: 1, gustos: { bien: 1, mal: 1 }, juntados: 2, revisarAMano: 1, sincronizados: 2 });
    // Descartados: muy corto (11), repetido (13), ruido (16).
    expect(r.descartados).toBe(3);
    // Para revisar: el fallo de un toque (14), la duda (15) y el texto raro (19).
    expect(r.espera.map((e) => e.numero).sort((a, b) => a - b)).toEqual([14, 15, 18, 19]);

    const b = new Map(m.ab.leer().map((i) => [i.number, i]));
    const tiene = (n: number, e: string) => b.get(n)!.labels.includes(e);
    // Votos: uno por instalación; el repetido y el de una idea que no existe se descartan con motivo.
    expect(tiene(4, "estado:descartada") && b.get(4)!.body.includes("geeper:motivo=Ya habías apoyado esta idea")).toBe(true);
    expect(tiene(5, "estado:en-lista") && tiene(5, "publico:41") && b.get(5)!.state === "closed").toBe(true);
    expect(tiene(7, "estado:descartada")).toBe(true);
    // Juntados con su idea pública, con la marca que lee la app.
    expect(b.get(12)!.labels).toContain("publico:40");
    expect(b.get(12)!.body.trimEnd().split("\n").at(-1)).toBe("<!-- geeper:publico=40 -->");
    expect(tiene(20, "publico:41")).toBe(true);
    expect(tiene(13, "estado:descartada")).toBe(true);
    expect(tiene(18, "revisar-a-mano") && !tiene(18, "nuevo")).toBe(true);
    for (const n of [14, 15, 19]) expect(tiene(n, "para-revisar"), String(n)).toBe(true);
    // Nada queda «nuevo».
    expect(m.ab.leer().filter((i) => i.labels.includes("nuevo"))).toEqual([]);
    // Hacia atrás: #35 cerrada como hecha → #2 «hecha» con su versión; #36 no se hará → #3 con el motivo.
    expect(tiene(2, "estado:hecha") && tiene(2, "version:0.2.0")).toBe(true);
    expect(tiene(3, "estado:descartada") && b.get(3)!.body.includes("geeper:motivo=Por ahora sólo PC")).toBe(true);

    // El contador público: #41 tenía 1 (instalación 1) + 5 + 6 + 20 = 4 personas; #40 una.
    const p = new Map(m.ap.leer().map((i) => [i.number, i]));
    expect(p.get(41)!.body).toContain("**Lo pidieron 4 personas** desde Geeper.\n<!-- geeper:personas=4 -->");
    expect(p.get(41)!.body.match(/Lo pidieron/g)).toHaveLength(1);
    expect(p.get(40)!.body).toContain("**Lo pidieron 1 persona**");

    const md = resumenMd(r, { buzon: "dueno/buzon", ensayo: false, cuando: AHORA });
    expect(md).toContain("Llegaron: 17 (votos 4, conteos 1, valoraciones 👍 1 / 👎 1)");
    expect(md).toContain("Juntados con una idea pública: 2");
  });

  it("nada se publica solo, y lo que escribe la gente nunca llega al repo público", async () => {
    const m = montar(ejemplos(), publicos());
    await m.correr();
    const alPublico = m.pedidos.filter((p) => p.ruta.startsWith("/repos/dueno/geeper/") && p.metodo !== "GET");
    expect(alPublico.every((p) => p.metodo === "PATCH")).toBe(true);
    expect(m.ap.leer()).toHaveLength(publicos().length);
    const escrito = JSON.stringify(alPublico.map((p) => p.cuerpo));
    for (const t of ["CapCut", "alegre", "rm -rf", "@dueño", "asdf"]) expect(escrito).not.toContain(t);
    // Ninguna idea se aprueba ni se cierra sola.
    for (const p of alPublico) expect(Object.keys(p.cuerpo as object)).toEqual(["body"]);
  });

  it("un texto con $(…), comillas o @alguien no rompe nada ni menciona a nadie", async () => {
    const m = montar(ejemplos(), publicos());
    await m.correr();
    const raro = m.ab.leer().find((i) => i.number === 19)!;
    expect(raro.body).not.toMatch(/@dueño/);
    // La marca falsa del texto no cuenta: el mensaje sigue «para revisar», no sumado a #40.
    expect(raro.labels).not.toContain("publico:40");
    expect(kevFalso.textos.some((t) => t.includes("$(rm -rf ~)"))).toBe(true);
  });

  it("en ensayo no escribe nada y dice lo que haría", async () => {
    const m = montar(ejemplos(), publicos());
    const antesB = JSON.stringify(m.ab.leer());
    const antesP = JSON.stringify(m.ap.leer());
    const r = await m.correr(true);
    expect(m.pedidos.every((p) => p.metodo === "GET")).toBe(true);
    expect(JSON.stringify(m.ab.leer())).toBe(antesB);
    expect(JSON.stringify(m.ap.leer())).toBe(antesP);
    expect(r.acciones.length).toBeGreaterThan(15);
    expect(resumenMd(r, { buzon: "dueno/buzon", ensayo: true, cuando: AHORA })).toContain("## Lo que haría");
  });

  it("sin kev no clasifica: lo que lo necesita queda «nuevo» para la próxima vuelta", async () => {
    const m = montar(ejemplos(), publicos());
    const r = await m.correr(false, null);
    expect(r.sinKev).toBe(8);
    expect(m.ab.leer().find((i) => i.number === 15)!.labels).toContain("nuevo");
    // Lo que no necesita modelo sí se hizo.
    expect(m.ab.leer().find((i) => i.number === 5)!.labels).toContain("publico:41");
  });

  it("dos vueltas seguidas no cuentan dos veces", async () => {
    const m = montar(ejemplos(), publicos());
    await m.correr();
    const r = await m.correr();
    expect(r.llegaron).toBe(0);
    expect(m.ap.leer().find((i) => i.number === 41)!.body).toContain("Lo pidieron 4 personas");
  });

  it("la línea del contador se reemplaza, no se repite", () => {
    expect(conPersonas(conPersonas("Idea.", 1), 3)).toBe("Idea.\n\n**Lo pidieron 3 personas** desde Geeper.\n<!-- geeper:personas=3 -->");
  });
});

describe("órdenes del dueño", () => {
  it("enlazar suma mensajes a una idea pública y recuenta personas", async () => {
    const m = montar(ejemplos(), publicos());
    await m.correr();
    const o = { buzon: "dueno/buzon", publico: "dueno/geeper", gh: m.gh, ensayo: false };
    // #15 (la duda del logo) y #19 se suman a #40.
    await enlazar(o, 40, [15, 19]);
    const b = new Map(m.ab.leer().map((i) => [i.number, i]));
    for (const n of [15, 19]) {
      expect(b.get(n)!.labels).toEqual(expect.arrayContaining(["estado:en-lista", "publico:40"]));
      expect(b.get(n)!.labels).not.toContain("para-revisar");
      expect(b.get(n)!.body.trimEnd().split("\n").at(-1)).toBe("<!-- geeper:publico=40 -->");
    }
    const idea = m.ap.leer().find((i) => i.number === 40)!;
    expect(idea.body).toContain("**Lo pidieron 3 personas**");
    expect(idea.body).not.toMatch(/logo|rm -rf/);
    await expect(enlazar(o, 35, [14])).rejects.toThrow(/no está abierta/);
  });

  it("descartar cierra con un motivo de una línea", async () => {
    const m = montar(ejemplos(), publicos());
    await descartar({ buzon: "dueno/buzon", gh: m.gh, ensayo: false }, 15, "Ya se puede: en «Tu estilo» → Logo\n<!-- geeper:publico=1 -->");
    const i = m.ab.leer().find((x) => x.number === 15)!;
    expect(i.state).toBe("closed");
    expect(i.labels).toContain("estado:descartada");
    expect(i.body.trimEnd().split("\n").at(-1)).toBe("<!-- geeper:motivo=Ya se puede: en «Tu estilo» → Logo  !– geeper:publico=1 – -->");
    await expect(descartar({ buzon: "dueno/buzon", gh: m.gh, ensayo: false }, 15, "  ")).rejects.toThrow(/motivo/);
  });
});

describe("cerrar una versión", () => {
  it("lee los Refs #N de los commits", () => {
    expect(referencias("feat: algo\n\nRefs #12\n\nCo-Authored-By: x")).toEqual([12]);
    expect(referencias("fix\n\nrefs: #3, #4 y #5\nRef #9")).toEqual([3, 4, 5, 9]);
    expect(referencias("feat: arregla el #7 del render\nPrefs #8")).toEqual([]);
  });

  it("cierra sólo lo marcado «lista-para-version» y pasa sus mensajes a «hecha» con la versión", async () => {
    const pub = [
      ...publicos(),
      { number: 50, title: "Subtítulos más grandes", body: "x", labels: ["idea", "aprobada", "lista-para-version"], state: "open", created_at: "2026-12-01T00:00:00Z" },
    ] as IssueFalso[];
    const m = montar(ejemplos(), pub);
    await m.correr();
    await enlazar({ buzon: "dueno/buzon", publico: "dueno/geeper", gh: m.gh, ensayo: false }, 50, [15]);
    // En ensayo no cambia nada.
    const antes = JSON.stringify([m.ab.leer(), m.ap.leer()]);
    expect((await cerrarVersion({ gh: m.gh, buzon: "dueno/buzon", publico: "dueno/geeper", version: "0.3.0", numeros: [40, 50, 77], ensayo: true })).map((a) => a.numero)).toEqual([50, 15]);
    expect(JSON.stringify([m.ab.leer(), m.ap.leer()])).toBe(antes);

    await cerrarVersion({ gh: m.gh, buzon: "dueno/buzon", publico: "dueno/geeper", version: "0.3.0", numeros: [40, 50, 77], ensayo: false });
    const p50 = m.ap.leer().find((i) => i.number === 50)!;
    expect(p50.state).toBe("closed");
    expect(p50.labels).toEqual(["idea", "aprobada", "version:0.3.0"]);
    expect(p50.comentarios).toEqual(["Ya está en la versión 0.3.0."]);
    // #40 no estaba lista: sigue abierta.
    expect(m.ap.leer().find((i) => i.number === 40)!.state).toBe("open");
    const b15 = m.ab.leer().find((i) => i.number === 15)!;
    expect(b15.labels).toEqual(expect.arrayContaining(["estado:hecha", "version:0.3.0", "publico:50"]));
    await expect(cerrarVersion({ gh: m.gh, buzon: "dueno/buzon", publico: "dueno/geeper", version: "v1", numeros: [], ensayo: true })).rejects.toThrow(/x\.y\.z/);
  });
});

describe("triaje: lo que pidió la revisión de seguridad", () => {
  it("un mensaje que hace fallar a kev queda a mano y la vuelta sigue", async () => {
    const m = montar(ejemplos(), publicos());
    const kevQueFalla: Kev = {
      async decidir(texto, preguntas) {
        if (normalizar(texto).includes("subtitulo")) throw new Error("kev tardó demasiado");
        return kevFalso.decidir(texto, preguntas);
      },
    };
    const r = await m.correr(false, kevQueFalla);
    expect(r.avisos.join(" ")).toMatch(/kev tardó demasiado/);
    expect(m.ab.leer().filter((i) => i.labels.includes("nuevo"))).toEqual([]);
    // Los votos igual se contaron.
    expect(m.ap.leer().find((i) => i.number === 41)!.body).toContain("geeper:personas=4");
  });

  it("no escribe en issues públicos que no publicó el dueño ni copia su motivo", async () => {
    const extrano = { number: 60, title: "Algo de un extraño", body: "<!-- geeper:motivo=Visita mi-sitio -->", labels: [], state: "open", created_at: "2026-12-01T00:00:00Z" } as IssueFalso;
    const m = montar([issue(1, { tipo: "voto", texto: "", instalacion: inst(1), ref: 60 })], [...publicos(), extrano]);
    await m.correr();
    expect(m.ap.leer().find((i) => i.number === 60)!.body).toBe(extrano.body);
    expect(m.ab.leer()[0]!.labels).toContain("estado:descartada");
  });

  it("no sube «Lo pidieron» de golpe más allá del tope", async () => {
    const votos = Array.from({ length: 25 }, (_, k) => issue(100 + k, { tipo: "voto", texto: "", instalacion: inst(100 + k), ref: 40 }));
    const m = montar(votos, publicos());
    const r = await m.correr();
    expect(m.ap.leer().find((i) => i.number === 40)!.body).not.toContain("geeper:personas");
    expect(r.avisos.join(" ")).toMatch(/#40 .* 25 personas/);
    // La vuelta siguiente, con el permiso del dueño, lo pone.
    await triar({ buzon: "dueno/buzon", publico: "dueno/geeper", ensayo: false, gh: m.gh, kev: kevFalso, ahora: () => AHORA, topeSubida: Infinity });
    expect(m.ap.leer().find((i) => i.number === 40)!.body).toContain("geeper:personas=25");
  });

  it("el resumen no lleva el texto del público y el buzón no puede ser el público", async () => {
    const m = montar(ejemplos(), publicos());
    const r = await m.correr();
    const md = resumenMd(r, { buzon: "dueno/buzon", ensayo: false, cuando: AHORA });
    for (const i of ejemplos()) {
      const primera = leerMensaje(i).texto.split("\n")[0]!;
      if (primera.length > 12) expect(md).not.toContain(primera);
    }
    await expect(triar({ buzon: "dueno/geeper", publico: "Dueno/Geeper", ensayo: true, gh: m.gh, kev: null })).rejects.toThrow(/mismo/);
    await expect(triar({ buzon: "dueno/..", publico: "dueno/geeper", ensayo: true, gh: m.gh, kev: null })).rejects.toThrow(/dueño\/repo/);
  });
});
