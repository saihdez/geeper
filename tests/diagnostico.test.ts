import { describe, expect, it } from "vitest";
import { puedeEntrar, revisarBuscadores, textoSinDibujar, type HechosBuscadores } from "@/lib/diagnostico/buscadores";
import { conVeces, leerCurva, normalDelCanal, revisarCanal, type VideoCrudo } from "@/lib/diagnostico/canal";
import { cadenaDe, revisarPerfil } from "@/lib/diagnostico/perfil";
import { AREAS, calificar, claveDe, costoAMano, cuentasTienda, porArreglar, tipoDeEnlace, type Revision } from "@/lib/diagnostico/tipos";
import { enlaceDeProducto, huellaDe, revisarWeb, type HechosWeb } from "@/lib/diagnostico/web";
import { filtrarIdeas, RespuestaDiagnostico } from "@/servicios/diagnostico";
import en from "../mensajes/en/diagnostico.json";
import es from "../mensajes/es/diagnostico.json";

const AHORA = Date.parse("2026-12-24T12:00:00Z");
const ver = (lista: Revision[], id: string) => lista.find((r) => r.id === id)?.veredicto;

describe("la nota", () => {
  const r = (area: Revision["area"], veredicto: Revision["veredicto"], peso = 1): Revision => ({ id: `${area}-${veredicto}`, area, peso, veredicto });

  it("lo que no se pudo comprobar no baja la nota: su peso se reparte", () => {
    const x = calificar("canal", [r("reparten", "bien"), r("clic", "bien"), r("quedan", "sinDatos"), r("vuelven", "bien")]);
    expect(x.nota).toBe(100);
    expect(x.areas.find((a) => a.id === "quedan")!.nota).toBeNull();
    expect(calificar("canal", []).nota).toBeNull();
  });

  it("se empieza por la primera área floja, aunque otra más abajo esté peor", () => {
    const revisiones = [r("reparten", "bien"), r("clic", "regular"), r("quedan", "mal"), r("vuelven", "mal")];
    const x = calificar("canal", revisiones);
    expect(x.primero).toBe("clic");
    expect(porArreglar("canal", revisiones, x.primero)[0]!.area).toBe("clic");
    expect(calificar("canal", [r("clic", "bien")]).primero).toBeNull();
  });

  it("los pesos de cada tipo suman 100", () => {
    for (const a of Object.values(AREAS)) expect(Object.values(a).reduce((n: number, x) => n + x, 0)).toBe(100);
  });
});

it("reconoce de qué es cada enlace", () => {
  expect(tipoDeEnlace("https://www.youtube.com/@canal")).toEqual({ tipo: "canal" });
  expect(tipoDeEnlace("@canal")).toEqual({ tipo: "canal" });
  expect(tipoDeEnlace("instagram.com/alguien")).toEqual({ tipo: "perfil", red: "Instagram" });
  expect(tipoDeEnlace("minegocio.com")).toEqual({ tipo: "web" });
  expect(tipoDeEnlace("hola que tal")).toBeNull();
  expect(tipoDeEnlace("")).toBeNull();
  expect(claveDe("HTTPS://www.Ejemplo.com/?utm=1")).toBe("ejemplo.com");
});

it("las cuentas salen sólo de lo que escribe la persona", () => {
  expect(costoAMano(10, 8)).toEqual({ horas: 43, dinero: 344 });
  expect(cuentasTienda(2000, 20, 50)).toEqual({ porMil: 10, ventas: 1000, unaMas: 100 });
  expect(cuentasTienda(10, 20, 50)).toBeNull();
  expect(cuentasTienda(0, 0, 50)).toBeNull();
});

const PAGINA: HechosWeb = {
  url: "https://ejemplo.com/", titulo: "Pasteles por encargo en Santo Domingo", descripcion: "Pide tu pastel para bodas y cumpleaños, con entrega el mismo día en toda la ciudad.",
  h1: ["Tu pastel listo mañana"], texto: "Tu pastel, tus sabores, te lo llevamos. Desde US$ 20. Lo que dicen nuestros clientes. © 2026", primeraPantalla: "Tu pastel listo mañana",
  viewport: true, desborde: 0, imagenCompartir: true, datos: ["Bakery"],
  enlaces: [{ href: "https://wa.me/1", texto: "Escríbenos", arriba: true }, { href: "https://ejemplo.com/nosotros", texto: "Nosotros", arriba: false }, { href: "https://ejemplo.com/privacidad", texto: "Privacidad", arriba: false }],
  botones: [], formulario: false, pideClave: false, buscador: false, fotos: [{ src: "https://ejemplo.com/a.jpg", ancho: 300, rota: false }],
  ordenes: "", canonica: "", subtitulos: [], sinTexto: { total: 1, sinTexto: 0 },
};
const EXTRAS = { html: '<script src="https://www.googletagmanager.com/gtag/js"></script>', pesos: [{ src: "https://ejemplo.com/a.jpg", bytes: 90_000 }], producto: null, ahora: new Date(AHORA) };

describe("una web", () => {
  it("bien hecha saca 100", () => {
    expect(revisarWeb(PAGINA, EXTRAS).filter((r) => r.veredicto !== "bien").map((r) => r.id)).toEqual([]);
  });

  it("encuentra lo que falla", () => {
    const mala = revisarWeb(
      { ...PAGINA, url: "http://ejemplo.com/", titulo: "Inicio", h1: ["Bienvenidos"], texto: "Somos una empresa. Nosotros, nuestra historia, nuestros valores. Contamos con años. © 2015-2019", enlaces: [], desborde: 120, fotos: [{ src: "https://ejemplo.com/foto%20rota.jpg", ancho: 10, rota: true }] },
      { ...EXTRAS, html: "", pesos: [{ src: "https://ejemplo.com/b.png", bytes: 4_000_000 }] },
    );
    for (const id of ["candado", "tituloGoogle", "tituloPrincipal", "hablaDelCliente", "precios", "alDia", "celular", "fotosRotas", "fotosPesadas", "medicion", "contactoArriba", "contactoTocable"]) expect(ver(mala, id), id).toBe("mal");
    expect(mala.find((r) => r.id === "fotosRotas")!.pruebas).toEqual(["foto rota.jpg"]);
  });

  it("una página de casos, de precios o «Acerca de» cuenta aunque la portada no lo repita", () => {
    const enlace = (href: string, texto = "") => ({ href, texto, arriba: false });
    const sin = { ...PAGINA, texto: "Tu negocio, tus ventas.", enlaces: [] };
    const con = { ...sin, enlaces: [enlace("https://ejemplo.com/casos/ana"), enlace("https://ejemplo.com/es/precios"), enlace("https://ejemplo.com/acerca-de", "Acerca de")] };
    const ajenos = { ...sin, enlaces: [enlace("https://otra.com/casos/ana"), enlace("https://otra.com/precios"), enlace("https://otra.com/", "Conoce el producto")] };
    for (const id of ["opiniones", "precios", "quienes"]) {
      expect(ver(revisarWeb(con, EXTRAS), id), id).toBe("bien");
      expect(ver(revisarWeb(sin, EXTRAS), id), id).toBe("mal");
      expect(ver(revisarWeb(ajenos, EXTRAS), id), id).toBe("mal");
    }
  });

  it("la pantalla de entrar de una aplicación no se juzga como página de ventas", () => {
    const r = revisarWeb({ ...PAGINA, pideClave: true, texto: "Entra a tu cuenta", enlaces: [] }, EXTRAS);
    for (const id of ["opiniones", "precios", "contactoArriba", "medicion"]) expect(ver(r, id), id).toBe("sinDatos");
    expect(ver(r, "paginaPublica")).toBe("regular");
    expect(ver(r, "privacidad")).toBe("mal");
  });

  it("con píxeles de anuncios mira si pide permiso; sin ellos no opina", () => {
    const con = (html: string, botones = PAGINA.botones) => ver(revisarWeb({ ...PAGINA, botones }, { ...EXTRAS, html }), "permisoAnuncios");
    const pixel = '<script src="https://connect.facebook.net/en_US/fbevents.js"></script>';
    expect(con(EXTRAS.html)).toBeUndefined();
    expect(con(pixel)).toBe("regular");
    expect(con(pixel, [...PAGINA.botones, { texto: "Aceptar todas las cookies", arriba: false }])).toBe("bien");
    expect(con(`${pixel}<script>gtag('consent', 'default', {})</script>`)).toBe("bien");
    expect(huellaDe('<script src="https://www.googletagmanager.com/gtag/js?id=AW-123"></script>', PAGINA).medicion).toContain("Google Ads");
  });

  it("cuenta «tú» con tilde", () => {
    const r = revisarWeb({ ...PAGINA, texto: "Tú eliges, tú decides, tú mandas. Somos rápidos. Nosotros cumplimos." }, EXTRAS);
    expect(r.find((x) => x.id === "hablaDelCliente")).toMatchObject({ veredicto: "bien", valores: { ti: 3, nosotros: 2 } });
  });

  it("una tienda se revisa con su página de producto; sin ella, no se adivina", () => {
    const html = '<link href="https://cdn.shopify.com/x.css">';
    expect(huellaDe(html, PAGINA)).toMatchObject({ plataforma: "Shopify", tienda: true, medicion: [] });
    const enlaces = [{ href: "https://otra.com/products/no", texto: "", arriba: false }, { href: "https://ejemplo.com/products/pastel-rojo", texto: "", arriba: false }];
    expect(enlaceDeProducto({ url: PAGINA.url, enlaces })).toBe("https://ejemplo.com/products/pastel-rojo");
    expect(ver(revisarWeb(PAGINA, { ...EXTRAS, html }), "fichaBoton")).toBe("sinDatos");
    const producto = { ...PAGINA, texto: "US$ 30. Envíos a todo el país.", datos: ["Product"], botones: [{ texto: "Agregar al carrito", arriba: true }] };
    const r = revisarWeb(PAGINA, { ...EXTRAS, html, producto });
    expect([ver(r, "fichaPrecio"), ver(r, "fichaBoton"), ver(r, "fichaEnvio"), ver(r, "fichaDevolucion"), ver(r, "fichaFotos")]).toEqual(["bien", "bien", "bien", "mal", "mal"]);
  });
});

const TEXTO = "Preparamos pasteles artesanales para bodas cumpleaños aniversarios bautizos graduaciones reuniones familiares oficinas escuelas restaurantes hoteles cafeterías panaderías eventos corporativos entregas domicilio sabores chocolate vainilla fresa limón zanahoria nueces caramelo";
const BUSCADA: HechosBuscadores = {
  url: "https://ejemplo.com/", texto: TEXTO, crudo: `<html><body><p>${TEXTO.replace("cumpleaños", "cumplea&ntilde;os")}</p></body></html>`, robots: "", mapa: true, ordenes: "index, follow",
  canonica: "https://www.ejemplo.com/", subtitulos: ["¿Cuánto cuesta?", "¿Hacen entregas?"], fotos: { total: 4, sinTexto: 0 }, paginas: 8,
};

describe("Google y los asistentes de IA", () => {
  it("robots.txt: manda el grupo con su nombre y, dentro, la regla más larga", () => {
    const robots = "User-agent: *\nDisallow: /privado\nAllow: /privado/foto\n\nUser-agent: GPTBot\nUser-agent: PerplexityBot\nDisallow: / # nada\n\nUser-agent: Bingbot\nDisallow:";
    expect(puedeEntrar(robots, "Googlebot", "/")).toBe(true);
    expect(puedeEntrar(robots, "Googlebot", "/privado/x")).toBe(false);
    expect(puedeEntrar(robots, "Googlebot", "/privado/foto.jpg")).toBe(true);
    expect(puedeEntrar(robots, "PerplexityBot", "/")).toBe(false);
    expect(puedeEntrar(robots, "Bingbot", "/privado")).toBe(true);
    expect(puedeEntrar("User-agent: *\nDisallow: /*.pdf$", "Googlebot", "/a/b.pdf")).toBe(false);
    expect(puedeEntrar("User-agent: *\nDisallow: /*.pdf$", "Googlebot", "/a/b.pdf?x")).toBe(true);
    expect(puedeEntrar("User-agent: *\nDisallow: /$", "Googlebot", "/a")).toBe(true);
    expect(puedeEntrar("", "Googlebot", "/")).toBe(true);
  });

  it("bien hecha, nada que arreglar; bloquear a los que sólo entrenan no resta", () => {
    expect(revisarBuscadores(BUSCADA).filter((r) => r.veredicto !== "bien")).toEqual([]);
    expect(ver(revisarBuscadores({ ...BUSCADA, robots: "User-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /" }), "iaEntra")).toBe("bien");
  });

  it("encuentra lo que la esconde y no adivina lo que no pudo leer", () => {
    const mala = revisarBuscadores({ ...BUSCADA, robots: "User-agent: *\nDisallow: /", canonica: "https://plantilla.com/", crudo: '<div id="root"></div><script>pasteles</script>', mapa: false, subtitulos: [], fotos: { total: 4, sinTexto: 4 } });
    for (const id of ["googleEntra", "iaEntra", "direccionPropia", "textoDirecto", "mapaSitio", "fotosConTexto"]) expect(ver(mala, id), id).toBe("mal");
    expect(ver(revisarBuscadores({ ...BUSCADA, ordenes: "noindex" }), "googleEntra")).toBe("mal");
    const nada = revisarBuscadores({ ...BUSCADA, robots: null, crudo: null, mapa: null });
    for (const id of ["googleEntra", "iaEntra", "textoDirecto", "mapaSitio"]) expect(ver(nada, id), id).toBe("sinDatos");
    expect(textoSinDibujar("<p>hola</p>", "hola")).toBeNull();
  });
});

const video = (n: number, x: Partial<VideoCrudo> = {}): VideoCrudo => ({
  id: `video${n}`, titulo: `Cómo hacer pan número ${n}`, segundos: 300, vistas: 100, fecha: new Date(AHORA - n * 7 * 86_400_000).toISOString().slice(0, 10), capitulos: 0, descripcion: `Receta ${n} en https://mipan.com`, curva: null, ...x,
});

describe("un canal", () => {
  it("compara con lo normal del canal, sin los dos más nuevos", () => {
    const videos = Array.from({ length: 12 }, (_, i) => video(i + 1, { vistas: i < 2 ? 5 : 100 }));
    expect(normalDelCanal(videos, AHORA)).toEqual({ mediana: 100, comparados: 9 });
    expect(conVeces([video(1, { vistas: 350 })], 100, AHORA)[0]!.veces).toBe(3.5);
    expect(normalDelCanal([video(3), video(4)], AHORA).mediana).toBeNull();
    expect(conVeces([video(1)], null, AHORA)[0]!.veces).toBeNull();
    // Uno de hace años lleva mucho más tiempo sumando vistas: no se compara.
    expect(conVeces([video(100, { vistas: 9000 })], 100, AHORA)[0]!.veces).toBeNull();
  });

  it("lee la curva: la caída del comienzo y lo mejor guardado para el final", () => {
    const plana = Array.from({ length: 100 }, (_, i) => (i === 0 ? 1 : 0.8));
    expect(leerCurva(plana).caida).toBeCloseTo(0.2);
    expect(leerCurva(plana).alFinal).toBe(false);
    expect(leerCurva(Array.from({ length: 100 }, (_, i) => (i === 0 ? 1 : i > 90 ? 0.9 : 0.2)))).toMatchObject({ alFinal: true });
  });

  it("señala saludos, descripciones copiadas, huecos y videos largos sin partes", () => {
    const videos = [1, 2, 3, 12].map((n) => video(n, { descripcion: "La misma de siempre en todos mis videos", segundos: 900, inicio: "[Música] Hola a todos, bienvenidos" }));
    const r = revisarCanal({ descripcion: "", suscriptores: 10, listas: false, videos }, AHORA);
    for (const id of ["ritmo", "descripcionPropia", "capitulos", "saludo", "listas", "enlacePropio", "presentacion"]) expect(ver(r, id), id).toBe("mal");
    expect(ver(r, "arranque")).toBe("sinDatos");
    // YouTube los ignora con más de 60, no con más de 15.
    expect(ver(r, "hashtags")).toBe("bien");
    expect(ver(revisarCanal({ descripcion: "", suscriptores: null, listas: null, videos: [video(1, { descripcion: Array.from({ length: 61 }, (_, i) => `#a${i}`).join(" ") })] }, AHORA), "hashtags")).toBe("mal");
  });

  it("«por qué» despierta curiosidad aunque no lleve signo de pregunta", () => {
    const con = (titulo: string) => ver(revisarCanal({ descripcion: "", suscriptores: null, listas: null, videos: [video(1, { titulo })] }, AHORA), "titulosCuriosos");
    expect(con("Por qué fallan tus luces")).toBe("bien");
    expect(con("Mi vlog del domingo")).toBe("mal");
  });

  it("sin videos no inventa nada", () => {
    expect(calificar("canal", revisarCanal({ descripcion: "x", suscriptores: null, listas: null, videos: [] }, AHORA).filter((r) => r.area !== "vuelven")).nota).toBeNull();
  });
});

describe("un perfil", () => {
  const base = { nombre: "Ana | Repostería", bio: "Ayudo a novias con pasteles de repostería. 200 bodas. Reserva aquí 👇", oficio: "repostera de bodas", enlaceBio: "ana.com", ganchos: ["3 errores al elegir tu pastel de bodas"] };

  it("bien contado queda en verde; sin publicaciones no se juzgan", () => {
    expect(revisarPerfil(base, true).filter((r) => r.veredicto !== "bien")).toEqual([]);
    expect(ver(revisarPerfil({ ...base, ganchos: [] }, null), "ganchosSaludan")).toBe("sinDatos");
  });

  it("señala el nombre que no dice qué hace y el «info por privado»", () => {
    const r = revisarPerfil({ ...base, nombre: "Ana 🌸", bio: "Soñadora ✨ info por privado", ganchos: ["Hola, feliz lunes"] }, false);
    for (const id of ["nombreBuscable", "bioDice", "ganchosSaludan", "infoPrivado", "enlaceBio", "bioPaso"]) expect(ver(r, id), id).toBe("mal");
  });

  it("en LinkedIn mira el titular y cómo abre el «Acerca de»", () => {
    const de = (o: object) => revisarPerfil({ ...base, ...o }, true, "LinkedIn");
    expect(de({ nombre: "Repostera para bodas | 200 pasteles entregados" }).filter((r) => r.veredicto !== "bien")).toEqual([]);
    expect(ver(de({ nombre: "Repostera" }), "titular")).toBe("regular");
    expect(ver(de({ nombre: "CEO" }), "titular")).toBe("mal");
    expect(ver(de({ bio: "Soy una profesional apasionada.\nPasteles para bodas" }), "acercaAbre")).toBe("mal");
    expect(ver(de({ ganchos: ["Me complace anunciar mi nuevo puesto"] }), "ganchosSaludan")).toBe("mal");
    expect(revisarPerfil(base, true).some((r) => r.id === "titular" || r.id === "acercaAbre")).toBe(false);
  });

  it("los tres números sólo si cuadran", () => {
    expect(cadenaDe({ ...base, alcance: 1000, visitas: 50, clics: 0 })).toEqual({ alcance: 1000, visitas: 50, clics: 0 });
    expect(cadenaDe({ ...base, alcance: 10, visitas: 50, clics: 1 })).toBeUndefined();
    expect(cadenaDe({ ...base, alcance: 10 })).toBeUndefined();
  });
});

it("de la IA no pasa una cifra que nadie dio ni la mejora de un texto que no existía", () => {
  const r = filtrarIdeas({
    reescrituras: [{ antes: "Bienvenidos", despues: "Tu pastel en 24 horas", porque: "" }, { antes: "Bienvenidos", despues: "Tu pastel, listo mañana", porque: "" }, { antes: "No existe", despues: "Otra", porque: "" }],
    videos: [{ titulo: "3 errores", gancho: "Esto te cuesta clientes", porque: "" }, { titulo: "El error del pastel", gancho: "Nadie te lo dice", porque: "" }],
  }, ["Bienvenidos a la tienda"]);
  expect(r.reescrituras.map((x) => x.despues)).toEqual(["Tu pastel, listo mañana"]);
  expect(r.videos.map((x) => x.titulo)).toEqual(["El error del pastel"]);
});

it("una idea mal formada no tira las demás, y las promesas con palabras tampoco pasan", () => {
  const crudo = RespuestaDiagnostico.parse({
    reescrituras: [{ antes: "Making of (3×)", despues: "Cómo se hizo", porque: "Lo triplica" }, { antes: "Making of", despuer: "Mal escrito" }],
    videos: [{ titulo: "El truco que triplica tus animaciones", gancho: "Mira", porque: "" }, { titulo: "Luces", gancho: "Un ajuste las hace tres veces mejores", porque: "" }, { titulo: "Cómo iluminar una escena", gancho: "Tu escena se ve plana por esto", porque: "x".repeat(900) }],
  });
  const r = filtrarIdeas(crudo, ["Making of"]);
  expect(r.reescrituras).toEqual([{ antes: "Making of", despues: "Cómo se hizo", porque: "" }]);
  expect(r.videos).toEqual([{ titulo: "Cómo iluminar una escena", gancho: "Tu escena se ve plana por esto", porque: "" }]);
});

it("cada revisión y cada área tienen su explicación, en los dos idiomas", () => {
  const crudo: VideoCrudo[] = [video(1)];
  const revisiones = [
    ...revisarBuscadores(BUSCADA),
    ...revisarWeb(PAGINA, { ...EXTRAS, html: "cdn.shopify.com connect.facebook.net" }),
    ...revisarWeb({ ...PAGINA, pideClave: true }, EXTRAS),
    ...revisarCanal({ descripcion: "", suscriptores: null, listas: null, videos: crudo }, AHORA),
    ...revisarPerfil({ nombre: "", bio: "", oficio: "x", enlaceBio: "", ganchos: [] }, null),
    ...revisarPerfil({ nombre: "", bio: "", oficio: "x", enlaceBio: "", ganchos: [] }, null, "LinkedIn"),
  ];
  for (const textos of [es, en]) {
    expect(Object.keys(textos.revisiones).sort()).toEqual([...new Set(revisiones.map((r) => r.id))].sort());
    expect(Object.keys(textos.areas).sort()).toEqual([...new Set(Object.values(AREAS).flatMap((a) => Object.keys(a)))].sort());
  }
});
