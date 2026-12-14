import { describe, expect, it } from "vitest";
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
