import { describe, expect, it } from "vitest";
import { clasificar, esSinCensura, QWEN4_CODIGO, razonDe, rutaAutomatica, rutaSinCensura, type Disponibles } from "@/servicios/shady/enrutador";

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

  it("lo privado y difícil va primero a Magnitude, el más grande de esta PC", () => {
    const conMagnitude = { ...todo, modelos: [...todo.modelos, "magnitude:auto"] };
    expect(rutaAutomatica(clasificar(p("Analiza a fondo los datos del cliente juan@correo.com")), conMagnitude)[0]).toBe("magnitude:auto");
    expect(rutaAutomatica(clasificar(p("Resume los datos del cliente: juan@correo.com")), conMagnitude)[0]).toBe("basalt:qwen4");
    expect(rutaAutomatica(clasificar(p("Analiza la arquitectura")), conMagnitude)).not.toContain("magnitude:auto");
    const porModelo = { ...todo, modelos: [...todo.modelos, "magnitude:deepseek-v4.1-flash-1214", "magnitude:qwen3.8-flash-next"] };
    const privado = clasificar(p("Analiza a fondo los datos del cliente juan@correo.com"));
    expect(rutaAutomatica(privado, porModelo)[0]).toBe("magnitude:deepseek-v4.1-flash-1214");
    expect(rutaAutomatica(privado, porModelo, ["magnitude:deepseek-v4.1-flash-1214"])[0]).toBe("magnitude:qwen3.8-flash-next");
  });

  it("el Qwen4 de programar va detrás de basalt, sólo para código, y lo privado no lo saca de esta PC", () => {
    const con = { ...todo, modelos: [...todo.modelos, QWEN4_CODIGO] };
    const ruta = (texto: string) => rutaAutomatica(clasificar(p(texto)), con);
    expect(ruta("Explícame este error de typescript").slice(-3)).toEqual(["basalt:qwen4", QWEN4_CODIGO, "local"]);
    expect(ruta("Explícame este error de typescript, el token es confidencial").slice(0, 3)).toEqual(["basalt:qwen4", QWEN4_CODIGO, "local"]);
    expect(ruta("Escribe un correo para mi tío contándole del viaje a la playa")).not.toContain(QWEN4_CODIGO);
  });

  it("una charla muy larga no va a la IA local de siempre", () => {
    expect(rutaAutomatica(clasificar(p("hola")), todo, [], 30_000)).not.toContain("local");
  });

  it("explica por qué eligió", () => {
    expect(razonDe(clasificar(p("Explícame este error de typescript")))).toBe("código, algo normal");
    expect(razonDe(clasificar(p("hola")), 1)).toBe("conversar, algo rápido · el primero falló");
  });
});

describe("el automático sin censura", () => {
  const conSin: Disponibles = {
    ...todo,
    modelos: [...todo.modelos, "lms:qwen4-35b-a3b-abliterated-ud", "lms:huihui-qwen3.8-27b-abliterated", "lms:gemma-4-26b-a4b-it-uncensored-heretic", "lms:gemma-4-31b-it-qat-uncensored-heretic"],
  };

  it("sólo usa los sin censura de esta PC", () => {
    const ruta = rutaSinCensura(clasificar(p("Analiza la arquitectura")), conSin);
    expect(ruta.every(esSinCensura)).toBe(true);
    expect(ruta).toHaveLength(4);
  });

  it("lo rápido al que cabe entero en la tarjeta; lo difícil y el código, al más capaz", () => {
    expect(rutaSinCensura(clasificar(p("hola")), conSin)[0]).toBe("lms:huihui-qwen3.8-27b-abliterated");
    expect(rutaSinCensura(clasificar(p("Analiza la arquitectura")), conSin)[0]).toBe("lms:qwen4-35b-a3b-abliterated-ud");
    expect(rutaSinCensura(clasificar(p("Explícame este error de typescript")), conSin).slice(0, 2)).toEqual(["lms:qwen4-35b-a3b-abliterated-ud", "lms:huihui-qwen3.8-27b-abliterated"]);
  });

  it("respeta los apagados y no inventa si no hay", () => {
    expect(rutaSinCensura(clasificar(p("hola")), conSin, ["lms:huihui-qwen3.8-27b-abliterated"])[0]).toBe("lms:gemma-4-26b-a4b-it-uncensored-heretic");
    expect(rutaSinCensura(clasificar(p("hola")), todo)).toEqual([]);
  });

  it("el automático óptimo nunca usa uno sin censura", () => {
    for (const texto of ["hola", "Analiza la arquitectura", "Piensa a fondo", "Escribe un cuento"]) {
      expect(rutaAutomatica(clasificar(p(texto)), conSin).some(esSinCensura)).toBe(false);
    }
  });
});
