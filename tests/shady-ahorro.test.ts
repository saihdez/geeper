import { pedidoResumen } from "@/servicios/shady/compactar";
import { expect, it } from "vitest";
import { mapaParaCharla, necesitaRepos } from "@/servicios/shady/ahorro";
import { argsClaude, argsCodex, DISENO, instruccionesClaude, instruccionesCodex, INTERFAZ, NANO, PedidoCharla, promptCharla } from "@/servicios/shady/texto";
import { sinLecturasDeCache, tokensDeUso } from "@/servicios/shady/tokens";

const persona = (texto: string) => ({ rol: "persona" as const, texto });
const repos = { geeper: "/g", booka: "/b" };

it("mantiene la ubicación del flotante sin cargar el manual ni herramientas para una charla normal", () => {
  const mensajes = [persona("Hola\n\n(Contexto: lo pido desde Geeper, en la página «Inicio», ruta /.)")];
  expect(promptCharla(mensajes).sistema.length).toBeLessThan(500);
  expect(promptCharla(mensajes).prompt).toContain("Inicio");
  expect(necesitaRepos(mensajes, repos)).toBe(false);
});

it("mantiene el detalle relevante en repreguntas y retira el menú al cambiar de tema", () => {
  const mensajes = [persona("Cómo crear música en Geeper"), persona("¿Cuánto tarda?")];
  const mapa = mapaParaCharla(mensajes);
  expect(mapa).toContain("Música y voz");
  expect(mapa).toContain("1 a 5 min");
  expect(mapa.length).toBeLessThan(4000);
  expect(mapaParaCharla([...mensajes, persona("Hola"), persona("Escribe un poema")])).toBe("");
});

it("conserva herramientas para consultar el proyecto y seguir la conversación", () => {
  expect(necesitaRepos([persona("Revisa Booka."), persona("¿Y después?")], repos)).toBe(true);
  expect(necesitaRepos([persona("Mira el archivo de configuración")], repos)).toBe(true);
  expect(necesitaRepos([persona("¿Qué hace esta función?")], repos)).toBe(true);
});

it("limita salidas de herramientas en hilos nuevos y reanudados, y respeta Ultracode", () => {
  for (const hilo of [undefined, "id"]) {
    expect(argsCodex({ modelo: [], sinHerramientas: [], hilo })).toContain("tool_output_token_limit=1600");
  }
  const args = argsClaude({ modelo: "opus", nueva: true, rama: "r", pedido: "test", ultracode: true });
  expect(args.join(" ")).not.toContain("sin subagentes");
});

it("separa las lecturas de caché, conservando su escritura y la salida en ambos proveedores", () => {
  const codex = tokensDeUso({ input_tokens: 1000, cached_input_tokens: 900, output_tokens: 50 });
  const claude = tokensDeUso({ input_tokens: 80, cache_creation_input_tokens: 20, cache_read_input_tokens: 900, output_tokens: 50 }, true);
  expect(claude).toEqual(codex);
  expect(sinLecturasDeCache(claude!)).toBe(150);
});

it("el resumen automático no vuelve a cargar las herramientas ni el mapa de los mensajes citados", () => {
  const mensajes = [persona(pedidoResumen([persona("Geeper, revisa el código del repo booka")]))];
  const { sistema, prompt } = promptCharla(mensajes);
  expect(sistema.length).toBeLessThan(100);
  expect(prompt).toContain("código del repo booka");
  expect(necesitaRepos(mensajes, repos)).toBe(false);
});

it("el resumen cabe en un único mensaje aceptado por el servicio", () => {
  const texto = pedidoResumen([persona("a".repeat(15000)), persona("b".repeat(12000) + " final")]);
  expect(texto).toContain(" final");
  expect(PedidoCharla.safeParse({ modo: "charlar", motor: "auto", mensajes: [persona(texto)] }).success).toBe(true);
});

it("Claude y Codex reciben las reglas de código mínimo y de interfaz", () => {
  for (const texto of [instruccionesClaude(), instruccionesClaude(true), instruccionesCodex("r")]) {
    expect(texto).toContain(NANO);
    expect(texto).toContain(INTERFAZ);
    expect(texto).toContain(DISENO);
  }
});
