/** Una página armada aquí, abierta en el navegador sin ventana y sin red, para sacarle una foto o un PDF. Sólo servidor. */
import fs from "node:fs/promises";
import path from "node:path";
import type { Page } from "playwright-core";
import { fuentesParaProyecto } from "./fuentes-letra";
import { abrirNavegador, rutaChrome } from "./navegador";

export const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const MIME: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".gif": "image/gif", ".woff2": "font/woff2", ".ttf": "font/ttf" };
export async function comoDatos(ruta: string): Promise<string> {
  return `data:${MIME[path.extname(ruta).toLowerCase()] ?? "application/octet-stream"};base64,${(await fs.readFile(ruta)).toString("base64")}`;
}

/** Los @font-face de las letras que trae Geeper, con el archivo adentro. */
export async function cssLetras(familias: string[]): Promise<string> {
  const { css, archivos } = fuentesParaProyecto(familias);
  let todo = css;
  for (const [destino, ruta] of Object.entries(archivos)) todo = todo.replaceAll(`url("${destino}")`, `url("${await comoDatos(ruta)}")`);
  return todo;
}

export async function conHoja<T>(html: string, medidas: { width: number; height: number }, usar: (page: Page) => Promise<T>): Promise<T> {
  const { chromium } = await import("playwright-core");
  const nav = await abrirNavegador(() => chromium.launch({ executablePath: rutaChrome() }));
  try {
    const page = await nav.newPage({ viewport: medidas });
    // Todo va adentro del HTML: nada sale a internet.
    await page.route("**/*", (r) => r.abort());
    await page.setContent(html, { waitUntil: "load", timeout: 30_000 });
    await page.evaluate(() => document.fonts.ready.then(() => true));
    return await usar(page);
  } finally {
    await nav.close().catch(() => {});
  }
}
