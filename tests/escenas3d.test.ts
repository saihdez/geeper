import path from "node:path";
import { describe, expect, it } from "vitest";
import { servible } from "@/lib/archivos-servibles";
import { archivoBlender } from "@/lib/blender";
import {
  adivinarEscena, rutaPortada3d, rutaVideo3d, filtroAmbiente, ampliarDe, archivosCorrida3d, argsVideo3d, cifrasDe, faltaEnPedido, leerCuadro, normalizarSugerencia, Pedido3d, pedidoParaBlender, promptEscena, textoCitado, tituloDe,
  type Corrida3d,
} from "@/servicios/escenas3d";
import { INFO_PLANTILLAS, MAX_PIEZAS_PILA, minutosEstimados, PALETAS_3D, PLANTILLAS_3D, valorPorPieza } from "@/lib/escenas3d-catalogo";
import { frasesConPuntos, frasesPorSilencios, partirFrases, tiemposDeFrases } from "@/lib/escenas3d-frases";
import { sumaEsperada } from "@/lib/instalar-craft";
import { archivoRhubarb } from "@/lib/rhubarb";

const colores = { fondo: "#101010", fondo2: null, principal: "#ff0000", acento: "#ffffff" };
const pedido = (x: Partial<Pedido3d> = {}) => Pedido3d.parse({ plantilla: "texto", colores, ...x });

describe("Pedido3d", () => {
  it("pone valores por defecto razonables", () => {
    const p = pedido({ texto: "Hola" });
    expect(p).toMatchObject({ estilo: "brillante", movimiento: "entra", formato: "9:16", duracion: 5, calidad: "normal", archivo: null });
  });
  it("rechaza colores que no son #RRGGBB y duraciones fuera de rango", () => {
    expect(() => pedido({ colores: { ...colores, fondo: "red" } })).toThrow();
    expect(() => pedido({ duracion: 90 })).toThrow();
    expect(() => pedido({ archivo: "../../etc/passwd" })).toThrow();
  });
});

describe("faltaEnPedido", () => {
  it("muestra primero el problema de la plantilla, después la voz y por último el fondo", () => {
    const base = { plantilla: "datos", archivo_voz: "voz.txt", fondo_salida: "foto" } as const;
    expect(faltaEnPedido(pedido({ ...base, archivo: "imagen.gif" }))).toBe("La foto tiene que ser PNG, JPG o WebP.");
    expect(faltaEnPedido(pedido(base))).toBe("Escribe al menos un número.");
    const completo = { ...base, datos: [{ etiqueta: "A", valor: 1 }] };
    expect(faltaEnPedido(pedido(completo))).toMatch(/grabación/);
    expect(faltaEnPedido(pedido({ ...completo, archivo_voz: "voz.WEBM" }))).toMatch(/foto de fondo/);
  });
  it("pide lo obligatorio de cada plantilla", () => {
    expect(faltaEnPedido(pedido({ texto: "  " }))).toMatch(/texto/);
    expect(faltaEnPedido(pedido({ plantilla: "producto" }))).toMatch(/foto/);
    expect(faltaEnPedido(pedido({ plantilla: "logo" }))).toMatch(/logo/);
    expect(faltaEnPedido(pedido({ plantilla: "fondo" }))).toBeNull();
    expect(faltaEnPedido(pedido({ plantilla: "caja" }))).toBeNull();
  });
  it("revisa el tipo de archivo según la plantilla", () => {
    expect(faltaEnPedido(pedido({ plantilla: "logo", archivo: "entrada.svg" }))).toBeNull();
    expect(faltaEnPedido(pedido({ plantilla: "logo", archivo: "entrada.jpg" }))).toMatch(/SVG o PNG/);
    expect(faltaEnPedido(pedido({ plantilla: "producto", archivo: "entrada.svg" }))).toMatch(/PNG, JPG/);
    expect(faltaEnPedido(pedido({ plantilla: "producto", archivo: "entrada.webp" }))).toBeNull();
  });
});

describe("tituloDe", () => {
  it("usa el nombre de la plantilla y el texto, recortado", () => {
    expect(tituloDe(pedido({ texto: "Gran  apertura" }))).toBe("Título en 3D: «Gran apertura»");
    expect(tituloDe(pedido({ plantilla: "fondo" }))).toBe("Fondo en movimiento");
    expect(tituloDe(pedido({ texto: "x".repeat(60) }))).toMatch(/…»$/);
  });
});

describe("pedidoParaBlender", () => {
  const op = { dir: "/datos/escenas-3d/a", cuadros: "/tmp/c", hdri: null, dispositivo: "gpu" as const };
  it("el archivo va como logo en la plantilla de logo y como imagen en las demás", () => {
    const l = pedidoParaBlender(pedido({ plantilla: "logo", archivo: "entrada.svg" }), op);
    expect(l.logo).toBe(path.join("/datos/escenas-3d/a", "entradas", "entrada.svg"));
    expect(l.imagen).toBeNull();
    const p = pedidoParaBlender(pedido({ plantilla: "producto", archivo: "entrada.png" }), op);
    expect(p.imagen).toBe(path.join("/datos/escenas-3d/a", "entradas", "entrada.png"));
    expect(p.logo).toBeNull();
  });
  it("sin archivo no manda rutas", () => {
    const t = pedidoParaBlender(pedido({ texto: "Hola" }), op);
    expect(t).toMatchObject({ imagen: null, logo: null, dispositivo: "gpu", cuadros: "/tmp/c", texto: "Hola" });
  });
});

describe("leerCuadro", () => {
  it("lee el avance que imprime escena3d.py", () => {
    expect(leerCuadro("GEEPER_CUADRO 12 150")).toEqual({ n: 12, total: 150 });
    expect(leerCuadro("Fra:12 Mem:1.2M")).toBeNull();
  });
});

describe("«Descríbelo y lo armo» por palabras", () => {
  it("elige la plantilla por lo que se pide", () => {
    expect(adivinarEscena("mi logo girando en metal").plantilla).toBe("logo");
    expect(adivinarEscena("una caja de regalo que revele el premio").plantilla).toBe("caja");
    expect(adivinarEscena("mi perfume en un pedestal con el precio").plantilla).toBe("producto");
    expect(adivinarEscena("fondo de partículas brillantes").plantilla).toBe("fondo");
    expect(adivinarEscena("un título que diga Hola").plantilla).toBe("texto");
  });
  it("saca el texto entre comillas o después de «que diga»", () => {
    expect(textoCitado("un título que diga «Gran apertura»")).toBe("Gran apertura");
    expect(textoCitado('título "Promo 2x1" rojo')).toBe("Promo 2x1");
    expect(textoCitado("un título dorado que diga Hasta mañana.")).toBe("Hasta mañana");
    expect(textoCitado("algo bonito")).toBe("");
  });
  it("entiende colores, material y movimiento", () => {
    const s = adivinarEscena("un título rojo de metal que caiga rebotando, fondo negro, que diga «Ya»");
    expect(s.colores.principal).toBe("#e63946");
    expect(s.colores.fondo).toBe("#0a0a0a");
    expect(s.colores.fondo2).toBeNull();
    expect(s).toMatchObject({ estilo: "metal", movimiento: "rebota", texto: "Ya", origen: "palabras" });
  });
  it("las tildes no cambian nada", () => {
    expect(adivinarEscena("fondo de PARTÍCULAS").estilo_fondo).toBe("particulas");
  });
  it("sin pistas usa una paleta lista", () => {
    expect(adivinarEscena("algo bonito").colores).toEqual(PALETAS_3D[0]!.colores);
  });
});

describe("normalizarSugerencia", () => {
  const base = adivinarEscena("un título que diga «Hola»");
  it("si el modelo no devuelve JSON, se queda con lo de las palabras", () => {
    expect(normalizarSugerencia("no sé", base)).toEqual(base);
  });
  it("toma lo válido del modelo y descarta lo inválido", () => {
    const r = normalizarSugerencia(
      'Aquí va: {"plantilla":"caja","texto":"Otro","estilo":"plastilina","movimiento":"rebota","colores":{"fondo":"#000000","principal":"azul","acento":"#FFD166","fondo2":null},"explicacion":"Entendí: una caja."}',
      base,
    );
    expect(r.plantilla).toBe("caja");
    expect(r.estilo).toBe(base.estilo);
    expect(r.movimiento).toBe("rebota");
    expect(r.colores).toEqual({ fondo: "#000000", fondo2: null, principal: base.colores.principal, acento: "#ffd166" });
    expect(r.origen).toBe("ia");
    expect(r.explicacion).toBe("Entendí: una caja.");
  });
  it("el texto entre comillas de la persona manda sobre el del modelo", () => {
    expect(normalizarSugerencia('{"texto":"Inventado"}', base).texto).toBe("Hola");
    const sinTexto = adivinarEscena("un título bonito");
    expect(normalizarSugerencia('{"texto":"Bienvenidos"}', sinTexto).texto).toBe("Bienvenidos");
  });
  it("una plantilla que no existe no pasa", () => {
    expect(normalizarSugerencia('{"plantilla":"nave-espacial"}', base).plantilla).toBe("texto");
  });
});

describe("promptEscena", () => {
  it("nombra todas las plantillas y pide no escribir código", () => {
    const p = promptEscena("algo");
    for (const id of PLANTILLAS_3D) expect(p).toContain(`- ${id}:`);
    expect(p).toMatch(/No escribas código/);
  });
});

describe("pilas", () => {
  it("cada pieza vale un número redondo y la pila más alta no pasa del tope", () => {
    for (const maximo of [3, 24, 25, 510, 51_000, 1_234_567, 0.8]) {
      const v = valorPorPieza([maximo, maximo / 3]);
      expect(maximo / v).toBeLessThanOrEqual(MAX_PIEZAS_PILA);
      expect(maximo / v).toBeGreaterThan(MAX_PIEZAS_PILA / 3);
    }
    expect(valorPorPieza([51_000])).toBe(2500);
    expect(valorPorPieza([0, -2])).toBe(0);
  });
  const base = { plantilla: "datos", tipo_datos: "pilas" } as const;
  it("no admite negativos ni todo en cero", () => {
    expect(faltaEnPedido(pedido({ ...base, datos: [{ etiqueta: "", valor: -1 }, { etiqueta: "", valor: 5 }] }))).toMatch(/negativos/);
    expect(faltaEnPedido(pedido({ ...base, datos: [{ etiqueta: "", valor: 0 }] }))).toMatch(/mayor que cero/);
    expect(faltaEnPedido(pedido({ ...base, datos: [{ etiqueta: "", valor: 7 }] }))).toBeNull();
  });
  it("a Blender le llegan las cifras exactas y cuánto vale cada pieza", () => {
    const p = pedido({ ...base, pila: "monedas", datos: [{ etiqueta: "A", valor: 120 }, { etiqueta: "B", valor: 45.5 }] });
    const j = pedidoParaBlender(p, { dir: "/x", cuadros: "/x/c", hdri: null, dispositivo: "cpu" });
    expect(j).toMatchObject({ pila: "monedas", por_pieza: 5, datos: [{ etiqueta: "A", valor: 120 }, { etiqueta: "B", valor: 45.5 }] });
  });
  it("un pedido viejo sigue valiendo (billetes y teléfono por defecto)", () => {
    expect(pedido()).toMatchObject({ pila: "billetes", aparato: "telefono" });
    expect(pedidoParaBlender(pedido({ texto: "x" }), { dir: "/x", cuadros: "/x/c", hdri: null, dispositivo: "cpu" }).por_pieza).toBe(0);
  });
});

describe("tu pantalla en un aparato", () => {
  const base = { plantilla: "pantalla" } as const;
  it("pide la captura o el video y revisa el tipo", () => {
    expect(faltaEnPedido(pedido(base))).toMatch(/captura o el video/);
    expect(faltaEnPedido(pedido({ ...base, archivo: "entrada.mp4" }))).toBeNull();
    expect(faltaEnPedido(pedido({ ...base, archivo: "entrada.png" }))).toBeNull();
    expect(faltaEnPedido(pedido({ ...base, archivo: "entrada.svg" }))).toMatch(/imagen/);
    expect(faltaEnPedido(pedido({ plantilla: "producto", archivo: "entrada.mp4" }))).toMatch(/PNG, JPG/);
  });
  it("le pasa a Blender el archivo y el aparato", () => {
    const j = pedidoParaBlender(pedido({ ...base, aparato: "reloj", archivo: "entrada.mp4" }), { dir: "/x", cuadros: "/x/c", hdri: null, dispositivo: "cpu" });
    expect(j).toMatchObject({ plantilla: "pantalla", aparato: "reloj", imagen: path.join("/x", "entradas", "entrada.mp4") });
  });
});

describe("adivinarEscena: pantalla y pilas", () => {
  it.each([
    ["dominó en capas en una pantalla", "domino"],
    ["capas de la pantalla con datos", "capas"],
    ["mi app muestra un gráfico con el logo", "pantalla"],
    ["gráfico con el logo de la marca", "datos"],
    ["logo en una caja con una taza", "logo"],
    ["caja con una taza", "caja"],
    ["botella con precio 20 y 30", "producto"],
  ])("elige la primera plantilla aplicable en «%s»", (descripcion, plantilla) => {
    expect(adivinarEscena(descripcion).plantilla).toBe(plantilla);
  });
  it("reconoce el aparato y las pilas", () => {
    expect(adivinarEscena("muestra mi app en un teléfono")).toMatchObject({ plantilla: "pantalla", aparato: "telefono" });
    expect(adivinarEscena("mi página web en una computadora")).toMatchObject({ plantilla: "pantalla", aparato: "portatil" });
    expect(adivinarEscena("fajos de billetes: enero 100, febrero 300")).toMatchObject({ plantilla: "datos", tipo_datos: "pilas", pila: "billetes" });
    expect(adivinarEscena("una moneda que diga «10»").plantilla).toBe("objeto");
  });
});

describe("escenas con física", () => {
  it("dominó y torre piden el mensaje; el frasco, no", () => {
    expect(faltaEnPedido(pedido({ plantilla: "domino" }))).toMatch(/texto/);
    expect(faltaEnPedido(pedido({ plantilla: "torre" }))).toMatch(/texto/);
    expect(faltaEnPedido(pedido({ plantilla: "frasco" }))).toBeNull();
  });
  it("el porcentaje va de 0 a 100, entero, y llega tal cual a Blender", () => {
    expect(() => pedido({ porcentaje: 101 })).toThrow();
    expect(() => pedido({ porcentaje: 3.5 })).toThrow();
    expect(pedidoParaBlender(pedido({ plantilla: "frasco", porcentaje: 37 }), { dir: "/x", cuadros: "/x/c", hdri: null, dispositivo: "cpu" }).porcentaje).toBe(37);
  });
  it("se reconocen en una descripción", () => {
    expect(adivinarEscena("un dominó que diga «Ya abrimos»")).toMatchObject({ plantilla: "domino", texto: "Ya abrimos" });
    expect(adivinarEscena("una torre que se cae con la frase «Oferta»").plantilla).toBe("torre");
    expect(adivinarEscena("un frasco lleno al 72%")).toMatchObject({ plantilla: "frasco", porcentaje: 72 });
  });
});

describe("catálogo", () => {
  it("cada plantilla tiene su información y lo obligatorio está entre sus campos", () => {
    for (const id of PLANTILLAS_3D) {
      const i = INFO_PLANTILLAS[id];
      expect(i.id).toBe(id);
      for (const o of i.obligatorios) expect(i.campos).toContain(o);
    }
  });
  it("estima minutos según calidad, duración y si hay tarjeta", () => {
    expect(minutosEstimados("rapida", 5)).toBe(1);
    expect(minutosEstimados("normal", 10)).toBe(6);
    expect(minutosEstimados("normal", 5, false)).toBe(30);
  });
});

describe("archivoBlender", () => {
  it("elige el archivo oficial de cada sistema", () => {
    expect(archivoBlender("windows", "x64", "5.2.5")).toMatchObject({ archivo: "blender-5.2.5-windows-x64.zip", raiz: "blender-5.2.5-windows-x64", ejecutable: "blender.exe" });
    expect(archivoBlender("linux", "x64", "5.2.5")).toMatchObject({ archivo: "blender-5.2.5-linux-x64.tar.xz", extraer: "tar-auto" });
    expect(archivoBlender("mac", "arm64", "5.2.5")).toMatchObject({ archivo: "blender-5.2.5-macos-arm64.dmg", extraer: "dmg" });
    expect(archivoBlender("mac", "x64", "5.2.5")).toBeNull();
    expect(archivoBlender("linux", "arm64", "5.2.5")).toBeNull();
  });
  it("la suma se lee del archivo .sha256 de blender.org", () => {
    const sumas = [
      "1fad54a676c3bb08fdcb5a2ae1eaaf02f8c492af02bd5ca292bcdbb28b6bb29a  blender-5.2.5-windows-x64.zip",
      "6a93f1316ea794dec3027129fbc05f48b368184be25a8f993dd0301a6020a204  blender-5.2.5-linux-x64.tar.xz",
    ].join("\n");
    expect(sumaEsperada(sumas, "blender-5.2.5-linux-x64.tar.xz")).toBe("6a93f1316ea794dec3027129fbc05f48b368184be25a8f993dd0301a6020a204");
  });
});

describe("gráficos con datos", () => {
  it("pide números y revisa lo que necesita cada tipo", () => {
    expect(faltaEnPedido(pedido({ plantilla: "datos" }))).toMatch(/número/);
    expect(faltaEnPedido(pedido({ plantilla: "datos", tipo_datos: "pastel", datos: [{ etiqueta: "A", valor: 3 }] }))).toMatch(/dos partes/);
    expect(faltaEnPedido(pedido({ plantilla: "datos", tipo_datos: "pastel", datos: [{ etiqueta: "A", valor: 3 }, { etiqueta: "B", valor: -1 }] }))).toMatch(/negativos/);
    expect(faltaEnPedido(pedido({ plantilla: "datos", datos: [{ etiqueta: "A", valor: 0 }] }))).toMatch(/mayor que cero/);
    expect(faltaEnPedido(pedido({ plantilla: "datos", tipo_datos: "numero", datos: [{ etiqueta: "", valor: 87 }], unidad: "%" }))).toBeNull();
  });
  it("no acepta más de 6 filas", () => {
    expect(() => pedido({ plantilla: "datos", datos: Array.from({ length: 7 }, (_, i) => ({ etiqueta: `${i}`, valor: i })) })).toThrow();
  });
  it("saca las cifras escritas con su nombre y unidad", () => {
    expect(cifrasDe("enero 120, febrero 340 y marzo 1,200")).toEqual({ datos: [{ etiqueta: "enero", valor: 120 }, { etiqueta: "febrero", valor: 340 }, { etiqueta: "marzo", valor: 1200 }], unidad: "" });
    expect(cifrasDe("el 87% de los clientes")).toEqual({ datos: [{ etiqueta: "", valor: 87 }], unidad: "%" });
    expect(cifrasDe("crecimos 3,5 por ciento").unidad).toBe("%");
    expect(cifrasDe("sin números")).toEqual({ datos: [], unidad: "" });
  });
  it("una descripción con cifras arma un gráfico", () => {
    const s = adivinarEscena("un gráfico de barras: enero 120, febrero 340, marzo 510");
    expect(s.plantilla).toBe("datos");
    expect(s.tipo_datos).toBe("barras");
    expect(s.datos.map((d) => d.valor)).toEqual([120, 340, 510]);
    expect(adivinarEscena("anillo: ahorro 30, gastos 70").tipo_datos).toBe("pastel");
    // Un precio no es un gráfico.
    expect(adivinarEscena("mi perfume en un pedestal con el precio 19.99").plantilla).toBe("producto");
  });
  it("el modelo no puede inventar cifras", () => {
    const base = adivinarEscena("gráfico: enero 120, febrero 340");
    const inventadas = normalizarSugerencia('{"plantilla":"datos","datos":[{"etiqueta":"Enero","valor":999}]}', base);
    expect(inventadas.datos).toEqual(base.datos);
    const mismas = normalizarSugerencia('{"plantilla":"datos","datos":[{"etiqueta":"Ene","valor":120},{"etiqueta":"Feb","valor":340}]}', base);
    expect(mismas.datos.map((d) => d.etiqueta)).toEqual(["Ene", "Feb"]);
  });
  it("manda los datos y el fondo a Blender", () => {
    const op = { dir: "/d", cuadros: "/c", hdri: null, dispositivo: "cpu" as const };
    const b = pedidoParaBlender(pedido({ plantilla: "datos", datos: [{ etiqueta: "A", valor: 1 }], unidad: "%", fondo_salida: "foto", archivo_fondo: "fondo.jpg", salida: "imagen" }), op);
    expect(b).toMatchObject({ tipo_datos: "barras", datos: [{ etiqueta: "A", valor: 1 }], unidad: "%", salida: "imagen", transparente: false, fondo_imagen: path.join("/d", "entradas", "fondo.jpg") });
    expect(pedidoParaBlender(pedido({ fondo_salida: "transparente" }), op)).toMatchObject({ transparente: true, fondo_imagen: null });
  });
});

describe("salidas", () => {
  const corrida = (x: Partial<Pedido3d>, estado: Corrida3d["estado"] = "hecha"): Corrida3d => ({ id: "a", titulo: "t", creada: "", estado, pedido: pedido(x) });
  it("una foto de fondo hace falta si se eligió", () => {
    expect(faltaEnPedido(pedido({ texto: "Hola", fondo_salida: "foto" }))).toMatch(/foto de fondo/);
  });
  it("dice qué archivos deja cada salida", () => {
    expect(archivosCorrida3d(corrida({ texto: "x" }))).toEqual({ video: "escenas-3d/a/video.mp4", transparente: null, imagen: null, portada: "escenas-3d/a/portada.jpg" });
    expect(archivosCorrida3d(corrida({ texto: "x", fondo_salida: "transparente" })).transparente).toBe("escenas-3d/a/video-transparente.webm");
    expect(archivosCorrida3d(corrida({ texto: "x", salida: "imagen" }))).toMatchObject({ video: null, imagen: "escenas-3d/a/imagen.png" });
    expect(archivosCorrida3d(corrida({ texto: "x" }, "fallida")).video).toBeNull();
  });
  it("una imagen tarda un minuto", () => {
    expect(minutosEstimados("alta", 15, true, "imagen")).toBe(1);
  });
});

describe("personaje que habla", () => {
  it("pide lo que dice o una grabación", () => {
    expect(faltaEnPedido(pedido({ plantilla: "personaje" }))).toMatch(/dice el personaje/);
    expect(faltaEnPedido(pedido({ plantilla: "personaje", dialogo: "Hola" }))).toBeNull();
    expect(faltaEnPedido(pedido({ plantilla: "personaje", archivo_voz: "voz-subida.mp3" }))).toBeNull();
    expect(faltaEnPedido(pedido({ plantilla: "personaje", archivo_voz: "voz-subida.exe" }))).toMatch(/MP3/);
    expect(() => pedido({ plantilla: "personaje", voz: "../x" })).toThrow();
  });
  it("el título dice quién habla y qué dice", () => {
    expect(tituloDe(pedido({ plantilla: "personaje", personaje: "robot", dialogo: "Hola a todos" }))).toBe("Robot que habla: «Hola a todos»");
  });
  it("con voz, Blender recibe la voz, la boca y dura lo que la voz", () => {
    const op = { dir: "/d", cuadros: "/c", hdri: null, dispositivo: "gpu" as const, voz: { wav: "/d/voz.wav", boca: [{ start: 0, end: 0.2, value: "B" as const }], segundos: 4.2 } };
    expect(pedidoParaBlender(pedido({ plantilla: "personaje", dialogo: "Hola" }), op)).toMatchObject({ personaje: "bolita", audio: "/d/voz.wav", boca: [{ value: "B" }], duracion: 4.7 });
    expect(pedidoParaBlender(pedido({ plantilla: "personaje", dialogo: "Hola" }), { ...op, voz: { ...op.voz, segundos: 300 } }).duracion).toBe(60);
  });
  it("el MP4 lleva la voz y, con alfa, se apoya sobre el color", () => {
    const entrada = ["-i", "c_%04d.png"];
    const conVoz = argsVideo3d(entrada, null, "/v.mp3", "/o.mp4");
    expect(conVoz).toEqual(expect.arrayContaining(["-i", "/v.mp3", "-map", "1:a", "-c:a", "aac"]));
    expect(conVoz.join(" ")).toMatch(/-map 0:v -pix_fmt yuv420p/);
    const alfa = argsVideo3d(entrada, "#14213d", null, "/o.mp4").join(" ");
    expect(alfa).toMatch(/color=0x14213d@1/);
    expect(alfa).toMatch(/-map \[v\]/);
    expect(alfa).not.toMatch(/1:a/);
  });
  it("Rhubarb: el zip oficial de cada sistema con su suma", () => {
    expect(archivoRhubarb("windows")).toMatchObject({ archivo: "Rhubarb-Lip-Sync-1.14.0-Windows.zip", ejecutable: "rhubarb.exe" });
    expect(archivoRhubarb("linux")?.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(archivoRhubarb("linux", "9.9.9")).toBeNull();
  });
});

describe("aspecto «Juego antiguo»", () => {
  it("por defecto es normal y Blender lo recibe", () => {
    const op = { dir: "/d", cuadros: "/c", hdri: null, dispositivo: "cpu" as const };
    expect(pedido({ texto: "x" }).acabado).toBe("normal");
    expect(pedidoParaBlender(pedido({ texto: "x", acabado: "retro" }), op).acabado).toBe("retro");
    expect(() => pedido({ acabado: "vhs" as never })).toThrow();
  });
  it("con normal, los argumentos de ffmpeg son los de siempre", () => {
    expect(ampliarDe(pedido({ texto: "x" }))).toBeNull();
    expect(argsVideo3d(["-i", "e"], null, null, "/o.mp4")).toEqual(["-i", "e", "-map", "0:v", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-crf", "18", "-preset", "medium", "-movflags", "+faststart", "/o.mp4"]);
    expect(argsVideo3d(["-i", "e"], "#14213d", null, "/o.mp4").join(" ")).toContain(
      "[0:v]format=rgba,split[a][b];[a]drawbox=x=0:y=0:w=iw:h=ih:color=0x14213d@1:t=fill[f];[f][b]overlay=format=auto,format=yuv420p[v]",
    );
  });
  it("retro: pocos colores con tramado y después amplía sin suavizar al tamaño de siempre", () => {
    const a = ampliarDe(pedido({ texto: "x", acabado: "retro", formato: "9:16" }));
    expect(a).toEqual({ ancho: 1080, alto: 1920, tramar: true });
    const args = argsVideo3d(["-i", "e"], null, null, "/o.mp4", a);
    expect(args.join(" ")).toMatch(/palettegen.*paletteuse=dither=bayer.*scale=1080:1920:flags=neighbor,format=yuv420p/);
    expect(args).toEqual(expect.arrayContaining(["-tune", "animation"]));
  });
  it("sin fondo sólo amplía, sin tramado", () => {
    const a = ampliarDe(pedido({ texto: "x", acabado: "retro", fondo_salida: "transparente", formato: "16:9" }))!;
    expect(a).toEqual({ ancho: 1920, alto: 1080, tramar: false });
    const filtro = argsVideo3d(["-i", "e"], "#000000", null, "/o.mp4", a).join(" ");
    expect(filtro).toContain("overlay=format=auto,scale=1920:1080:flags=neighbor,format=yuv420p");
    expect(filtro).not.toContain("palette");
  });
});

describe("mapache y patio", () => {
  const op = { dir: "/d", cuadros: "/c", hdri: null, dispositivo: "cpu" as const };
  it("una escena guardada sigue en fondo liso", () => {
    expect(pedido({ plantilla: "personaje", dialogo: "Hola" }).escenario).toBe("liso");
    expect(tituloDe(pedido({ plantilla: "personaje", personaje: "mapache", dialogo: "Hola" }))).toBe("Mapache que habla: «Hola»");
  });
  it("el patio sólo va con el personaje y el fondo de color", () => {
    const base = { plantilla: "personaje" as const, dialogo: "Hola", escenario: "patio" as const };
    expect(pedidoParaBlender(pedido(base), op).escenario).toBe("patio");
    expect(pedidoParaBlender(pedido({ ...base, fondo_salida: "transparente" }), op).escenario).toBe("liso");
    expect(pedidoParaBlender(pedido({ ...base, plantilla: "texto" }), op).escenario).toBe("liso");
  });
});

describe("explica por puntos", () => {
  it("parte el diálogo en frases", () => {
    expect(partirFrases("¡Hola! Tres trucos.\nHaz una lista, siempre… ¿Listo?")).toEqual(["¡Hola!", "Tres trucos.", "Haz una lista, siempre…", "¿Listo?"]);
    expect(partirFrases("sin punto final")).toEqual(["sin punto final"]);
    expect(partirFrases("... !")).toEqual([]);
  });
  it("cada frase dicha por separado empieza donde terminó la anterior más la pausa", () => {
    expect(tiemposDeFrases([1, 2, 0.5], 0.25)).toEqual([{ inicio: 0, fin: 1 }, { inicio: 1.25, fin: 3.25 }, { inicio: 3.5, fin: 4 }]);
  });
  it("en una grabación, las separan los silencios largos de la boca", () => {
    const boca = [{ start: 0, end: 0.3, value: "X" }, { start: 0.3, end: 1.5, value: "C" }, { start: 1.5, end: 1.6, value: "X" }, { start: 1.6, end: 2, value: "B" }, { start: 2, end: 2.4, value: "X" }, { start: 2.4, end: 4, value: "D" }];
    expect(frasesPorSilencios(boca, 4)).toEqual([{ inicio: 0.3, fin: 2 }, { inicio: 2.4, fin: 4 }]);
  });
  const t = tiemposDeFrases([1, 1, 1, 1]);
  it("un saludo al principio no corre los puntos", () => {
    const r = frasesConPuntos(["Haz una lista", "Come antes", "Compara precios"], t, ["¡Hola!", "Primero, la lista.", "Segundo, come antes de ir.", "Y compara los precios."]);
    expect(r.map((x) => x.punto)).toEqual([-1, 0, 1, 2]);
  });
  it("sin palabras en común van en orden, y una frase de más se queda en el último", () => {
    expect(frasesConPuntos(["Uno", "Dos", "Tres"], t, null).map((x) => x.punto)).toEqual([0, 1, 2, 2]);
  });
  it("con menos frases que puntos, el tiempo se reparte", () => {
    expect(frasesConPuntos(["a", "b"], [{ inicio: 0, fin: 4 }], null)).toEqual([{ inicio: 0, fin: 2, punto: 0 }, { inicio: 2, fin: 4, punto: 1 }]);
  });
  it("sin puntos no cambia nada", () => {
    expect(frasesConPuntos([], t, null)).toEqual([]);
    expect(pedido({ plantilla: "personaje", dialogo: "Hola" }).puntos).toEqual([]);
    expect(() => pedido({ puntos: Array(7).fill("x") })).toThrow();
  });
  it("Blender recibe los puntos sin renglones vacíos y las frases", () => {
    const op = { dir: "/d", cuadros: "/c", hdri: null, dispositivo: "cpu" as const, voz: { wav: "/v.wav", boca: [], segundos: 2, frases: [{ inicio: 0, fin: 2, punto: 0 }] } };
    expect(pedidoParaBlender(pedido({ plantilla: "personaje", dialogo: "Hola", puntos: ["Uno", " "] }), op)).toMatchObject({ puntos: ["Uno"], frases: [{ punto: 0 }] });
  });
});

describe("plantilla «Por dentro»", () => {
  const capas = [{ nombre: "Pan", color: "#e8b04b" }, { nombre: " ", color: "#ffffff" }, { nombre: "Queso", color: "#ffd166" }];
  const op = { dir: "/d", cuadros: "/c", hdri: null, dispositivo: "cpu" as const };
  it("pide al menos dos capas con nombre y no más de cinco", () => {
    expect(faltaEnPedido(pedido({ plantilla: "capas", capas: capas.slice(0, 2) }))).toMatch(/dos capas/);
    expect(faltaEnPedido(pedido({ plantilla: "capas", capas }))).toBeNull();
    expect(() => pedido({ plantilla: "capas", capas: Array(6).fill(capas[0]) })).toThrow();
  });
  it("Blender recibe sólo las capas con nombre y cómo mostrarlas", () => {
    const b = pedidoParaBlender(pedido({ plantilla: "capas", capas, corte: "objeto", objeto: "trofeo" }), { ...op, modelo: "/m.glb" });
    expect(b).toMatchObject({ corte: "objeto", modelo: "/m.glb", capas: [{ nombre: "Pan" }, { nombre: "Queso" }] });
    expect(pedidoParaBlender(pedido({ texto: "x", capas }), op).capas).toEqual([]);
  });
  it("se reconoce al describirla", () => {
    expect(adivinarEscena("muestra mi pastel por dentro").plantilla).toBe("capas");
  });
});

describe("ambiente", () => {
  const op = { dir: "/d", cuadros: "/c", hdri: null, dispositivo: "cpu" as const };
  it("sólo en las plantillas que lo ofrecen", () => {
    expect(pedido({ texto: "x" }).ambiente).toBe("ninguno");
    expect(pedidoParaBlender(pedido({ texto: "x", ambiente: "noche" }), op).ambiente).toBe("noche");
    expect(pedidoParaBlender(pedido({ plantilla: "datos", ambiente: "noche" }), op).ambiente).toBe("ninguno");
  });
  it("sin ambiente o sin fondo no hay resplandor ni viñeta", () => {
    expect(filtroAmbiente(pedido({ texto: "x" }))).toBe("");
    expect(filtroAmbiente(pedido({ texto: "x", ambiente: "noche", fondo_salida: "transparente" }))).toBe("");
  });
  it("la noche resplandece y la niebla no lleva viñeta", () => {
    expect(filtroAmbiente(pedido({ texto: "x", ambiente: "noche" }))).toMatch(/gblur.*blend=all_mode=screen.*vignette/);
    expect(filtroAmbiente(pedido({ texto: "x", ambiente: "lluvia" }))).toBe("format=gbrp,vignette=angle=PI/5");
    expect(filtroAmbiente(pedido({ texto: "x", ambiente: "niebla" }))).not.toContain("vignette");
    const args = argsVideo3d(["-i", "e"], null, null, "/o.mp4", null, "vignette").join(" ");
    expect(args).toContain("[0:v]vignette,format=yuv420p[v]");
  });
  it("la niebla tarda más", () => {
    expect(minutosEstimados("normal", 5, true, "video", "niebla")).toBe(5);
  });
});

describe("lo que se ve en «Tus escenas 3D»", () => {
  it("el video y la portada se pueden servir; la base y las claves, no", async () => {
    for (const ruta of [rutaVideo3d("a"), rutaPortada3d("a")]) expect(await servible("/datos", ruta)).toBe(true);
    expect(await servible("/datos", "escenas-3d/a/algo.db")).toBe(false);
  });
});
