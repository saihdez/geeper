import { describe, expect, it } from "vitest";
import { aplicarCambios, mapaPagina, type Contexto } from "../src/lib/webs/disenador-ia-editor";

/* Piezas de mentira con la forma mínima de GrapesJS que usa el editor. */
let contador = 0;
class Pieza {
  cid = `c${++contador}`;
  props: Record<string, unknown>;
  attrs: Record<string, string> = {};
  hijos: Pieza[] = [];
  padre: Pieza | undefined;
  clases: string[] = [];
  llamadas: string[] = [];
  texto?: string;
  constructor(props: Record<string, unknown> = {}, attrs: Record<string, string> = {}) {
    this.props = props;
    this.attrs = attrs;
  }
  get(k: string) { return this.props[k]; }
  set(k: string, v: unknown) { this.props[k] = v; this.llamadas.push(`set ${k}=${String(v)}`); }
  parent() { return this.padre; }
  index() { return this.padre ? this.padre.hijos.indexOf(this) : -1; }
  getAttributes() { return this.attrs; }
  addAttributes(a: Record<string, string>) { Object.assign(this.attrs, a); }
  getId() { return `id-${this.cid}`; }
  getClasses() { return this.clases; }
  getEl() { return undefined; }
  getInnerHTML() { return this.texto ?? ""; }
  remove() { this.llamadas.push("remove"); if (this.padre) this.padre.hijos = this.padre.hijos.filter((h) => h !== this); this.padre = undefined; }
  clone() { const p = new Pieza({ ...this.props }); p.texto = this.texto; return p; }
  move(padre: Pieza, o: { at: number }) { this.llamadas.push(`move ${padre.cid}@${o.at}`); }
  replaceWith(html: string) { this.llamadas.push(`replace ${html}`); return [new Pieza({ type: "nuevo" })]; }
  components(contenido?: string): { models: Pieza[]; length: number; add: (c: unknown, o: { at: number }) => unknown; at: (i: number) => Pieza | undefined; every: (f: (h: Pieza) => boolean) => boolean } {
    if (contenido !== undefined) this.llamadas.push(`texto ${contenido}`);
    const self = this; // eslint-disable-line @typescript-eslint/no-this-alias
    const col = {
      models: this.hijos,
      length: this.hijos.length,
      add(c: unknown, o: { at: number }) {
        const n = c instanceof Pieza ? c : new Pieza({ type: "agregado", contenido: c });
        n.padre = self;
        self.hijos.splice(o.at, 0, n);
        return n;
      },
      at: (i: number) => self.hijos[i],
      every: (f: (h: Pieza) => boolean) => self.hijos.every(f),
    };
    return col;
  }
}
const hijo = (p: Pieza, h: Pieza) => { h.padre = p; p.hijos.push(h); return h; };

function armar() {
  const reglas: { id: string; media: string | undefined; estilo: Record<string, string> }[] = [];
  const wrapper = new Pieza({ type: "wrapper" });
  const ed = {
    getWrapper: () => wrapper,
    Css: {
      getIdRule: (id: string, o?: { mediaText?: string }) => {
        const r = [...reglas].reverse().find((x) => x.id === id && x.media === o?.mediaText);
        return r ? { getStyle: () => r.estilo } : undefined;
      },
      setIdRule: (id: string, estilo: Record<string, string>, o?: { mediaText?: string }) => { reglas.push({ id, media: o?.mediaText, estilo }); },
    },
    Blocks: { get: (id: string) => (id === "hero" ? { get: () => "<section>hero</section>" } : undefined) },
    registro: [] as string[],
    select: (x: unknown) => { ed.registro.push(`select ${Array.isArray(x) ? "[]" : "uno"}`); },
    setComponents: (h: string) => { ed.registro.push(`componentes ${h}`); },
    setStyle: (c: string) => { ed.registro.push(`estilo ${c}`); },
  };
  return { ed, wrapper, reglas };
}

describe("disenador-ia-editor: aplicarCambios", () => {
  it("recorre cada tipo de cambio", async () => {
    const { ed, wrapper, reglas } = armar();
    const sec = hijo(wrapper, new Pieza({ tagName: "section" }));
    const titulo = hijo(sec, new Pieza({ type: "text", tagName: "h1" }));
    const enlace = hijo(sec, new Pieza({ type: "link", tagName: "a" }));
    const interno = hijo(enlace, new Pieza({ tagName: "span" }));
    const img = hijo(sec, new Pieza({ type: "image", tagName: "img" }));
    const caja = hijo(sec, new Pieza({ tagName: "div" }));
    const foot = hijo(wrapper, new Pieza({ tagName: "footer" }));
    const porId = new Map<string, Pieza>([["wrapper", wrapper], ["sec", sec], ["tit", titulo], ["int", interno], ["img", img], ["caja", caja], ["foot", foot]]);
    const cambiadas: unknown[] = [];
    const cx = {
      porId,
      paginas: [{ id: "p1", html: "<b>p</b>", css: "b{}" }],
      cambiarWeb: async (c: unknown) => { cambiadas.push(c); },
      elegida: titulo,
    } as unknown as Contexto;
    const r = await aplicarCambios(
      ed as never,
      [
        { tipo: "texto", id: "tit", texto: "a<b\nc", descripcion: "t" },
        { tipo: "estilo", id: "caja", estilos: { color: "red" }, pantalla: "telefono", descripcion: "e1" },
        { tipo: "estilo", id: "caja", estilos: { width: "1px" }, pantalla: "todas", descripcion: "e2" },
        { tipo: "duplicar", id: "caja", descripcion: "d" },
        { tipo: "mover", id: "caja", destino: "tit", donde: "antes", descripcion: "m" },
        { tipo: "mover", id: "caja", destino: "wrapper", donde: "antes", descripcion: "mal" },
        { tipo: "agregar", bloque: "hero", donde: "despues", descripcion: "a1" },
        { tipo: "agregar", html: "<p>x</p>", destino: "foot", donde: "antes", descripcion: "a2" },
        { tipo: "agregar", donde: "dentro", descripcion: "a3 sin contenido" },
        { tipo: "reemplazar", id: "caja", html: "<i/>", descripcion: "r" },
        { tipo: "enlace", id: "int", href: "/x", descripcion: "l" },
        { tipo: "enlace", id: "tit", href: "/x", descripcion: "l2 no es enlace" },
        { tipo: "imagen", id: "img", src: "/f.jpg", descripcion: "i1" },
        { tipo: "imagen", id: "caja", src: "/g.jpg", descripcion: "i2" },
        { tipo: "pagina", pagina: "p1", descripcion: "p" },
        { tipo: "pagina", pagina: "nada", descripcion: "p2" },
        { tipo: "estiloWeb", tema: "oscuro" as never, movimiento: "suave", descripcion: "w" },
        { tipo: "quitar", id: "fantasma", descripcion: "q" },
        { tipo: "quitar", id: "foot", descripcion: "q2" },
      ],
      cx,
    );
    expect(r.hechos).toEqual(["t", "e1", "e2", "d", "m", "a1", "a2", "r", "l", "i1", "i2", "p", "w", "q2"]);
    expect(r.fallidos).toBe(5);
    expect(titulo.llamadas).toEqual(["texto a&lt;b<br>c"]);
    expect(reglas.map((x) => [x.id, x.media, x.estilo])).toEqual([
      [caja.getId(), "(max-width: 480px)", { color: "red" }],
      [caja.getId(), "", { width: "1px" }],
      [caja.getId(), undefined, expect.objectContaining({ "background-image": 'url("/g.jpg")', "background-size": "cover" })],
    ]);
    expect(caja.attrs.id).toBe(caja.getId());
    expect(caja.llamadas).toEqual(["move " + sec.cid + "@0", "replace <i/>"]);
    expect(img.llamadas).toEqual(["set src=/f.jpg"]);
    expect(interno.parent()).toBe(enlace);
    expect(enlace.attrs.href).toBe("/x");
    expect(ed.registro).toEqual(["select []", "componentes <b>p</b>", "estilo b{}"]);
    expect(cambiadas).toEqual([{ accion: "estilo", tema: "oscuro" }, { accion: "movimiento", movimiento: "suave" }]);
    // «hero» va tras la sección de lo elegido; el html con destino foot va antes del pie.
    expect(wrapper.hijos.map((h) => h.get("contenido") ?? h.get("tagName"))).toEqual(["section", "<section>hero</section>", "<p>x</p>"]);
    expect(r.tocadas.every((t) => t.parent())).toBe(true);
  });

  it("agregar sin lugar y sin elegida va antes del pie o al final", async () => {
    const { ed, wrapper } = armar();
    hijo(wrapper, new Pieza({ tagName: "section" }));
    const foot = hijo(wrapper, new Pieza({ tagName: "footer" }));
    const cx = { porId: new Map(), paginas: [], cambiarWeb: async () => {}, elegida: null } as unknown as Contexto;
    await aplicarCambios(ed as never, [{ tipo: "agregar", html: "<p>1</p>", donde: "dentro", descripcion: "x" }], cx);
    expect(wrapper.hijos.map((h) => h.get("contenido") ?? h.get("tagName"))).toEqual(["section", "<p>1</p>", "footer"]);
    wrapper.hijos.pop();
    foot.padre = undefined;
    await aplicarCambios(ed as never, [{ tipo: "agregar", html: "<p>2</p>", donde: "dentro", descripcion: "x" }], cx);
    expect(wrapper.hijos.map((h) => h.get("contenido") ?? h.get("tagName"))).toEqual(["section", "<p>1</p>", "<p>2</p>"]);
  });
});

describe("disenador-ia-editor: mapaPagina", () => {
  it("lista piezas con tipo, etiqueta, clases, texto, src y enlace", () => {
    const { ed, wrapper } = armar();
    const sec = hijo(wrapper, new Pieza({ tagName: "section" }));
    sec.clases = ["a", "b"];
    const h1 = hijo(sec, new Pieza({ type: "text", tagName: "h1" }));
    h1.texto = "Hola <b>mundo</b>";
    const img = hijo(sec, new Pieza({ type: "image", tagName: "img", src: "data:image/png;base64,xx" }));
    const a = hijo(sec, new Pieza({ type: "link", tagName: "a" }));
    a.attrs.href = "/ir";
    a.texto = "Ir";
    const { nodos, porId } = mapaPagina(ed as never, h1 as never);
    expect(nodos.map((n) => [n.padre === null ? null : "p", n.tipo, n.tag, n.clases, n.texto, n.src, n.href])).toEqual([
      [null, "pagina", "body", undefined, undefined, undefined, undefined],
      ["p", "default", "section", "a b", undefined, undefined, undefined],
      ["p", "text", "h1", undefined, "Hola mundo", undefined, undefined],
      ["p", "image", "img", undefined, undefined, "data:", undefined],
      ["p", "link", "a", undefined, "Ir", undefined, "/ir"],
    ]);
    expect(porId.size).toBe(5);
    expect(img.cid).toBeTruthy();
  });

  it("si es muy grande, deja las de arriba y la elegida con su camino", () => {
    const { ed, wrapper } = armar();
    let hondo: Pieza = wrapper;
    for (let i = 0; i < 4; i++) hondo = hijo(hondo, new Pieza({ tagName: "div" }));
    const elegida = hijo(hondo, new Pieza({ tagName: "div" }));
    for (let i = 0; i < 300; i++) hijo(wrapper, new Pieza({ tagName: "div" }));
    const { nodos, porId } = mapaPagina(ed as never, elegida as never);
    expect(nodos.length).toBeLessThanOrEqual(281);
    expect(porId.has(elegida.cid)).toBe(true);
    expect(porId.has(wrapper.cid)).toBe(true);
  });
});
