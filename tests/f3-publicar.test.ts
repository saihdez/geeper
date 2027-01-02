import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LoQueFunciono } from "@/components/estadisticas";
import { PASOS_CAMPANA, pasoDe, type Pestana } from "@/lib/anuncios/pasos";

const leer = (r: string) => fs.readFileSync(path.join(process.cwd(), "src", "components", r), "utf8");

describe("publicar, en simple (F3)", () => {
  it("los 4 pasos cubren las 7 pestañas, cada una una vez", () => {
    const todas = PASOS_CAMPANA.flatMap((p) => p.pestanas);
    const esperadas: Pestana[] = ["brief", "antes", "conceptos", "calendario", "revision", "exportar", "prueba"];
    expect([...todas].sort()).toEqual([...esperadas].sort());
    expect(PASOS_CAMPANA).toHaveLength(4);
    expect(pasoDe("prueba").id).toBe("lanzar");
    expect(pasoDe("antes").id).toBe("negocio");
  });

  it("«Repetir lo que funcionó» sólo con datos suficientes", () => {
    const pintar = (pocosDatos: boolean) => renderToStaticMarkup(createElement(LoQueFunciono, { videos: [{ titulo: "Mi café", pocosDatos, vistas: 500 }] }));
    expect(pintar(false)).toContain("/nuevo?tema=Mi%20caf%C3%A9");
    expect(pintar(true)).toBe("");
  });

  it("Cuentas deja conectar arriba y lo técnico en «Ajustes de conexión»", () => {
    const s = leer("cuentas.tsx");
    const redes = s.indexOf("<SeccionRed key");
    const ajustes = s.indexOf('t("ajustesConexion")'); // el texto está en mensajes/es/ajustes.json
    expect(redes).toBeGreaterThan(-1);
    expect(ajustes).toBeGreaterThan(redes);
    expect(s.indexOf("<AppsRedes ")).toBeGreaterThan(ajustes);
  });

  it("la campaña desde un modelo es la entrada principal de Anuncios", () => {
    expect(leer("anuncios/lista-campanas.tsx")).toContain('href="/anuncios/plantillas" className="boton boton-primario');
  });
});
