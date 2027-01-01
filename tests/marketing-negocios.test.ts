import { describe, expect, it } from "vitest";
import { infoProducto } from "@/lib/paquetes/catalogo";
import { fichaDeRepo } from "@/lib/productos";
import { DatosCampana, EntradaCalendario } from "@/lib/anuncios/esquema";
import { aplicarNegocio, destinoDe } from "@/lib/marketing/campana";
import { avanceMeta, faltaDelMarketing, MarketingNegocio } from "@/lib/marketing/esquema";
import { nombreDeSitio, publicarEnNetlify, llaveNetlify } from "@/servicios/marketing/netlify";
import { armarSemana, prioridadPorFecha, textoDePublicacion } from "@/servicios/marketing/piloto";
import { campanaDelMes, diasDeLaSemana } from "@/lib/marketing/plan";
import { armarReporte } from "@/lib/marketing/reporte";
import { conUtm, marcasDe } from "@/lib/marketing/utm";
import { Negocio } from "@/lib/negocios";

const negocio = Negocio.parse({ id: "n1", nombre: "Panadería Sol", preset: "generico", enlace: "https://sol.example/", redes: ["instagram-reels"] });
const marketing = (extra: object = {}) =>
  MarketingNegocio.parse({
    catalogo: [
      { id: "p1", nombre: "Pan de masa madre", que: "pan hecho en 48 horas", paraQuien: "familias", precio: "₡3.000", enlace: "https://sol.example/pan", afirmaciones: [{ id: "a1", texto: "Horneado cada mañana", fuente: "Horario de la panadería" }], activo: true },
      { id: "p2", nombre: "Queque", que: "", paraQuien: "", precio: "", enlace: "", afirmaciones: [], activo: false },
    ],
    plan: { porSemana: 3, ubicaciones: ["instagram-reels", "tiktok-infeed"], hora: "18:30", metas: [{ id: "m1", metrica: "vistas", objetivo: 1000 }] },
    cuentas: ["cu-ig"],
    ...extra,
  });

describe("marketing de un negocio", () => {
  it("dice qué falta y lleva la cuenta de las metas del mes", () => {
    expect(faltaDelMarketing(MarketingNegocio.parse({}), { enlace: "-", redes: [] })).toHaveLength(5);
    expect(faltaDelMarketing(marketing(), negocio)).toEqual([]);
    const meta = { id: "m", metrica: "ventas" as const, objetivo: 40, producto: null, actual: 10, mes: "2026-12" };
    expect(avanceMeta(meta, "2026-12")).toEqual({ actual: 10, porcentaje: 25 });
    // Lo anotado otro mes no cuenta para éste.
    expect(avanceMeta(meta, "2027-01")).toEqual({ actual: null, porcentaje: null });
  });

  it("la campaña toma marca, producto, destino, redes y afirmaciones sin aprobarlas", () => {
    const d = aplicarNegocio(DatosCampana.parse({}), negocio, marketing(), "p1");
    expect(d.brief).toMatchObject({ negocioId: "n1", productoNegocio: "p1", marca: "Panadería Sol", destino: "https://sol.example/pan", audiencia: "familias", oferta: "Precio: ₡3.000" });
    expect(d.brief.ubicaciones).toEqual(["instagram-reels", "tiktok-infeed"]);
    expect(d.brief.afirmaciones).toEqual([expect.objectContaining({ texto: "Horneado cada mañana", aprobada: false })]);
    // Lo ya escrito no se pisa y una afirmación no se repite.
    const otra = aplicarNegocio(d, negocio, marketing(), "p1");
    expect(otra.brief.afirmaciones).toHaveLength(1);
    expect(destinoDe(negocio, marketing({ web: { url: "https://web.example/" } }), null)).toBe("https://web.example/");
    expect(destinoDe({ enlace: "-" }, MarketingNegocio.parse({}), null)).toBe("");
  });
});

describe("enlaces con marcas", () => {
  it("marca la campaña, la red y la idea sin pisar lo que ya había", () => {
    const u = conUtm("https://sol.example/pan?utm_source=mio", { red: "tiktok", campanaId: "camp1", conceptoId: "c1" });
    expect(marcasDe(u)).toEqual({ campana: "camp1", contenido: "c1", fuente: "mio" });
    expect(conUtm("https://wa.me/50688888888", { red: "tiktok", campanaId: "x" })).toBe("https://wa.me/50688888888");
    expect(conUtm("no es enlace", { red: "tiktok", campanaId: "x" })).toBe("no es enlace");
  });
});

describe("plan del mes", () => {
  it("40 turnos distintos en una red conservan la página y el producto de cada idea", () => {
    const m = marketing();
    m.plan.ubicaciones = ["instagram-reels"];
    m.plan.porSemana = 10;
    m.catalogo[1]!.activo = true;
    m.catalogo[1]!.enlace = "https://sol.example/queque";
    const d = campanaDelMes(negocio, m, { inicio: "2026-12-21" }).datos;
    expect(d.calendario).toHaveLength(40);
    expect(new Set(d.calendario.map((e) => e.fecha + e.hora)).size).toBe(40);
    for (const e of d.calendario) {
      const c = d.conceptos.find((x) => x.id === e.conceptoId)!;
      const producto = m.catalogo.find((x) => x.id === c.productoNegocio)!;
      expect(textoDePublicacion(d, e, "mes", "instagram").descripcion).toContain(producto.enlace);
    }
  });

  it("reparte las publicaciones en la semana", () => {
    expect(diasDeLaSemana(3)).toEqual([0, 2, 4]);
    expect(diasDeLaSemana(7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(diasDeLaSemana(0)).toEqual([]);
  });

  it("cada red alterna productos aunque haya dos productos y dos redes", () => {
    const m = marketing();
    m.catalogo[1]!.activo = true;
    m.plan.porSemana = 1;
    const { datos } = campanaDelMes(negocio, m, { inicio: "2026-12-21" });
    for (const red of m.plan.ubicaciones) {
      const ids = datos.calendario.filter((e) => e.ubicacion === red).map((e) => e.conceptoId);
      expect(new Set(ids).size).toBe(2);
      expect(ids).toEqual([ids[0], ids[1], ids[0], ids[1]]);
    }
  });

  it("cubre los seis temas del mes aunque cada red solo tenga cuatro fechas", () => {
    const m = marketing({ catalogo: [] });
    m.plan.porSemana = 1;
    m.plan.pilares = ["Pan", "Café", "Dulces", "Recetas", "Harinas", "Hornos"];
    const { datos } = campanaDelMes(negocio, m, { inicio: "2026-12-21" });
    expect(new Set(datos.calendario.map((e) => e.conceptoId)).size).toBe(6);
  });

  it("usa las metas del plan si coinciden y descarta las de otro producto", () => {
    const m = marketing();
    const objetivo = () => campanaDelMes(negocio, m, { inicio: "2026-12-21" }).datos.brief.objetivo;
    expect(objetivo()).toBe("reconocimiento");
    m.plan.metas.push({ id: "m2", metrica: "ventas", producto: "p2", objetivo: 5, mes: null, actual: null });
    expect(objetivo()).toBe("reconocimiento");
    m.plan.metas[1]!.producto = "p1";
    expect(objetivo()).toBe("trafico");
    m.plan.metas.shift();
    expect(objetivo()).toBe("ventas");
  });

  it("arma 4 semanas desde el lunes con lo que vende, sin inventar", () => {
    const { nombre, datos } = campanaDelMes(negocio, marketing(), { inicio: "2026-12-16" });
    expect(nombre).toMatch(/^Panadería Sol · /);
    expect(datos.conceptos.map((c) => c.nombre)).toEqual(["Pan de masa madre"]);
    expect(datos.conceptos[0]!.guion).toContain("₡3.000");
    expect(datos.calendario).toHaveLength(4 * 2 * 3);
    expect(datos.calendario[0]).toMatchObject({ fecha: "2026-12-21", hora: "18:30" });
    expect(datos.calendario.every((e) => e.fecha >= "2026-12-21" && e.fecha <= "2027-01-17")).toBe(true);
    expect(datos.brief.negocioId).toBe("n1");
  });

  it("explica qué falta en vez de armar una campaña vacía", () => {
    expect(() => campanaDelMes(negocio, MarketingNegocio.parse({}), { inicio: "2026-12-21" })).toThrow(/Agrega lo que vende/);
    expect(() => campanaDelMes({ ...negocio, enlace: "-" }, marketing({ catalogo: [{ id: "p", nombre: "Algo", activo: true }] }), { inicio: "2026-12-21" })).toThrow(/a dónde llevar/);
  });
});

describe("piloto", () => {
  const hoy = new Date("2026-12-16T09:00:00");
  it("da prioridad a lo que sale antes", () => {
    expect(prioridadPorFecha("2026-12-16", hoy)).toBe(100);
    expect(prioridadPorFecha("2026-12-26", hoy)).toBeLessThan(prioridadPorFecha("2026-12-18", hoy));
    expect(prioridadPorFecha(null, hoy)).toBe(1);
  });

  const datos = DatosCampana.parse({
    brief: { destino: "https://sol.example/pan", negocioId: "n1" },
    conceptos: [{ id: "c1", nombre: "Pan", gancho: "El pan que dura", promesa: "Dura 5 días", cta: "Pide el tuyo", principal: "instagram-reels", proyectoId: "pr1" }],
    calendario: [
      { id: "e1", conceptoId: "c1", ubicacion: "instagram-reels", fecha: "2026-12-17", hora: "18:00", nota: "" },
      { id: "e2", conceptoId: "c1", ubicacion: "instagram-reels", fecha: "2026-12-15", hora: "18:00", nota: "" },
      { id: "e3", conceptoId: "c1", ubicacion: "instagram-reels", fecha: "2026-12-18", hora: "18:00", nota: "Mira https://sol.example/pan" },
    ],
  });

  it("la revisión interna, incluso la de un plan antiguo, queda fuera de la semana", () => {
    const plan = structuredClone(datos);
    plan.calendario = [plan.calendario[0]!, plan.calendario[1]!];
    plan.calendario[0]!.nota = "Revisión: Revisar qué funcionó";
    plan.calendario[1]!.interna = true;
    expect(armarSemana({ campanas: [{ id: "c", estado: "activa", nombre: "Mes", datos: plan }],
      renders: new Map(), ocupados: new Set(), proyectos: new Set(), publicaciones: new Map(), cuentas: [],
      cuentasDeNegocio: new Map(), desde: "2026-12-01", hasta: "2026-12-31", ahora: hoy })).toEqual([]);
  });

  it("arma el texto con el enlace marcado", () => {
    const e = datos.calendario[0]!;
    const t = textoDePublicacion(datos, e, "camp1", "instagram");
    expect(t.titulo).toBe("El pan que dura");
    expect(t.descripcion).toContain("Dura 5 días");
    expect(t.descripcion).toContain("utm_campaign=camp1");
    const conNota = textoDePublicacion(datos, datos.calendario[2]!, "camp1", "instagram");
    expect(conNota.descripcion.match(/sol\.example/g)).toHaveLength(1);
    expect(conNota.descripcion).toContain("utm_content=c1");
  });

  it("dice qué está listo para aprobar y limita la selección a las cuentas del negocio", () => {
    const fechas = armarSemana({
      campanas: [{ id: "camp1", nombre: "Diciembre", estado: "lista", datos }],
      renders: new Map([["pr1", "r1"]]),
      ocupados: new Set(),
      proyectos: new Set(["pr1"]),
      publicaciones: new Map(),
      cuentas: [
        { id: "cu-otra", red: "instagram", usuario: "otra", alias: null, estado: "conectada" },
        { id: "cu-ig", red: "instagram", usuario: "sol", alias: "Sol", estado: "conectada" },
        { id: "cu-yt", red: "youtube", usuario: "sol", alias: null, estado: "conectada" },
      ],
      cuentasDeNegocio: new Map([["n1", ["cu-ig"]]]),
      desde: "2026-12-14",
      hasta: "2026-12-20",
      ahora: hoy,
    });
    expect(fechas.map((f) => [f.entradaId, f.estado])).toEqual([["e2", "pasada"], ["e1", "listo"], ["e3", "listo"]]);
    expect(fechas[1]!.cuentaId).toBe("cu-ig");
    expect(fechas[1]!.cuentas.map((c) => c.id)).toEqual(["cu-ig"]);
  });

  it("marca la que falló y la que ya se aprobó", () => {
    const d2 = structuredClone(datos);
    d2.calendario[0]!.aprobada = { cuentaId: "cu-ig", renderId: "r1", titulo: "T", descripcion: "D", en: hoy.toISOString() };
    d2.calendario[2]!.error = "No se pudo";
    const f = armarSemana({
      campanas: [{ id: "camp1", nombre: "Diciembre", estado: "lista", datos: d2 }],
      renders: new Map(), ocupados: new Set(), proyectos: new Set(["pr1"]), publicaciones: new Map(), cuentas: [],
      cuentasDeNegocio: new Map(), desde: "2026-12-17", hasta: "2026-12-18", ahora: hoy,
    });
    expect(f.map((x) => x.estado)).toEqual(["aprobada", "fallo"]);
    expect(f[0]!.titulo).toBe("T");
  });

  it("devuelve a revisión lo que no puede salir y ofrece sólo las cuentas libres", () => {
    const cuenta = (id: string) => ({ id, red: "instagram", usuario: id, alias: null, estado: "conectada" });
    const semana = (mas: Partial<Parameters<typeof armarSemana>[0]>, plan: unknown = datos) => armarSemana({
      campanas: [{ id: "camp1", nombre: "Diciembre", estado: "lista", datos: plan }, { id: "vieja", nombre: "Vieja", estado: "archivada", datos }, { id: "rota", nombre: "Rota", estado: "lista", datos: 1 }],
      renders: new Map([["pr1", "r1"]]), ocupados: new Set(), proyectos: new Set(["pr1"]), publicaciones: new Map(),
      archivos: new Map([["r1", { ruta: "pan/final.mp4", version: 3 }]]), cuentas: [cuenta("a"), cuenta("b")],
      cuentasDeNegocio: new Map([["n1", ["a", "b"]]]), desde: "2026-12-17", hasta: "2026-12-17", ahora: hoy, ...mas,
    });
    expect(semana({ usados: new Set(["r1:a"]) })).toMatchObject([{ estado: "listo", error: "", cuentaId: "b", cuentas: [{ id: "b" }], archivo: "pan/final.mp4", version: 3, revocable: false }]);
    expect(semana({ usados: new Set(["r1:a", "r1:b"]) })).toMatchObject([{ estado: "revisar", error: expect.stringContaining("Crea otra entrega"), cuentaId: null, cuentas: [] }]);
    // Sin cuentas conectadas no hay nada repetido que avisar.
    expect(semana({ usados: new Set(), cuentas: [] })).toMatchObject([{ estado: "listo", error: "" }]);
    expect(semana({ revision: {}, usados: new Set(["r1:a"]) })).toMatchObject([{ estado: "revisar", error: "Revisa el negocio y activa el piloto antes de aprobar.", cuentas: [{ id: "a" }, { id: "b" }] }]);
    const [bloqueada] = semana({ revision: {}, habilitados: new Set(["n1"]) });
    expect(bloqueada!.estado).toBe("revisar");
    expect(bloqueada!.error).not.toBe("");

    const { sello } = semana({})[0]!.cuentas[0]!;
    const aprobado = structuredClone(datos);
    aprobado.calendario[0]!.aprobada = { cuentaId: "a", renderId: "r1", titulo: "T", descripcion: "D", en: hoy.toISOString(), sello };
    expect(semana({ opciones: new Map() }, aprobado)).toMatchObject([{ estado: "aprobada", titulo: "T", cuentaId: "a", revocable: true }]);
    aprobado.calendario[0]!.nota = "Otra";
    expect(semana({ opciones: new Map() }, aprobado)).toMatchObject([{ estado: "fallo", error: expect.stringContaining("Retira la aprobación") }]);
  });
});

describe("reporte de un negocio", () => {
  const campana = {
    id: "camp1", nombre: "Diciembre", estado: "lista", actualizado: new Date(),
    datos: DatosCampana.parse({
      brief: { negocioId: "n1" },
      conceptos: [{ id: "c1", nombre: "Pan", proyectoId: "pr1" }],
      calendario: [
        { id: "e1", conceptoId: "c1", ubicacion: "instagram-reels", fecha: "2026-12-10", hora: "18:00", hecho: true },
        { id: "e2", conceptoId: "c1", ubicacion: "instagram-reels", fecha: "2026-12-28", hora: "18:00" },
      ],
      prueba: { resultados: { c1: { unidades: 100, conversiones: 7 } } },
    }),
  };
  const otra = { ...campana, id: "camp2", datos: DatosCampana.parse({ brief: { negocioId: "otro" }, conceptos: [{ id: "c9", nombre: "X", proyectoId: "pr9" }] }) };
  const pub = (id: string, extra: object) => ({
    id, proyectoId: "pr1", cuentaId: "cu-x", titulo: id, estado: "publicada", publicadaEn: new Date("2026-12-10T20:00:00"), programada: null,
    urlExterna: "https://instagram.com/p/1", vistas: null, meGusta: null, comentarios: null, compartidos: null, red: "instagram", ...extra,
  });

  it("atribuye el fallo al intento sin fecha y conserva el negocio original aunque cambie la cuenta", () => {
    const fallo = pub("sin-fecha", { negocioId: "n1", estado: "fallida", proyectoId: "suelto", publicadaEn: null,
      creado: new Date("2026-11-30T12:00:00"), actualizado: new Date("2026-12-01T12:00:00") });
    expect(armarReporte({ negocioId: "n1", marketing: marketing(), campanas: [], publicaciones: [fallo], mes: "2026-12" }).fallidas).toBe(1);
  });

  it("distingue vistas desconocidas, interacciones y ceros medidos", () => {
    const reporte = (extra: object) => armarReporte({ negocioId: "n1", marketing: marketing(), campanas: [campana], publicaciones: [pub("a", extra)], mes: "2026-12" });
    const incompleto = reporte({ comentarios: 3 });
    expect(incompleto.cifras).toMatchObject({ conVistas: 0, conInteracciones: 1 });
    expect(incompleto.porRed[0]!.vistas).toBeNull();
    expect(incompleto.metas[0]!.actual).toBeNull();
    const cero = reporte({ vistas: 0 });
    expect(cero.cifras).toMatchObject({ conVistas: 1, conInteracciones: 0 });
    expect(cero.metas[0]!.actual).toBe(0);
  });

  it("prefiere el id publicado al video reutilizado y evita duplicar resultados ambiguos", () => {
    const segunda = structuredClone(campana);
    segunda.id = "camp3";
    segunda.datos.calendario[0]!.publicacionId = "exacta";
    const r = armarReporte({
      negocioId: "n1", marketing: marketing(), campanas: [segunda, campana, otra],
      publicaciones: [pub("exacta", { vistas: 8 }), pub("dudosa", { vistas: 4 }), pub("ajena", { cuentaId: "cu-ig", proyectoId: "pr9", vistas: 100 })],
      mes: "2026-12",
    });
    expect(r.cifras.vistas).toBe(12);
    expect(r.campanas.map((c) => [c.id, c.publicadas])).toEqual([["camp3", 1], ["camp1", 0]]);
  });

  it("cuenta sólo lo del negocio en el mes y llena la meta de vistas sola", () => {
    const r = armarReporte({
      negocioId: "n1",
      marketing: marketing(),
      campanas: [campana, otra],
      publicaciones: [
        pub("a", { vistas: 400, meGusta: 30 }),
        pub("b", { vistas: 900, proyectoId: "pr-suelto", cuentaId: "cu-ig" }),
        pub("c", { vistas: 5000, proyectoId: "pr9" }),
        pub("d", { vistas: 50, publicadaEn: new Date("2026-11-30T12:00:00") }),
        pub("e", { estado: "fallida" }),
      ],
      mes: "2026-12",
    });
    expect(r.publicadas).toBe(2);
    expect(r.fallidas).toBe(1);
    expect(r.cifras.vistas).toBe(1300);
    expect(r.mejores.map((m) => m.id)).toEqual(["b", "a"]);
    expect(r.metas[0]).toMatchObject({ metrica: "vistas", actual: 1300, porcentaje: 100, sola: true });
    expect(r.campanas).toEqual([expect.objectContaining({ id: "camp1", publicadas: 1, planeadas: 2, conversiones: 7 })]);
    expect(r.pendientes).toBe(1);
  });
});

describe("publicar la web en Netlify", () => {
  it("sólo con una llave de verdad", () => {
    expect(llaveNetlify({})).toBeNull();
    expect(llaveNetlify({ GEEPER_NETLIFY_TOKEN: "corta" })).toBeNull();
    expect(llaveNetlify({ GEEPER_NETLIFY_TOKEN: " nfp_abcdefghijklmnopqrstuvwxyz " })).toBe("nfp_abcdefghijklmnopqrstuvwxyz");
    expect(nombreDeSitio("Panadería Sol!", "a1b2c3")).toBe("panaderia-sol-a1b2c3");
  });

  it("crea el sitio la primera vez y después sólo sube la versión nueva", async () => {
    const llamadas: string[] = [];
    const pedir = (async (url: string, init: RequestInit) => {
      llamadas.push(`${init.method} ${url}`);
      if (url.endsWith("/sites")) return Response.json({ id: "s1", ssl_url: "https://sol.netlify.app" });
      return Response.json({ ssl_url: "https://sol.netlify.app" });
    }) as unknown as typeof fetch;
    const zip = new Uint8Array([1, 2, 3]);
    expect(await publicarEnNetlify({ zip, sitio: null, nombre: "sol", llave: "x".repeat(20), pedir })).toEqual({ sitio: "s1", url: "https://sol.netlify.app" });
    await publicarEnNetlify({ zip, sitio: "s1", nombre: "sol", llave: "x".repeat(20), pedir });
    expect(llamadas).toEqual(["POST https://api.netlify.com/api/v1/sites", "POST https://api.netlify.com/api/v1/sites/s1/deploys", "POST https://api.netlify.com/api/v1/sites/s1/deploys"]);
  });

  it("explica una llave rechazada", async () => {
    const pedir = (async () => new Response("", { status: 401 })) as unknown as typeof fetch;
    await expect(publicarEnNetlify({ zip: new Uint8Array(), sitio: "s1", nombre: "sol", llave: "x".repeat(20), pedir })).rejects.toThrow(/no aceptó la llave/);
  });
});

void EntradaCalendario;

describe("página para el cliente", () => {
  it("muestra ideas y calendario sin nada interno y escapa el texto", async () => {
    const { htmlParaCliente } = await import("@/servicios/marketing/para-cliente");
    const d = DatosCampana.parse({
      brief: { marca: "Sol <b>", destino: "https://sol.example/" },
      conceptos: [{ id: "c1", nombre: "Pan", gancho: "Pan <script>", promesa: "Rico", cta: "Pide", proyectoId: "pr-secreto" }],
      calendario: [{ id: "e1", conceptoId: "c1", ubicacion: "instagram-reels", fecha: "2026-12-21", hora: "18:00", nota: "Nota pública" }],
    });
    const html = htmlParaCliente({ id: "camp1", nombre: "Diciembre", datos: d, generado: new Date("2026-12-16T12:00:00Z") });
    expect(html).toContain("Sol &lt;b&gt;");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("pr-secreto");
    expect(html).toContain("Nota pública");
    expect(html).toContain("Instagram");
  });

  it("un negocio que es uno de tus productos, sin enlace propio, lleva a la página que dice su repo", () => {
    const delfin = Negocio.parse({ id: "d", nombre: "Delfín", enlace: "-" });
    const m = MarketingNegocio.parse({ productoDimerso: "delfin", catalogo: [{ id: "x", nombre: "Delfín", activo: true }] });
    const repo = infoProducto(fichaDeRepo("delfin", { readme: "# Delfín\n\nContesta mensajes.\n\n- Atiende WhatsApp con datos reales\n- Deja pendientes para el equipo\n", paquete: JSON.stringify({ homepage: "https://delfin.example.com" }) }));
    const datos = JSON.stringify(campanaDelMes(delfin, m, { inicio: "2026-12-21" }, repo));
    expect(datos).toContain("https://delfin.example.com");
    expect(datos).toContain("Atiende WhatsApp con datos reales");
    // Si su repo ya no está, la campaña se arma como la de cualquier negocio (y pide el enlace).
    expect(() => campanaDelMes(delfin, m, { inicio: "2026-12-21" }, null)).toThrow(/a dónde llevar/);
  });
});
