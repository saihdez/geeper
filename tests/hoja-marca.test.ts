/** La hoja de la marca y el texto puesto sobre una imagen: el HTML y, si hay navegador, lo que sale de verdad. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import { conHoja } from "@/lib/hoja-html";
import { rutaChrome } from "@/lib/navegador";
import { FFMPEG } from "@/lib/rutas";
import { htmlHojaMarca, muestrarioColores } from "@/servicios/hoja-marca";
import { rotular } from "@/servicios/rotulo";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-hoja-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const conNavegador = it.skipIf(!fs.existsSync(rutaChrome() ?? ""));

it("los colores salen sin repetir, con su valor y una letra que se lee encima", () => {
  expect(muestrarioColores(["#fff", "#FFFFFF", "#102030", "rojo"])).toEqual([
    { hex: "#FFFFFF", rgb: "255, 255, 255", tinta: "#111111" },
    { hex: "#102030", rgb: "16, 32, 48", tinta: "#FFFFFF" },
  ]);
});

it("el nombre de la marca y de la letra no pueden meter código en la hoja", async () => {
  const html = await htmlHojaMarca({ nombre: "<script>x</script>", colores: ["#123456"], titulos: 'Inter";}</style><b>', texto: "Inter" }, "es");
  expect(html).not.toContain("<script>");
  expect(html.match(/<\/style>/g)).toHaveLength(1);
});

conNavegador("la hoja entra en una página, y un texto largo se achica hasta caber", async () => {
  const html = await htmlHojaMarca({ nombre: "Panadería La Espiga de Oro y Compañía", enlace: "https://ejemplo.com", colores: ["#aa3300", "#ffcc00", "#112233", "#445566", "#778899", "#ffffff"], titulos: "Montserrat", texto: "Inter" }, "es");
  const sobra = await conHoja(html, { width: 1240, height: 1754 }, (p) => p.evaluate(() => document.body.scrollHeight - document.body.clientHeight));
  expect(sobra).toBe(0);
  const foto = path.join(dir, "foto.png"), salida = path.join(dir, "salida.png");
  execFileSync(FFMPEG, ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x305080:s=640x360", "-frames:v", "1", foto]);
  await rotular(foto, { ancho: 640, alto: 360 }, "Una frase bastante larga que tiene que caber entera en la mitad de la portada sin cortarse", "lado", salida);
  // Hay letra blanca a la izquierda y la mitad derecha sigue limpia.
  const claro = (x: number) => Math.max(...execFileSync(FFMPEG, ["-v", "error", "-i", salida, "-vf", `crop=300:340:${x}:10,format=gray`, "-f", "rawvideo", "-"], { maxBuffer: 1e7 }));
  expect(claro(10)).toBeGreaterThan(240);
  expect(claro(335)).toBeLessThan(120);
}, 60_000);
