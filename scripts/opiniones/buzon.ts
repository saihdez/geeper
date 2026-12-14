/**
 * Órdenes del dueño sobre el buzón de «Cuéntanos» (las usa la skill /opiniones). Nunca cambian el texto
 * de nadie ni copian nada del buzón al repo público.
 *
 *   pnpm tsx scripts/opiniones/buzon.ts enlazar <idea-pública> <mensaje> [<mensaje>…] [--ensayo]
 *   pnpm tsx scripts/opiniones/buzon.ts descartar <mensaje> "<motivo>" [--ensayo]
 *
 * Variables: GEEPER_BUZON_REPO y GEEPER_REPO_PUBLICO (o --falso con GEEPER_DATA, como triar.ts).
 */
import { ghFalso, ghReal } from "./gh";
import { descartar, enlazar } from "./triaje";

const crudos = process.argv.slice(2);
const ensayo = crudos.includes("--ensayo");
const falso = crudos.includes("--falso");
const [orden, ...resto] = crudos.filter((a) => !a.startsWith("--"));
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
  } else throw new Error("Órdenes: enlazar, descartar.");
  if (ensayo) console.log("(ensayo: no se cambió nada)");
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
