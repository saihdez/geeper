import fs from "node:fs/promises";
import path from "node:path";
import { dibujosDe } from "@/lib/webs/dibujos";

const leer = (archivo: string) => fs.readFile(path.join(process.cwd(), "public", "dibujos", archivo), "utf8");

/** Suma a la página el código de los dibujos que usa, y sólo ésos. */
export async function incluirDibujos(p: { cuerpo: string; script: string }) {
  for (const id of dibujosDe(p.cuerpo)) p.script += "\n;" + await leer(`${id}.js`);
}

export const licenciaDibujos = () => leer("LICENSE.txt");
