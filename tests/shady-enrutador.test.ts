import { describe, expect, it } from "vitest";
import { clasificar, razonDe, rutaAutomatica, type Disponibles } from "@/lib/shady/enrutador";

const p = (texto: string) => [{ rol: "persona" as const, texto }];
const todo: Disponibles = {
  modelos: ["claude:haiku", "claude:sonnet", "claude:opus", "claude:fable", "chatgpt:auto", "chatgpt:gpt-6.3-astra", "chatgpt:gpt-6.2-astra", "chatgpt:gpt-6.2-sol", "chatgpt:gpt-6-luna", "basalt:qwen4"],
  nube: true, local: true,
};

describe("el automático de ShadyAI", () => {
  it("reconoce qué tan difícil es y de qué tipo", () => {
    expect(clasificar(p("hola"))).toMatchObject({ nivel: "simple", tipo: "charla" });
    expect(clasificar(p("Dame un título para un video de recetas"))).toMatchObject({ nivel: "simple" });
    expect(clasificar(p("Escribe un correo para mi tío contándole del viaje a la playa con la familia"))).toMatchObject({ nivel: "normal", tipo: "escribir" });
    expect(clasificar(p("¿Por qué falla este código? const x = () => y"))).toMatchObject({ tipo: "codigo" });
    expect(clasificar(p("Analiza si conviene mudar la base a Postgres o seguir con SQLite"))).toMatchObject({ nivel: "dificil", tipo: "razonar" });
    expect(clasificar(p("Revisa este plan a fondo y dime los riesgos"))).toMatchObject({ nivel: "maximo" });
    expect(clasificar(p("Mi contraseña es hola123, ¿es segura?")).privado).toBe(true);
    expect(clasificar(p("hola"), 1).imagenes).toBe(true);
  });

  it("lo fácil va a los gratis y lo difícil al más capaz", () => {
    expect(rutaAutomatica(clasificar(p("hola")), todo)[0]).toBe("nemotron-lightning");
    expect(rutaAutomatica(clasificar(p("Escribe un correo para mi tío contándole del viaje a la playa")), todo)[0]).toBe("nemotron-ultra");
    expect(rutaAutomatica(clasificar(p("Explícame este error de typescript")), todo)[0]).toBe("claude:sonnet");
    expect(rutaAutomatica(clasificar(p("Analiza la arquitectura y compara opciones")), todo)).toEqual(["claude:opus", "chatgpt:gpt-6.3-astra", "claude:sonnet", "nemotron-ultra", "basalt:qwen4", "local"]);
    expect(rutaAutomatica(clasificar(p("Piensa a fondo este problema")), todo)[0]).toBe("claude:fable");
  });

  it("si falta un modelo o lo apagaste, sigue con el siguiente", () => {
    const sinClaude = { ...todo, modelos: todo.modelos.filter((m) => !m.startsWith("claude:")) };
    expect(rutaAutomatica(clasificar(p("Analiza la arquitectura")), sinClaude)[0]).toBe("chatgpt:gpt-6.3-astra");
    expect(rutaAutomatica(clasificar(p("hola")), todo, ["nemotron-lightning"])[0]).toBe("basalt:qwen4");
    expect(rutaAutomatica(clasificar(p("hola")), { modelos: [], nube: false, local: false })).toEqual([]);
  });

  it("con imágenes sólo Claude o ChatGPT; lo privado nunca a los gratis de internet", () => {
    expect(rutaAutomatica(clasificar(p("hola"), 1), todo).every((m) => m.startsWith("claude:") || m.startsWith("chatgpt:"))).toBe(true);
    const privada = rutaAutomatica(clasificar(p("Resume los datos del cliente: juan@correo.com")), todo);
    expect(privada[0]).toBe("basalt:qwen4");
    expect(privada.some((m) => m.startsWith("nemotron"))).toBe(false);
  });

  it("una charla muy larga no va a la IA local de siempre", () => {
    expect(rutaAutomatica(clasificar(p("hola")), todo, [], 30_000)).not.toContain("local");
  });

  it("explica por qué eligió", () => {
    expect(razonDe(clasificar(p("Explícame este error de typescript")))).toBe("código, algo normal");
    expect(razonDe(clasificar(p("hola")), 1)).toBe("conversar, algo rápido · el primero falló");
  });
});
