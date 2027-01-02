/** La copia aparte de una tarea de ShadyAI en git: ver sus cambios, guardarlos en su rama y ponerlos encima del repo. */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { correr } from "../../src/lib/proceso";
import { ErrorPedido } from "./error-pedido";
import { integrarEncima } from "./integrar";

export async function git(cwd: string, args: string[]) {
  return correr("git", args, { cwd, permitirFallo: true, timeout: 120_000, signal: null });
}

export async function diff(t: { worktree: string; base: string }): Promise<string> {
  await git(t.worktree, ["add", "-A", "--intent-to-add"]);
  const r = await git(t.worktree, ["diff", t.base]);
  return r.stdout.length > 200_000 ? `${r.stdout.slice(0, 200_000)}\n[…recortado]` : r.stdout;
}

/** Si alguien hace un commit justo mientras se calcula, se vuelve a intentar un par de veces. */
export async function integrarEncimaConReintento(raiz: string, rama: string, mensaje: string) {
  let r = await integrarEncima(raiz, rama, mensaje);
  for (let i = 0; i < 2 && !r.ok && r.motivo === "movido"; i++) r = await integrarEncima(raiz, rama, mensaje);
  return r;
}

/** Los hooks pueden imprimir código o secretos. Muestra la causa sin volcar su salida. */
function motivoCommit(salida: string): string {
  if (/commit-msg|invalid commit message|commitlint/i.test(salida)) return "El repositorio rechazó el formato del mensaje del commit.";
  if (/identity unknown|auto-detect email/i.test(salida)) return "Revisa el nombre y el correo de Git en el repositorio.";
  if (/index\.lock/i.test(salida)) return "El índice de Git está bloqueado. Comprueba si hay otra operación en curso.";
  if (/pre-commit|lint-staged|eslint|prettier/i.test(salida)) return "Fallaron las validaciones previas al commit del repositorio.";
  if (/failed to sign|gpg failed/i.test(salida)) return "Git no pudo firmar el commit. Revisa la configuración de firma.";
  if (/permission denied|read-only file system/i.test(salida)) return "Git no tiene permiso de escritura en la copia de la tarea.";
  return "Git no pudo guardar los cambios.";
}

/** Guarda en la rama de la copia lo que el agente dejó sin commit. */
export async function confirmarCopia(t: { worktree: string }, mensaje: string) {
  const sucio = await git(t.worktree, ["status", "--porcelain"]);
  if (sucio.codigo !== 0) throw new ErrorPedido("No pude revisar la copia de la tarea.");
  // Un merge resuelto puede no dejar diferencias y aun así falta cerrarlo.
  if (sucio.stdout.trim() || (await git(t.worktree, ["rev-parse", "-q", "--verify", "MERGE_HEAD"])).codigo === 0) {
    const abiertos = (await git(t.worktree, ["diff", "--name-only", "--diff-filter=U", "-z"])).stdout.split("\0").filter(Boolean);
    if (abiertos.some((f) => existsSync(path.join(t.worktree, f)) && /^(<{7}|>{7}) /m.test(readFileSync(path.join(t.worktree, f), "utf8")))) throw new ErrorPedido("Quedaron choques sin resolver. Pídele a la IA que los termine y vuelve a integrar.");
    const agregar = await git(t.worktree, ["add", "-A"]);
    if (agregar.codigo !== 0) throw new ErrorPedido("No pude preparar los cambios de la tarea. La copia sigue disponible.");
    // El pedido puede empezar en mayúscula, incluir adjuntos o contener datos privados.
    const guardar = await git(t.worktree, ["commit", "-m", mensaje]);
    if (guardar.codigo !== 0) {
      const motivo = motivoCommit(guardar.stderr + "\n" + guardar.stdout);
      throw new ErrorPedido(`${motivo} Los cambios siguen en la copia de la tarea.`);
    }
  }
}
