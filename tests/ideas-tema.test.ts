/** «No sé de qué hablar»: radar e IA falsos (sin YouTube, sin Ollama ni tarjeta). */
import { describe, expect, it } from "vitest";
import { ideasDeTema, SIN_VIDEOS, SIN_YOUTUBE } from "@/servicios/ideas-tema";
import type { EjecutorLlm } from "@/servicios/llm-local";
import type { Radar, Tendencia } from "@/lib/tendencias";

const libre = async () => ({ liberar: () => {} });
const encendida = async () => ({ encendidos: [], faltan: [] });
const radarFalso = (titulos: string[]) => async (consulta: string): Promise<Radar> => ({
  consulta,
  horas: 168,
  medido: "2026-12-10T00:00:00Z",
  videos: titulos.map((titulo) => ({ titulo, canal: "CANAL-AJENO", url: "https://youtu.be/x", vistas: 900 }) as Tendencia),
});

function ia(ideas: string[]) {
  const pedidos: string[] = [];
  const ejecutar: EjecutorLlm = async (cuerpo) => {
    pedidos.push((JSON.parse(cuerpo) as { messages: { content: string }[] }).messages[0]!.content);
    return { codigo: 0, stdout: JSON.stringify({ message: { content: JSON.stringify({ ideas }) } }), stderr: "" };
  };
  return { ejecutar, pedidos, candado: libre, encender: encendida };
}

describe("ideas de tema", () => {
  it("a la IA sólo le llegan los títulos y no devuelve ninguno copiado", async () => {
    const o = ia(["¡El mejor pan de CASA!", "Cómo cuidar tu masa madre", "cómo cuidar tu masa madre", "Qué pan elegir para el desayuno"]);
    const r = await ideasDeTema("PALABRAS-BUSCADAS", { buscar: radarFalso(["El mejor pan de casa"]), ...o });
    expect(r).toEqual(["Cómo cuidar tu masa madre", "Qué pan elegir para el desayuno"]);
    expect(o.pedidos[0]).toContain("El mejor pan de casa");
    expect(o.pedidos[0]).not.toMatch(/PALABRAS-BUSCADAS|CANAL-AJENO|youtu\.be/);
  });

  it("sin videos no pregunta a la IA", async () => {
    const o = ia(["una idea"]);
    await expect(ideasDeTema("pan", { buscar: radarFalso([]), ...o })).rejects.toThrow(SIN_VIDEOS);
    expect(o.pedidos).toHaveLength(0);
  });

  it("sin internet lo dice en palabras simples", async () => {
    const buscar = async () => {
      throw new Error("getaddrinfo ENOTFOUND www.youtube.com");
    };
    await expect(ideasDeTema("pan", { buscar, ...ia([]) })).rejects.toThrow(SIN_YOUTUBE);
  });
});
