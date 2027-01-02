import { z } from "zod";

/** Los repos de Dimerso que se siguen en el tablero de mejoras. */
export const REPOS = {
  farol: "dimerso-global/farol",
  booka: "dimerso-global/booka",
  delfin: "dimerso-global/delfin",
  rumbo: "dimerso-global/rumbo",
  geeper: "saihdez/geeper",
} as const;
export type Producto = keyof typeof REPOS;
export const productos = Object.keys(REPOS) as Producto[];

export const columnas = ["issue", "borrador", "revision", "fusionado", "cerrado"] as const;
export type Columna = typeof columnas[number];
export type Elemento = { producto: Producto; numero: number; titulo: string; pr: boolean; columna: Columna; autor: string; actualizado: number };
export type Github = { consultado: number; elementos: Elemento[]; fallos: Producto[] };

const POR_PAGINA = 100;
const PAGINAS_A_LA_VEZ = 5;
const FRESCO = 55_000;

// La API de issues trae también los PR, con `pull_request`.
const pagina = z.array(z.object({
  number: z.number(),
  title: z.string(),
  state: z.enum(["open", "closed"]),
  draft: z.boolean().optional(),
  updated_at: z.string(),
  user: z.object({ login: z.string() }).nullable(),
  pull_request: z.object({ merged_at: z.string().nullish() }).optional(),
}));

function elemento(producto: Producto, i: z.infer<typeof pagina>[number]): Elemento {
  const pr = !!i.pull_request;
  const columna = i.state === "closed" ? (i.pull_request?.merged_at ? "fusionado" : "cerrado") : !pr ? "issue" : i.draft ? "borrador" : "revision";
  return { producto, numero: i.number, titulo: i.title, pr, columna, autor: i.user?.login ?? "", actualizado: Date.parse(i.updated_at) };
}

/** La primera lectura trae todo el historial; las siguientes, sólo lo que cambió desde la anterior. */
export function lectorGithub(pedir: (ruta: string) => Promise<unknown>) {
  const guardado = new Map<Producto, Map<number, Elemento>>();
  let ultimo: Github | undefined;
  let enCurso: Promise<Github> | undefined;

  async function leerRepo(producto: Producto) {
    const previos = guardado.get(producto);
    const reciente = Math.max(0, ...[...previos?.values() ?? []].map((e) => e.actualizado));
    const desde = reciente ? `&since=${new Date(reciente).toISOString()}` : "";
    const leidos = new Map(previos);
    const leerPagina = async (n: number) =>
      pagina.parse(await pedir(`repos/${REPOS[producto]}/issues?state=all&sort=created&direction=asc&per_page=${POR_PAGINA}&page=${n}${desde}`));
    let paginas = [await leerPagina(1)];
    for (let n = 2; ; n += PAGINAS_A_LA_VEZ) {
      for (const i of paginas.flat()) leidos.set(i.number, elemento(producto, i));
      if (paginas.some((p) => p.length < POR_PAGINA)) break;
      paginas = await Promise.all(Array.from({ length: PAGINAS_A_LA_VEZ }, (_, k) => leerPagina(n + k)));
    }
    guardado.set(producto, leidos);
  }

  async function leer(): Promise<Github> {
    const r = await Promise.allSettled(productos.map(leerRepo));
    ultimo = {
      consultado: Date.now(),
      elementos: productos.flatMap((p) => [...guardado.get(p)?.values() ?? []]).sort((a, b) => b.actualizado - a.actualizado),
      fallos: productos.filter((_, i) => r[i]!.status === "rejected"),
    };
    return ultimo;
  }

  return (yaMismo = false): Promise<Github> => {
    if (!yaMismo && ultimo && Date.now() - ultimo.consultado < FRESCO) return Promise.resolve(ultimo);
    return enCurso ??= leer().finally(() => { enCurso = undefined; });
  };
}
