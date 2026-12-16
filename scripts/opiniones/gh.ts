/** `gh api` de verdad (la sesión del dueño) o dos repos de mentira, para los scripts de scripts/opiniones/. */
import { execFile } from "node:child_process";
import path from "node:path";
import { almacenEnArchivo, githubFalso } from "./github-falso";
import type { Gh } from "./triaje";

/** `gh api` con la sesión del dueño. El cuerpo va por stdin, nunca armado en los argumentos. */
export const ghReal: Gh = {
  pedir(metodo, ruta, cuerpo) {
    return new Promise((ok, mal) => {
      const hijo = execFile("gh", ["api", "--method", metodo, ruta, ...(cuerpo === undefined ? [] : ["--input", "-"])], { maxBuffer: 64 * 1024 * 1024 }, (e, salida) => {
        if (e) return mal(new Error(`gh api ${metodo} ${ruta.split("?")[0]} falló`));
        try {
          ok(salida.trim() ? JSON.parse(salida) : null);
        } catch {
          mal(new Error(`gh api ${ruta.split("?")[0]}: respuesta que no es JSON`));
        }
      });
      if (cuerpo !== undefined) hijo.stdin?.end(JSON.stringify(cuerpo));
    });
  },
};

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
