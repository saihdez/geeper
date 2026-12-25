/** Cerrar en GitHub un PR que no conviene integrar. Lo usan ShadyAI y, mientras corre una versión anterior que no sabe, Geeper. */
import { correr } from "@/lib/proceso";
import { REPOS } from "./github";
import { momentoPr, planNoConviene, type PrTarea } from "./prs";

type PrElegido = Pick<PrTarea, "producto" | "numero">;
const gh = ({ producto, numero }: PrElegido, que: "view" | "close", ...mas: string[]) =>
  correr("gh", ["pr", que, String(numero), "-R", REPOS[producto], ...mas], { permitirFallo: true, timeout: 120_000, signal: null, env: { GH_PROMPT_DISABLED: "1" } }).catch(() => null);

/** Los mensajes los ve la persona: sin la salida de GitHub. La rama queda, así que se puede volver a abrir. */
export async function cerrarEnGithub(pr: PrElegido) {
  const visto = await gh(pr, "view", "--json", "state");
  if (visto?.codigo !== 0) throw new Error("No pude leer el PR en GitHub. Revisa la conexión y tu sesión de GitHub.");
  if ((JSON.parse(visto.stdout) as { state: string }).state === "OPEN" && (await gh(pr, "close"))?.codigo !== 0)
    throw new Error("GitHub no dejó cerrar el PR. Ábrelo en GitHub para ver el motivo.");
}

/** Sólo se cierra lo que el plan dice que no conviene y espera a la persona. */
export const sePuedeCerrar = (t: { estado: string; pr?: PrTarea }) => !!t.pr && momentoPr(t) === "aprobar" && planNoConviene(t.pr.plan!);
