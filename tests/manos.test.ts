import { describe, expect, it } from "vitest";
import { promptChat } from "@/lib/chat-asistente";
import { guiaManos, leerPlanIa, armarPaso, entenderPedido, limpiarDatos, manoPorId, MANOS, pasosDeIa, textoManos, type Catalogo } from "@/lib/manos";
import { MAPA } from "@/lib/plataforma-mapa";

const c: Catalogo = {
  apps: [{ id: "vectorcraft", nombre: "VectorCraft" }, { id: "filmcraft", nombre: "FilmCraft" }, { id: "photocraft", nombre: "PhotoCraft" }],
  cuentas: [{ red: "youtube", nombre: "YouTube (Mi canal)" }, { red: "tiktok", nombre: "TikTok (@yo)" }],
};
const sin = { hayVideo: false };
const con = { hayVideo: true };
const ids = (texto: string, x = sin, cat = c) => entenderPedido(texto, cat, x).map((p) => p.mano);

it("una pregunta sobre una herramienta no es una orden; un tema que empieza igual, sí", () => {
  for (const q of ["¿Para qué sirve la sección de Clips?", "Hola, Geepy, ¿para qué sirve la sección de clips?", "O la Geepy para que sirve la sección de clips.", "¿Cómo funciona Clips?", "Qué es un clip"]) expect(ids(q), q).toEqual([]);
  expect(ids("Crea un video sobre cómo funciona un motor")).toEqual(["video.crear"]);
  expect(ids("Saca clips de https://youtu.be/abc")).toEqual(["clips.buscar"]);
});

describe("manos: reconocer pedidos sin IA", () => {
  it("crear un video con su tema, tal como lo escribió", () => {
    const [p] = entenderPedido("Crea un video sobre cómo hacer pan casero", c, sin);
    expect(p).toMatchObject({ mano: "video.crear", datos: { tema: "cómo hacer pan casero" }, faltan: [], tarjeta: true });
  });

  it("encadena pasos y el video creado sigue en los siguientes", () => {
    const pasos = entenderPedido("crea un video sobre perros, tradúcelo al inglés y luego publícalo en YouTube", c, sin);
    expect(pasos.map((p) => p.mano)).toEqual(["video.crear", "video.traducir", "video.publicar"]);
    expect(pasos[0]!.datos.tema).toBe("perros");
    expect(pasos[1]!.datos.idioma).toBe("en");
    expect(pasos[2]!.datos.red).toBe("youtube");
    expect(pasos[2]!.aparte).toMatch(/YouTube/);
  });

  it("«y» sin otra orden detrás es parte del tema", () => {
    const pasos = entenderPedido("hazme un video sobre perros y gatos", c, sin);
    expect(pasos).toHaveLength(1);
    expect(pasos[0]!.datos.tema).toBe("perros y gatos");
  });

  it("una parte que no se entiende hace que se lea como una sola orden", () => {
    const pasos = entenderPedido("crea un video sobre mi tienda y haz que sea gracioso", c, sin);
    expect(pasos.map((p) => p.mano)).toEqual(["video.crear"]);
    expect(pasos[0]!.datos.tema).toContain("gracioso");
  });

  it("formato horizontal", () => {
    expect(entenderPedido("genera un video horizontal sobre el clima", c, sin)[0]!.datos.formato).toBe("16:9");
  });

  it("apps de Media: instalar, abrir y pedirle algo", () => {
    expect(entenderPedido("instala vectorcraft", c, sin)[0]).toMatchObject({ mano: "app.instalar", datos: { app: "vectorcraft" } });
    expect(entenderPedido("abre Film Craft", c, sin)[0]).toMatchObject({ mano: "app.abrir", datos: { app: "filmcraft" } });
    expect(entenderPedido("dibuja un logo de una taza en VectorCraft", c, sin)[0]).toMatchObject({ mano: "app.pedir", datos: { app: "vectorcraft" } });
  });

  it("clips con su enlace", () => {
    expect(entenderPedido("saca clips de https://youtu.be/abc123", c, sin)[0]).toMatchObject({ mano: "clips.buscar", datos: { enlace: "https://youtu.be/abc123" }, faltan: [] });
    expect(entenderPedido("quiero clips de mi stream", c, sin)[0]).toMatchObject({ mano: "clips.buscar", faltan: ["enlace"] });
  });

  it("web, campaña y juego", () => {
    expect(entenderPedido("¿qué pregunta la gente sobre barbería?", c, sin)[0]).toMatchObject({ mano: "gente.pregunta", datos: { tema: "barbería" } });
    expect(entenderPedido("aprende de @platzi en YouTube", c, sin)[0]).toMatchObject({ mano: "cuenta.seguir", datos: { cuenta: "@platzi", red: "youtube" } });
    expect(entenderPedido("sigue a @salon.aurora", c, sin)[0]).toMatchObject({ mano: "cuenta.seguir", faltan: ["red"] });
    expect(entenderPedido("dime lo que busca la gente", c, sin)[0]).toMatchObject({ mano: "gente.pregunta", faltan: ["tema"] });
    expect(entenderPedido("búscame clientes: salones de belleza en Heredia, Costa Rica", c, sin)[0]).toMatchObject({ mano: "clientes.buscar", datos: { giro: "belleza", zona: "Heredia, Costa Rica" } });
    expect(entenderPedido("revisa el SEO de https://ejemplo.com", c, sin)[0]).toMatchObject({ mano: "pagina.revisar", datos: { enlace: "https://ejemplo.com" } });
    expect(entenderPedido("hazme una web para mi panadería La Espiga", c, sin)[0]).toMatchObject({ mano: "web.crear", datos: { nombre: "panadería La Espiga" } });
    expect(entenderPedido("hazme una web parecida a https://la-espiga.example", c, sin)[0]).toMatchObject({ mano: "web.desdeOtra", datos: { enlace: "https://la-espiga.example" } });
    expect(entenderPedido("copia mi web https://mipan.example en Geeper, es mía", c, sin)[0]).toMatchObject({ mano: "web.desdeOtra", datos: { propia: "si" } });
    expect(entenderPedido("crea una campaña de anuncios para el lanzamiento de verano", c, sin)[0]).toMatchObject({ mano: "campana.crear", datos: { nombre: "lanzamiento de verano" } });
    expect(entenderPedido("haz una campaña para Verano 2027", c, sin)[0]!.datos.nombre).toBe("Verano 2027");
    const juego = entenderPedido("crea un juego de una nave que esquiva meteoritos y gana al llegar a la luna", c, sin)[0]!;
    expect(juego).toMatchObject({ mano: "juego.crear", faltan: [] });
  });

  it("dentro de un video: música, voz y terminar", () => {
    expect(entenderPedido("ponle música alegre con guitarra", c, con)[0]).toMatchObject({ mano: "video.musica", datos: { animo: "upbeat", descripcion: "guitarra" } });
    expect(ids("rehace la voz", con)).toEqual(["video.voz"]);
    expect(ids("exporta el video final", con)).toEqual(["video.armar"]);
  });

  it("pregunta lo que falta y no inventa", () => {
    expect(entenderPedido("tradúcelo", c, con)[0]!.faltan).toEqual(["idioma"]);
    // Sin cuentas conectadas no puede elegir la red.
    expect(entenderPedido("publícalo", { ...c, cuentas: [] }, con)[0]!.faltan).toEqual(["red"]);
    // Con una sola cuenta, va a esa.
    expect(entenderPedido("publícalo", { ...c, cuentas: [c.cuentas[0]!] }, con)[0]!.datos.red).toBe("youtube");
  });

  it("lo que pide cambiar Geeper va a ShadyAI", () => {
    expect(entenderPedido("cambia el color de los botones de geeper", c, sin)[0]).toMatchObject({ mano: "shady.pedir" });
    expect(ids("con un programa convierte este pdf a imágenes")).toEqual(["programa.pedir"]);
  });

  it("lo que no es una orden de Geeper no se convierte en pasos", () => {
    expect(ids("qué tiempo hará mañana")).toEqual([]);
    expect(ids("hola")).toEqual([]);
    expect(ids("¿para qué sirve VectorCraft?")).toEqual([]);
    expect(ids("instala algo")).toEqual([]);
  });
});

describe("manos: lo que en la app es un formulario", () => {
  const cat: Catalogo = { ...c, opciones: { "avatar.estilo": [{ valor: "realista", etiqueta: "Realista" }], voces: [{ valor: "kokoro:ef_dora", etiqueta: "Dora" }], redes: [{ valor: "youtube", etiqueta: "YouTube" }] } };
  const uno = (texto: string, x = sin) => entenderPedido(texto, cat, x)[0];

  it("avatar antes que video, y el permiso sólo si hay foto", () => {
    const p = uno("crea un avatar de una mujer de 30 años con lentes para mis videos")!;
    expect(p).toMatchObject({ mano: "avatar.crear", faltan: [] });
    expect(p.datos.descripcion).toMatch(/mujer de 30/);
    expect(armarPaso(manoPorId("avatar.crear")!, { descripcion: "x", foto: "yo.jpg" }, cat).faltan).toEqual(["consiento"]);
    expect(armarPaso(manoPorId("avatar.crear")!, { descripcion: "x", foto: "yo.jpg", consiento: "si" }, cat).faltan).toEqual([]);
  });

  it("escena 3D, invitación y voces", () => {
    expect(uno("haz una escena 3D de mi logo girando sobre un fondo azul")).toMatchObject({ mano: "escena3d.crear", faltan: [] });
    const inv = uno("crea una invitación para la boda de Ana y Luis")!;
    expect(inv).toMatchObject({ mano: "invitacion.crear", datos: { tipo: "boda", nombres: "Ana y Luis" } });
    expect(inv.faltan).toEqual(["fecha", "hora", "lugar", "whatsapp"]);
    expect(uno("clona mi voz")).toMatchObject({ mano: "voz.clonar", faltan: ["nombre", "audio", "consiento"] });
    expect(uno("diseña una voz de hombre mayor, grave y tranquila")).toMatchObject({ mano: "voz.disenar", faltan: [] });
    expect(uno("graba una voz que diga: bienvenidos a la panadería")).toMatchObject({ mano: "audio.voz", datos: { texto: "bienvenidos a la panadería" } });
  });

  it("música suelta sin video; con un video abierto va al video", () => {
    expect(uno("crea una canción alegre sobre el verano")).toMatchObject({ mano: "audio.musica", datos: { animo: "upbeat" } });
    expect(uno("ponle música tranquila", con)!.mano).toBe("video.musica");
    expect(uno("ponle efectos de sonido", con)).toMatchObject({ mano: "video.sonidos", datos: {} });
    expect(uno("agrega un sonido de lluvia en el segundo 12", con)).toMatchObject({ mano: "video.sonidos", datos: { sonido: "lluvia", segundo: "12" } });
    expect(uno("ponle sonidos")?.mano).not.toBe("video.sonidos");
    expect(uno("ponle música tranquila")!.mano).not.toBe("video.musica");
  });

  it("imágenes: crear, quitar fondo y otro ángulo", () => {
    expect(uno("crea 3 imágenes de un gato astronauta en vertical")).toMatchObject({ mano: "imagen.crear", datos: { cantidad: "3", formato: "vertical" } });
    expect(uno("quítale el fondo a esta foto")).toMatchObject({ mano: "imagen.fondo", faltan: ["imagen"] });
    expect(uno("haz una caricatura de esta foto")).toMatchObject({ mano: "imagen.accion", datos: { accion: "dibujo:caricatura" }, faltan: ["imagen"] });
    expect(uno("pon mi logo en una taza")).toMatchObject({ mano: "imagen.accion", datos: { accion: "logo-objeto:taza" } });
    expect(uno("agranda esta foto a vertical")).toMatchObject({ datos: { accion: "ampliar:9:16" } });
    expect(uno("crea una imagen de un gato en acuarela")).toMatchObject({ mano: "imagen.crear" });
    expect(uno("pasa esta foto a 3D")).toMatchObject({ mano: "imagen.a3d", faltan: ["imagen"] });
    expect(uno("quiero ver la foto del producto de perfil")).toMatchObject({ mano: "imagen.angulo", datos: { lado: "perfil" }, faltan: ["imagen"] });
  });

  it("tablero, estilo, negocio y conectar una cuenta", () => {
    expect(uno("crea un tablero de ideas para la boda")).toMatchObject({ mano: "tablero.crear", datos: { nombre: "la boda" } });
    expect(uno("crea un estilo llamado Verano con color #E4572E")).toMatchObject({ mano: "estilo.crear", datos: { color: "#E4572E" } });
    expect(uno("agrega mi negocio Tacos Don Luis")).toMatchObject({ mano: "negocio.crear", faltan: ["enlace"] });
    expect(uno("conecta mi cuenta de YouTube")).toMatchObject({ mano: "cuenta.conectar", datos: { red: "youtube" }, faltan: [] });
  });

  it("fechas y horas mal escritas no se aceptan", () => {
    const m = manoPorId("invitacion.crear")!;
    expect(limpiarDatos(m, { fecha: "mañana", hora: "25:00" }, cat)).toEqual({});
    expect(limpiarDatos(m, { fecha: "2027-02-14", hora: "19:30" }, cat)).toEqual({ fecha: "2027-02-14", hora: "19:30" });
  });

  it("la IA no puede poner archivos", () => {
    const [p] = pasosDeIa([{ mano: "imagen.fondo", datos: { imagen: "/etc/passwd" } }], cat);
    expect(p!.datos).toEqual({});
    expect(textoManos(cat)).toContain("archivo: lo elige la persona");
  });
});

describe("manos: datos y la IA", () => {
  it("limpia datos desconocidos y opciones que no existen", () => {
    const m = manoPorId("video.traducir")!;
    expect(limpiarDatos(m, { idioma: "klingon", extra: "x" }, c)).toEqual({});
    expect(limpiarDatos(m, { idioma: "pt" }, c)).toEqual({ idioma: "pt" });
  });

  it("el plan de la IA sólo deja manos que existen", () => {
    const pasos = pasosDeIa([{ mano: "video.crear", datos: { tema: "faros", inventado: 1 } }, { mano: "borrar.todo", datos: {} }, { mano: "video.publicar", datos: { red: "myspace" } }], c);
    expect(pasos.map((p) => p.mano)).toEqual(["video.crear", "video.publicar"]);
    expect(pasos[0]!.datos).toEqual({ tema: "faros" });
    expect(pasos[1]!.faltan).toEqual(["red"]);
  });

  it("publicar pide un segundo «sí» sólo cuando ya sabe dónde", () => {
    expect(armarPaso(manoPorId("video.publicar")!, {}, c).aparte).toBeUndefined();
    expect(armarPaso(manoPorId("video.publicar")!, { red: "tiktok", privacidad: "privado" }, c).aparte).toMatch(/TikTok.*privado/);
  });

  it("el prompt del chat lleva las manos y pide el plan", () => {
    const prompt = promptChat({ mensaje: "hazme un video y publícalo", pagina: "Inicio", acciones: [], recomendaciones: [], historial: [] }, undefined, textoManos(c));
    for (const m of MANOS) expect(prompt).toContain(m.id);
    expect(prompt).toContain('"plan"');
    expect(prompt).toContain("vectorcraft");
  });
});

describe("manos y el mapa de la plataforma", () => {
  it("cada mano vive en una parte del mapa, sin ids repetidos", () => {
    for (const m of MANOS) if (m.destino !== "video") expect(MAPA[m.destino], m.id).toBeDefined();
    expect(new Set(MANOS.map((m) => m.id)).size).toBe(MANOS.length);
  });

  it("las secciones donde se crea algo tienen al menos una mano", () => {
    const con = new Set(MANOS.map((m) => m.destino));
    for (const s of ["nuevo", "clips", "webs", "anuncios", "juegos", "apps", "shady", "programas", "cuentas", "avatares", "videoModelo", "oneShot", "escenas3d", "invitaciones", "audio", "crearImagen", "quitarFondo", "angulos", "tablero", "negocio"] as const) expect(con.has(s), s).toBe(true);
  });
});

describe("ShadyAI en el panel: el plan sale de una respuesta libre", () => {
  it("separa el texto del bloque y descarta lo que no existe", () => {
    const { texto, plan } = leerPlanIa('Te lo preparo.\n```plan\n[{"mano":"video.crear","datos":{"tema":"café"}},{"mano":"inventada"}]\n```');
    expect(texto).toBe("Te lo preparo.");
    expect(pasosDeIa(plan, { apps: [], cuentas: [] }).map((p) => [p.mano, p.datos.tema])).toEqual([["video.crear", "café"]]);
  });
  it("sin bloque queda igual; mal escrito o cortado no propone nada ni se muestra", () => {
    expect(leerPlanIa("Hola")).toEqual({ texto: "Hola", plan: [] });
    expect(leerPlanIa('Va.\n```plan\n[{"mano":')).toEqual({ texto: "Va.", plan: [] });
  });
  it("la guía enseña el formato que se lee", () => {
    const guia = guiaManos("- x(): y", { hayVideo: true });
    expect(leerPlanIa(guia).plan).toEqual([{ mano: "id", datos: { clave: "valor" } }]);
    expect(guia).toContain("Hay un video abierto");
  });
});

it("toda mano sale en un grupo de las tarjetas del asistente", async () => {
  const { GRUPOS } = await import("@/components/habilidades-asistente");
  const prefijos = Object.values(GRUPOS).flat() as string[];
  expect(MANOS.filter((m) => !prefijos.includes(m.id.split(".")[0]!)).map((m) => m.id)).toEqual([]);
});
