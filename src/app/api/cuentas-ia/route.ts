import { z } from "zod";
import { cambiarNombre, cancelar, CUENTAS, desconectar, elegir, entrar, estadoCuenta, instalar, mandarCodigo, volverTerminal } from "@/servicios/cuentas-ia";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Las cuentas de Claude y de ChatGPT, cuál se usa, y el inicio de sesión que esté en curso. */
export async function GET() {
  return manejar(async () => {
    const [claude, chatgpt] = await Promise.all(CUENTAS.map(estadoCuenta));
    return json({ claude, chatgpt });
  });
}

const Tipo = z.enum(["claude", "chatgpt"]);
const Id = z.string().regex(/^(terminal|[a-z0-9]{4,24})$/);
const Pedido = z.discriminatedUnion("accion", [
  // Sin id: una cuenta nueva. Con id: volver a entrar en esa.
  z.object({ accion: z.literal("entrar"), cuenta: Tipo, id: Id.optional() }),
  z.object({ accion: z.literal("codigo"), cuenta: Tipo, codigo: z.string().trim().min(4).max(400).regex(/^[\w#.\-~+/=]+$/) }),
  z.object({ accion: z.literal("cancelar"), cuenta: Tipo }),
  z.object({ accion: z.literal("desconectar"), cuenta: Tipo, id: Id }),
  z.object({ accion: z.literal("elegir"), cuenta: Tipo, usar: Id.optional(), saltar: z.boolean().optional() }),
  z.object({ accion: z.literal("nombre"), cuenta: Tipo, id: Id, nombre: z.string().trim().max(60) }),
  z.object({ accion: z.literal("volverTerminal"), cuenta: Tipo }),
  // Baja e instala Claude Code o Codex (para quien no los tiene).
  z.object({ accion: z.literal("instalar"), cuenta: Tipo }),
]);

export async function POST(req: Request) {
  return manejar(async () => {
    const p = Pedido.parse(await req.json());
    if (p.accion === "entrar") return json(await entrar(p.cuenta, p.id));
    if (p.accion === "codigo") mandarCodigo(p.cuenta, p.codigo);
    else if (p.accion === "cancelar") cancelar(p.cuenta);
    else if (p.accion === "desconectar") await desconectar(p.cuenta, p.id);
    else if (p.accion === "elegir") elegir(p.cuenta, { usar: p.usar, saltar: p.saltar });
    else if (p.accion === "nombre") cambiarNombre(p.cuenta, p.id, p.nombre);
    else if (p.accion === "instalar") instalar(p.cuenta);
    else volverTerminal(p.cuenta);
    return json({ ok: true });
  });
}
