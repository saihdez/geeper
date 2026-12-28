import { describe, expect, it } from "vitest";
import { ESTADOS, IDS_GIRO, MOTIVOS, deMapa, mensajeInicial, motivosDeWeb, numeroCompleto, ordenar, pareceFijo, preguntaMapa, sumar, type ClientePosible } from "@/lib/clientes";
import { anteriorDe, empeoro, paginasQueTocan, SEMANA_MS, type Diagnostico, type Revision } from "@/lib/diagnostico/tipos";
import en from "../mensajes/en/clientes.json";
import es from "../mensajes/es/clientes.json";

const HOY = "2026-12-27T12:00:00.000Z";
const DE = { giro: "belleza" as const, zona: "Heredia, Costa Rica", pais: "cr" };
const elemento = (id: number, tags: Record<string, string>) => deMapa({ type: "node", id, tags }, DE, HOY);
const cliente = (x: Partial<ClientePosible> = {}): ClientePosible => ({ id: "node/1", nombre: "Salón Sol", ...DE, motivos: ["sinWeb"], estado: "nuevo", encontrado: HOY, ...x });

describe("clientes posibles", () => {
  it("al mapa sólo van números y nuestras listas", () => {
    expect(preguntaMapa("belleza", { lat: 9.93, lon: -84.08, radio: 3000.4 })).toBe('[out:json][timeout:25];(nwr["shop"~"^(hairdresser|beauty)$"]["name"](around:3000,9.93000,-84.08000););out tags 400;');
  });

  it("lee un negocio del mapa y deja fuera las cadenas y los que no tienen nombre", () => {
    expect(elemento(1, { name: "Salón Sol", phone: "2222 3333; 8888 7777", "addr:street": "Calle 2", "addr:city": "Heredia" })).toMatchObject({ telefono: "2222 3333", direccion: "Calle 2, Heredia", motivos: ["sinWeb"], estado: "nuevo" });
    expect(elemento(1, { name: "Salón Sol", website: "salonsol.cr" })).toMatchObject({ web: "https://salonsol.cr", motivos: [] });
    expect(elemento(1, { name: "Cadena", brand: "Cadena" })).toBeNull();
    expect(elemento(1, {})).toBeNull();
  });

  it("de una web sólo dice lo que se puede afirmar", () => {
    const largo = `<p>${"Cortes y color para toda la familia. ".repeat(30)}</p>`;
    expect(motivosDeWeb("http://a.cr/", largo)).toEqual(["noCelular", "sinContacto", "sinCandado"]);
    expect(motivosDeWeb("https://a.cr/", `<meta name="viewport" content="width=device-width">${largo}<a href="https://wa.me/506">Escríbenos</a>`)).toEqual([]);
    // Se dibuja en el navegador: casi vacía, no se adivina.
    expect(motivosDeWeb("https://a.cr/", '<div id="root"></div>')).toEqual([]);
  });

  it("buscar otra vez no repite ni borra en qué quedó cada uno", () => {
    const antes = [cliente({ estado: "no", mensaje: "mío" })];
    const r = sumar(antes, [cliente({ telefono: "2222 3333" }), cliente({ id: "node/2", nombre: "Otro" }), cliente({ id: "way/3", nombre: "Otro" , telefono: undefined, direccion: undefined }), cliente({ id: "way/4", nombre: "Luna", telefono: "1" }), cliente({ id: "node/5", nombre: "luna", telefono: "1" })]);
    expect(r.lista[0]).toMatchObject({ estado: "no", mensaje: "mío", telefono: "2222 3333" });
    expect(r.lista.map((c) => c.id)).toEqual(["node/1", "node/2", "way/3", "way/4"]);
    expect(r.sumados).toBe(3);
    expect(ordenar([cliente(), cliente({ id: "node/2", telefono: "1", motivos: [] })])[0]!.id).toBe("node/2");
  });

  it("completa el teléfono sólo cuando se sabe de qué país es", () => {
    expect(numeroCompleto("2222 3333", "cr")).toBe("50622223333");
    expect(numeroCompleto("+506 2222-3333", "")).toBe("50622223333");
    expect(numeroCompleto("506 2222 3333", "cr")).toBe("50622223333");
    expect(numeroCompleto("809-555-1234", "do")).toBe("18095551234");
    expect([pareceFijo("50622223333"), pareceFijo("50688887777"), pareceFijo("18095551234")]).toEqual([true, false, false]);
    expect(numeroCompleto("2222", "cr")).toBeNull();
    expect(numeroCompleto("2222 3333", "xx")).toBeNull();
  });

  it("el mensaje dice lo que se vio y no inventa qué se ofrece", () => {
    const m = mensajeInicial(cliente({ web: "https://salonsol.cr/x", motivos: ["noCelular", "webNoAbre"] }), { nombre: "Booka", ofrece: "Agenda en línea para salones." });
    expect(m).toBe("Hola, Salón Sol. Les escribo de Booka. Quise entrar a su página (salonsol.cr) y no abrió. Lo que hacemos: Agenda en línea para salones. ¿Les interesa que les cuente cómo les serviría? Si no, díganme y no les escribo más.");
    expect(mensajeInicial(cliente({ motivos: [] }), { nombre: "", ofrece: "" })).toContain("Vi su negocio en Heredia, Costa Rica.");
  });

  it("cada tipo, motivo y estado tiene su texto en los dos idiomas", () => {
    for (const t of [es, en]) {
      expect(Object.keys(t.giros).sort()).toEqual([...IDS_GIRO].sort());
      expect(Object.keys(t.motivos).sort()).toEqual([...MOTIVOS].sort());
      expect(Object.keys(t.estados).sort()).toEqual([...ESTADOS].sort());
    }
  });
});

describe("la revisión semanal", () => {
  const ahora = Date.parse(HOY);
  const hecho = (enlace: string, dias: number, revisiones: Partial<Revision>[] = []) => ({ id: `${dias}`, tipo: "web", enlace, estado: "listo", creado: new Date(ahora - dias * 86_400_000).toISOString(), revisiones }) as Diagnostico;

  it("toca una vez por página, si nadie la miró esta semana, y nunca una red social", () => {
    const negocios = [["a", "https://uno.cr"], ["b", "www.uno.cr/"], ["c", "https://dos.cr"], ["d", "https://instagram.com/x"], ["e", "https://wa.me/506"]].map(([id, enlace]) => ({ id: id!, enlace: enlace! }));
    expect(paginasQueTocan(negocios, [hecho("dos.cr", 2)], ahora).map((n) => n.id)).toEqual(["a"]);
    expect(paginasQueTocan(negocios, [hecho("dos.cr", SEMANA_MS / 86_400_000 + 1)], ahora).map((n) => n.id)).toEqual(["a", "c"]);
  });

  it("avisa de lo que estaba bien y ahora está mal, no de lo que ya fallaba", () => {
    const antes = hecho("uno.cr", 7, [{ id: "googleEntra", veredicto: "bien" }, { id: "precios", veredicto: "mal" }, { id: "alDia", veredicto: "sinDatos" }]);
    const hoy = hecho("https://www.uno.cr/", 0, [{ id: "googleEntra", veredicto: "mal" }, { id: "precios", veredicto: "mal" }, { id: "alDia", veredicto: "mal" }]);
    expect(anteriorDe(hoy, [hoy, antes])).toBe(antes);
    expect(empeoro(hoy, antes).map((r) => r.id)).toEqual(["googleEntra"]);
    expect(empeoro(hoy, undefined)).toEqual([]);
  });
});
