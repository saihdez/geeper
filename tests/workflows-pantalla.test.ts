import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { PaginaWorkflows, SeccionWorkflows } from "@/components/workflows";

const estado = vi.hoisted(() => ({ q: "", datos: {} as Record<string, unknown>, instalacion: null as unknown, iniciales: [] as unknown[] }));
vi.mock("@/components/de-negocio", () => ({ useDeNegocio: (visibles: unknown) => ({ visibles }) }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(estado.q) }));
vi.mock("@/components/comun", async (original) => ({
  ...(await original<typeof import("@/components/comun")>()),
  useSondeo: (ruta: string) => ({ datos: ruta.startsWith("/api/workflows") ? estado.datos : ruta === "/api/sistema/comfyui" ? estado.instalacion : null }),
}));
// Al pintar en el servidor no corren los efectos. Simulamos la receta abierta
// y su respuesta en los dos primeros estados que empiezan en null.
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return { ...react, useState: (valor: unknown) => react.useState(valor === null && estado.iniciales.length ? estado.iniciales.shift() : valor) };
});
vi.mock("next-intl", async (original) => {
  const real = await original<typeof import("next-intl")>();
  const { default: messages } = await import("@/i18n/mensajes-es");
  return {
    ...real, useLocale: () => "es", useMessages: () => messages,
    useTranslations: (namespace: string) => real.createTranslator({ locale: "es", messages, namespace: namespace as never }),
    useFormatter: () => real.createFormatter({ locale: "es" }),
  };
});

const receta = { id: "a", titulo: "Texto a imagen", descripcion: "Prueba", categoria: "Imágenes", tipo: "image", modelos: [], etiquetas: [] as string[], miniaturas: [], local: true, tamano: 20, uso: 2, entradas: 0 };
function pintar(datos: Record<string, unknown>, q = "", iniciales: unknown[] = [], instalacion: unknown = null) {
  estado.q = q;
  estado.datos = { comfy: { listo: true }, workflows: [], corridas: [], trabajos: [], ...datos };
  estado.iniciales = iniciales;
  estado.instalacion = instalacion;
  // React asigna los identificadores según la posición de cada componente en el árbol.
  // Conservamos las referencias y la distinción entre diálogos aunque se extraiga un componente.
  const ids = new Map<string, string>();
  const seccion = q.includes("receta=") || q === "historial";
  const pagina = seccion ? createElement(SeccionWorkflows, { seccion: "imagen" }, "Formulario nativo") : createElement(PaginaWorkflows);
  return renderToStaticMarkup(pagina).replace(/_R_[a-z0-9]+_/g, (id) => {
    if (!ids.has(id)) ids.set(id, `id-${ids.size + 1}`);
    return ids.get(id)!;
  });
}

it("de entrada sólo lo que funciona aquí, y filtra por destino", () => {
  const workflows = [receta, { ...receta, id: "b", titulo: "Bloqueada", bloqueo: "No", tamano: 1 },
    { ...receta, id: "c", titulo: "Experimental", aviso: "Alerta", tamano: 5 },
    { ...receta, id: "d", titulo: "Comunidad", comunidad: true, tamano: 3 },
    { ...receta, id: "e", titulo: "Video grande", categoria: "Video", tamano: 30e9 }];
  expect(pintar({ workflows })).toMatchSnapshot();
  expect(pintar({ workflows }, "categoria=Video")).toMatchSnapshot();
});

it("detalle con ejemplo, archivo obligatorio, textos, descarga y permiso pendiente", () => {
  const detalle = {
    workflow: receta, entradas: [{ nodo: 1, medio: "image", ejemplo: "/foto.jpg" }, { nodo: 2, medio: "audio" }],
    textos: [{ nodo: "3", indice: 0, etiqueta: "Descripción" }, { nodo: "4", indice: 0, experto: true, etiqueta: "Evitar" }],
    faltan: 1, porBajar: 40e9, libre: 1e9, notas: ["Nota"],
    nodos: [{ id: "n", nombre: "Comunidad", version: "2", autor: "Autor", megas: 12, permitido: false }],
  };
  const html = pintar({}, "receta=a", [null, detalle]);
  expect(html).toContain("¿Qué quieres que salga?");
  expect(html).toContain("Falta: tu imagen, tu audio y escribir lo que quieres.");
  expect(html).toMatchSnapshot();
});

it("instalación interrumpida con pasos y registro", () => {
  const pasos = ["listo", "error", "trabajando", "pendiente"].map((estado) => ({ id: estado, nombre: estado, estado }));
  expect(pintar({ comfy: { disponible: true, aMedias: true } }, "", [], { error: "Error", pasos, registro: ["A", "B"] })).toMatchSnapshot();
});

it("resultados multimedia, reintento y trabajo en espera", () => {
  const salidas = ["imagen", "video", "audio"].map((tipo) => ({ tipo, archivo: tipo }));
  const corridas = [{ id: "a", estado: "hecha", segundos: 123, salidas }, { id: "b", estado: "fallida", trabajo: "2" }, { id: "c", titulo: "Prueba", estado: "preparada" }];
  expect(pintar({ corridas, trabajos: [{ corrida: "c", progreso: 0, estado: "pendiente" }] }, "historial")).toMatchSnapshot();
});

it("una receta bloqueada muestra el motivo sin permitir subir archivos ni crear", () => {
  const workflow = { ...receta, bloqueo: "No se puede usar", aviso: "Experimental" };
  const detalle = { workflow, entradas: [{ nodo: 1, medio: "audio" }], textos: [], notas: [], nodos: [] };
  const html = pintar({}, "receta=a", [null, detalle]);
  expect(html).toContain(workflow.bloqueo);
  expect(html).not.toContain(workflow.aviso);
  expect(html).not.toContain('type="file"');
  expect(html).not.toContain("boton-primario");
});

it("pide el archivo de la persona (no usa el del autor) y no repite un permiso ya dado", () => {
  const detalle = {
    workflow: receta, entradas: [{ nodo: 1, medio: "image", ejemplo: "/foto.jpg" }],
    textos: [], notas: [], nodos: [{ id: "n", nombre: "Comunidad", permitido: true, instalado: true }],
    faltan: 0, porBajar: 0, libre: null,
  };
  const html = pintar({}, "receta=a", [null, detalle]);
  expect(html).not.toContain('type="checkbox"');
  expect(html).not.toContain('src="/foto.jpg"');
  expect(html).toContain("Falta: tu imagen.");
  expect(html).toMatch(/boton boton-primario" disabled/);
});

it("al elegir qué hacer quedan las recetas que lo hacen, con la recomendada primero", () => {
  const workflows = [{ ...receta, id: "otra", titulo: "Otra", etiquetas: ["Text to Image"], uso: 99 }, { ...receta, id: "image_z_image_turbo", titulo: "La elegida" }, { ...receta, id: "musica", titulo: "Canción", etiquetas: ["Music"] }];
  const html = pintar({ workflows }, "para=imagen&proyecto=p1&escena=e2");
  expect(html).toMatch(/Recomendado<\/span>.*La elegida.*Otra/);
  expect(html).not.toContain("Canción");
  expect(html).toContain("/imagen?receta=otra&amp;objetivo=imagen&amp;proyecto=p1&amp;escena=e2");
  expect(html).toContain('aria-current="true"');
  expect(pintar({ workflows }, "para=foto3d")).toContain('href="/foto-a-3d"');
});

it("una receta de la galería pide sólo lo necesario y avisa si no cabe", () => {
  const detalle = {
    workflow: { ...receta, tamano: 40e9 }, entradas: [{ nodo: 1, medio: "image", opcional: true }], notas: ["Nota"], nodos: [], faltan: 0, porBajar: 0, libre: null,
    textos: [{ nodo: "1", indice: 0, etiqueta: "Qué quieres que salga", valor: "a cat" }, { nodo: "2", indice: 0, etiqueta: "Lo que NO quieres que aparezca", valor: "blurry" }],
  };
  const html = pintar({}, "receta=a", [null, detalle]);
  expect(html).toContain("Falta: escribir lo que quieres.");
  expect(html).toContain("Ver las que sí caben");
  expect(html.indexOf("Más opciones")).toBeLessThan(html.indexOf("Lo que NO quieres"));
  expect(pintar({}, "receta=a&objetivo=animarFoto", [null, detalle])).toContain("Falta: tu imagen y escribir lo que quieres.");
});

it("Workflows sólo enlaza a las secciones y conserva la escena de origen", () => {
  const workflows = ["image_z_image_turbo", "utility_video_frame_interpolation", "audio_ace_step_1_5_checkpoint"].map(id => ({ ...receta, id }));
  const html = pintar({ workflows, corridas: [{ id: "vieja", titulo: "Trabajo anterior", estado: "hecha", salidas: [] }] }, "proyecto=p1&escena=e2");
  expect(html).toContain("/imagen?receta=image_z_image_turbo&amp;proyecto=p1&amp;escena=e2");
  expect(html).toContain("/nuevo?receta=utility_video_frame_interpolation");
  expect(html).toContain("/audio?receta=audio_ace_step_1_5_checkpoint");
  expect(html).not.toContain("Trabajo anterior");
  expect(html).not.toContain("<textarea");
});

it("el formulario corto muestra el consentimiento antes de instalar un complemento", () => {
  const detalle = {
    workflow: { ...receta, id: "image_z_image_turbo" }, entradas: [], textos: [], notas: [],
    nodos: [{ id: "n", nombre: "Comunidad", version: "2", autor: "Autor", megas: 12, permitido: false }],
    faltan: 0, porBajar: 0, libre: null,
  };
  const html = pintar({}, "receta=image_z_image_turbo&objetivo=imagen", [null, detalle]);
  expect(html).toContain('type="checkbox"');
  expect(html).toMatch(/boton boton-primario" disabled/);
  expect(html).not.toContain("Formulario nativo");
});

it("si falta permiso, reabre el pedido para revisarlo antes de ejecutar de nuevo", () => {
  const corridas = [{ id: "film", workflow: "utility_video_frame_interpolation", estado: "fallida", trabajo: "2", error: "Falta tu permiso para instalar el código de la comunidad" }];
  const html = pintar({ corridas }, "historial");
  expect(html).toContain("Revisar permiso");
  expect(html).not.toContain("Volver a intentar");
});

it("ofrece alternativas sin ComfyUI solo si conservan el contexto", () => {
  const datos = { comfy: { listo: false } };
  const libre = pintar(datos);
  const escena = pintar(datos, "proyecto=p1&escena=e2");
  for (const ruta of ["/imagen", "/audio", "/fondo"]) {
    expect(libre).toContain(`href="${ruta}"`);
    expect(escena).not.toContain(`href="${ruta}"`);
  }
});

it("al buscar una receta más ligera vuelve al objetivo con categoría, proyecto y escena", () => {
  const detalle = {
    workflow: { ...receta, tamano: 40e9 }, entradas: [], textos: [], notas: [],
    nodos: [], faltan: 0, porBajar: 0, libre: null,
  };
  const html = pintar({}, "receta=a&objetivo=imagen&categoria=Imagenes&proyecto=p1&escena=e2", [null, detalle]);
  expect(html.match(/\/workflows\?categoria=Imagenes&amp;proyecto=p1&amp;escena=e2&amp;para=imagen/g)).toHaveLength(2);
});
