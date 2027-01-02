/** `gh api` de verdad (la sesión del dueño) o dos repos de mentira, para los scripts de scripts/opiniones/. */
export { ghReal } from "./gh-real";
import path from "node:path";
import { almacenEnArchivo, githubFalso } from "./github-falso";
import type { Gh } from "./triaje";

/** Dos repos de mentira (buzón y público) guardados en JSON en $GEEPER_DATA. */
export function ghFalso(datos: string, buzon: string, publico: string): Gh {
  const repos = new Map([
    [buzon, githubFalso(almacenEnArchivo(path.join(datos, "buzon-falso.json")))],
    [publico, githubFalso(almacenEnArchivo(path.join(datos, "publico-falso.json")))],
  ]);
  return {
    async pedir(metodo, ruta, cuerpo) {
      const repo = /^\/repos\/([^/]+\/[^/]+)\//.exec(ruta)?.[1] ?? "";
      const gh = repos.get(repo);
      if (!gh) throw new Error(`repo desconocido: ${repo}`);
      const r = await gh.fetch(`https://api.github.com${ruta}`, { method: metodo, ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }) });
      return r.json();
    },
  };
}
