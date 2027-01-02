/**
 * Órdenes del dueño sobre el buzón de «Cuéntanos» (las usa la skill /opiniones). Nunca cambian el texto
 * de nadie ni copian nada del buzón al repo público.
 *
 *   pnpm tsx scripts/opiniones/buzon.ts enlazar <idea-pública> <mensaje> [<mensaje>…] [--ensayo]
 *   pnpm tsx scripts/opiniones/buzon.ts descartar <mensaje> "<motivo>" [--ensayo]
 *   pnpm tsx scripts/opiniones/buzon.ts publicar <mensaje> [<mensaje>…] --titulo "<título>" --tipo idea|bug --area <área> [--en <idea>] [--ensayo] < cuerpo.md
 *
 * `publicar` lee el cuerpo por stdin, comprueba que no lleve nada del público (y el plan, si hay archivo),
 * crea el issue público o le pone el plan a `--en`, y le suma los mensajes. Nunca marca «aprobada».
 *
 * Variables: GEEPER_BUZON_REPO y GEEPER_REPO_PUBLICO (o --falso con GEEPER_DATA, como triar.ts).
 */
import { ghFalso, ghReal } from "./gh";
import { descartar, enlazar, publicar } from "./triaje";

const crudos = process.argv.slice(2);
const ensayo = crudos.includes("--ensayo");
const falso = crudos.includes("--falso");
/** Opciones con valor (`--titulo "…"`): se sacan de la lista antes de leer las posiciones. */
const CON_VALOR = new Set(["--titulo", "--tipo", "--area", "--en"]);
const valores = new Map<string, string>();
const posiciones: string[] = [];
for (let i = 0; i < crudos.length; i++) {
  const a = crudos[i]!;
  if (CON_VALOR.has(a)) valores.set(a, crudos[++i] ?? "");
  else if (!a.startsWith("--")) posiciones.push(a);
}
const [orden, ...resto] = posiciones;

async function leerStdin(): Promise<string> {
  if (process.stdin.isTTY) throw new Error("El cuerpo va por stdin: … | buzon.ts publicar …");
  const trozos: Buffer[] = [];
  for await (const t of process.stdin) trozos.push(t as Buffer);
  return Buffer.concat(trozos).toString("utf8");
}
const numero = (s: string | undefined) => {
  if (!s || !/^[1-9]\d{0,8}$/.test(s)) throw new Error(`«${s ?? ""}» no es un número de issue.`);
  return Number(s);
};

async function main() {
  const buzon = process.env.GEEPER_BUZON_REPO ?? (falso ? "falso/geeper-buzon" : "");
  const publico = process.env.GEEPER_REPO_PUBLICO ?? (falso ? "falso/geeper" : "");
  if (!buzon || !publico) throw new Error("Faltan GEEPER_BUZON_REPO y GEEPER_REPO_PUBLICO.");
  if (falso && !process.env.GEEPER_DATA) throw new Error("--falso necesita GEEPER_DATA.");
  const gh = falso ? ghFalso(process.env.GEEPER_DATA!, buzon, publico) : ghReal;
  if (orden === "enlazar") {
    const [idea, ...mensajes] = resto;
    if (!mensajes.length) throw new Error("Uso: enlazar <idea-pública> <mensaje> [<mensaje>…]");
    for (const a of await enlazar({ buzon, publico, gh, ensayo }, numero(idea), mensajes.map(numero))) console.log(`${a.repo} #${a.numero}: ${a.que}`);
  } else if (orden === "descartar") {
    const [mensaje, motivo] = resto;
    const a = await descartar({ buzon, gh, ensayo }, numero(mensaje), motivo ?? "");
    console.log(`${a.repo} #${a.numero}: ${a.que}`);
  } else if (orden === "publicar") {
    const tipo = valores.get("--tipo");
    if (tipo !== "idea" && tipo !== "bug") throw new Error("--tipo es idea o bug.");
    const en = valores.get("--en");
    const p = { titulo: valores.get("--titulo") ?? "", tipo, area: valores.get("--area") ?? "", cuerpo: await leerStdin(), mensajes: resto.map(numero), ...(en ? { en: numero(en) } : {}) } as const;
    for (const a of await publicar({ buzon, publico, gh, ensayo }, p)) console.log(`${a.repo} #${a.numero}: ${a.que}`);
  } else throw new Error("Órdenes: enlazar, descartar, publicar.");
  if (ensayo) console.log("(ensayo: no se cambió nada)");
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
