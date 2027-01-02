/**
 * Las PC de la misma cuenta de Tailscale se unen solas, sin código (DECISIONES.md §169).
 *
 * La que está sola le avisa a otra, y ésa le lleva la clave a la dirección que Tailscale tiene para ella: no la devuelve
 * en la respuesta. Así, quien finja ser una PC de la cuenta no recibe nada. La que pidió sólo acepta una clave con el
 * número secreto que mandó, y del equipo que esperaba.
 */
import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { z } from "zod";
import { debeEntrar, grupoDe, igual, PROTOCOLO, type Hola } from "@/lib/pcs";
import { direcciones, pedir, type Direccion } from "@/servicios/pcs/cliente";
import { cambiarEquipo, leerEquipo, nombreDeEstaPc, type Equipo } from "@/servicios/pcs/disco";
import { buscar } from "@/servicios/pcs/equipo";

const Id = z.string().regex(/^[\w-]{1,64}$/);
const Secreto = z.string().regex(/^[\w-]{16,64}$/);
export const Pedido = z.object({ id: Id, nombre: z.string().trim().min(1).max(80), secreto: Secreto });
export const Entrega = z.object({ id: Id, secreto: Secreto, clave: z.string().regex(/^[\w-]{40,60}$/) });

/** La unión que esta PC pidió y espera. */
let pedida: { a: Hola; secreto: string } | null = null;

const sola = (e: Equipo) => e.conocidas.length === 0;
const conocer = (e: Equipo, id: string, nombre: string) => ({ conocidas: [...e.conocidas.filter((c) => c.id !== id), { id, nombre, visto: new Date().toISOString() }].slice(-50) });

/** Si esta PC está sola, busca a las de su cuenta y entra a su equipo. */
export async function juntarse(avisar: (m: string) => void): Promise<void> {
  const e = leerEquipo();
  if (!e?.juntar || !sola(e) || pedida) return;
  const { companeras, otras } = await buscar(e);
  if (companeras.length) return;
  const destino = otras
    .filter((o) => o.direccion.mia && o.hola.protocolo === PROTOCOLO && debeEntrar(e.id, o.hola))
    // Primero un equipo ya hecho; entre iguales, siempre la misma, para que todas elijan igual.
    .sort((a, b) => Number(a.hola.sola) - Number(b.hola.sola) || (a.hola.id < b.hola.id ? -1 : 1))[0];
  if (!destino) return;
  pedida = { a: destino.hola, secreto: randomUUID() };
  try {
    await pedir(destino.direccion, "/pcs/v1/juntar", { metodo: "POST", ms: 20_000, cuerpo: { id: e.id, nombre: nombreDeEstaPc(), secreto: pedida.secreto } satisfies z.infer<typeof Pedido> });
    if (leerEquipo()?.clave !== e.clave) avisar(`Computadoras: esta PC se unió sola al equipo de ${destino.hola.nombre}`);
  } catch {
    // Estaba por apagarse, o no quiere: se vuelve a mirar en un rato.
  } finally {
    pedida = null;
  }
}

/** Desde qué dirección de la red privada llegó. La pone Tailscale; en las pruebas no hay Tailscale de por medio. */
function origen(req: IncomingMessage): string {
  if (process.env.GEEPER_PCS_VECINAS) return req.socket.remoteAddress ?? "";
  return String(req.headers["x-forwarded-for"] ?? "").split(",").at(-1)!.trim();
}

/** Otra PC pide entrar. true si es de la misma cuenta y ya se le llevó la clave. */
export async function dejarEntrar(req: IncomingMessage, e: Equipo, p: z.infer<typeof Pedido>, avisar: (m: string) => void): Promise<boolean> {
  if (!e.juntar || p.id === e.id) return false;
  const ip = origen(req);
  const d: Direccion | undefined = (await direcciones()).find((x) => x.mia && x.ip === ip);
  if (!d) return false;
  await pedir(d, "/pcs/v1/clave", { metodo: "POST", cuerpo: { id: e.id, secreto: p.secreto, clave: e.clave } satisfies z.infer<typeof Entrega> });
  // Desde ya no está sola: así no se va a otro equipo y deja a la nueva atrás.
  cambiarEquipo((x) => conocer(x, p.id, p.nombre));
  avisar(`Computadoras: ${p.nombre} se unió sola al equipo`);
  return true;
}

/** Llega la clave que esta PC pidió. */
export function recibirClave(x: z.infer<typeof Entrega>): boolean {
  const e = leerEquipo();
  if (!pedida || !e || !sola(e) || x.id !== pedida.a.id || !igual(x.secreto, pedida.secreto) || grupoDe(x.clave) !== pedida.a.grupo) return false;
  const { a } = pedida;
  cambiarEquipo((y) => ({ clave: x.clave, ...conocer(y, a.id, a.nombre) }));
  return true;
}
