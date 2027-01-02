import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { DetalleTarea, EsperandoRespuesta, Shady } from "@/components/shady";
import { ShadyFlotante } from "@/components/shady-flotante";
import { useMenuBarra } from "@/components/shady-skills";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

// Simula el primer resultado del sondeo sin contactar al servidor.
const sondeo = vi.hoisted(() => ({ pasos: [] as unknown[] }));
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return { ...react, useState(inicial: unknown) {
    return react.useState(sondeo.pasos.length ? sondeo.pasos.shift() : inicial);
  } };
});

function detalle(tarea: object | null, estadoMotor: React.ComponentProps<typeof DetalleTarea>["estadoMotor"] = null) {
  sondeo.pasos = [[{ tipo: "herramienta", texto: "buscar" }, { tipo: "texto", texto: "resultado" }], tarea];
  return renderToStaticMarkup(createElement(DetalleTarea, { estadoMotor, id: "ejemplo", alCambiar: vi.fn(), alContinuar: vi.fn() }));
}

it("muestra los eventos mientras espera los datos de la tarea", () => {
  const html = detalle(null);
  expect(html).toContain("→ buscar");
  expect(html).toContain("resultado");
  expect(html).not.toContain(">Borrar<");
});

it.each([
  ["lista", {}, true, true, true],
  ["error", {}, false, true, true],
  ["lista", { bloqueo: "Conflicto" }, false, false, true],
  ["lista", { pc: true, repo: "pc" }, false, false, false],
  ["integrada", {}, false, false, false],
])("acciones de %s con %j", (estado, opciones, integrar, probar, descartar) => {
  const html = detalle({ estado, modelo: "chatgpt:prueba", repo: "geeper", ...opciones });
  expect(html).toContain(">prueba<");
  expect(html).toContain(">Borrar<");
  expect(html.includes(">Continuar<")).toBe(estado === "integrada");
  expect(html.includes(">Integrar<")).toBe(integrar);
  expect(html.includes(">Probar ahora<")).toBe(probar);
  expect(html.includes(">Descartar<")).toBe(descartar);
});

const estado = { repos: [], nube: false, local: false, claude: false, codex: false, modelos: [] };
it("en el panel flotante explica cuándo no puede cambiar Geeper", () => {
  sondeo.pasos = [estado];
  const html = renderToStaticMarkup(createElement(ShadyFlotante, { ruta: "/", pagina: "Inicio", visible: true, lugarBotones: null }));
  expect(html).toContain("Para cambiar Geeper por dentro hace falta");
  expect(html).toContain("¿Qué quieres que haga?");
  expect(html).not.toContain("Sobre «Inicio»");
});

it("abre Shady en una conversación nueva al conectar", () => {
  sondeo.pasos = [estado];
  const html = renderToStaticMarkup(createElement(Shady));
  expect(html).toContain("¿En qué te ayudo?");
  expect(html).toContain("shady-texto");
  expect(html).not.toContain("Buscando a ShadyAI");
});

it("anuncia la espera una vez y deja el reloj fuera del lector", () => {
  const html = renderToStaticMarkup(createElement(EsperandoRespuesta, { local: false, estimado: 15 }));
  expect(html).toContain('class="sr-only">Pensando…');
  expect(html).toContain('aria-hidden="true"');
  expect(html).toContain("suele tardar unos 15");
  expect(detalle({ estado: "trabajando" })).toContain("Lleva 0");
});

it("muestra las acciones del menú al escribir una barra", () => {
  sondeo.pasos = [];
  const html = renderToStaticMarkup(createElement(MenuDePrueba));
  expect(html).toContain('aria-expanded="true"');
  expect(html).toContain("Adjuntar ejemplo");
});

function MenuDePrueba() {
  const { atributos, menu } = useMenuBarra("/", vi.fn(), [
    { comando: "adjuntar", titulo: "Adjuntar ejemplo", grupo: "contexto", hacer: vi.fn() },
  ]);
  return createElement("div", atributos, menu);
}

it("una sesión existente usa el catálogo de Coding que recibe de la página", () => {
  const modelo = "gguf:DeepSeek-V4.1-Flash-1214-abliterated.gguf";
  const html = detalle({ estado: "lista", modelo, repo: "geeper" }, {
    repos: ["geeper"], nube: false, local: true, claude: false,
    modelos: [{ id: modelo, nombre: "DeepSeek actualizado" }], codigo: [modelo],
  });
  expect(html).toContain("DeepSeek actualizado");
});

it.each([
  ["nemotron-ultra", "se cortó la conexión con el modelo", 3000, true],
  ["nemotron-ultra", "NVIDIA aceptó la conexión pero no respondió a tiempo", 4000, true],
  ["nemotron-ultra", "se cortó la conexión con el modelo", 200000, false],
  ["nemotron-ultra", "la clave de NVIDIA no sirve", 0, false],
  ["nemotron-lightning", "se cortó la conexión con el modelo", 0, false],
] as const)("recuperación de %s tras %s con %d tokens", (modelo, motivo, usado, mostrar) => {
  sondeo.pasos = [[{ tipo: "error", texto: "El modelo no pudo seguir: " + motivo }],
    { estado: "error", modelo, repo: "booka", contexto: { usado, tope: 1000000 } }];
  const html = renderToStaticMarkup(createElement(DetalleTarea, {
    estadoMotor: { ...estado, version: 53, nube: true, codigo: ["nemotron-lightning"] },
    id: "ejemplo", alCambiar: vi.fn(), alContinuar: vi.fn(),
  }));
  expect(html.includes("Continuar con Nemotron Lightning")).toBe(mostrar);
});

it.each([["lista", true], ["integrada", true], ["trabajando", false], ["error", false]])("en el panel, el plan de una tarea %s se puede ejecutar: %s", (estadoTarea, mostrar) => {
  sondeo.pasos = [[{ tipo: "texto", texto: "**Paso 1** crear un video" }, { tipo: "fin", texto: "Terminado." }], { estado: estadoTarea, repo: "geeper" }];
  const html = renderToStaticMarkup(createElement(DetalleTarea, {
    estadoMotor: null, id: "ejemplo", alCambiar: vi.fn(), alContinuar: vi.fn(), lugarBarra: null, ejecutar: { con: "Claude Sonnet", disabled: false, hacer: vi.fn() },
  }));
  expect(html.includes("Ejecutar en Geeper")).toBe(mostrar);
  expect(html).toContain("<strong>Paso 1</strong>");
});
