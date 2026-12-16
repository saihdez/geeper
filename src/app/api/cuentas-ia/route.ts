import { z } from "zod";
import { cancelar, CUENTAS, entrar, estadoCuenta, mandarCodigo } from "@/lib/cuentas-ia";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Si hay sesión de Claude y de ChatGPT, y el inicio de sesión que esté en curso. */
export async function GET() {
  return manejar(async () => {
    const [claude, chatgpt] = await Promise.all(CUENTAS.map(estadoCuenta));
    return json({ claude, chatgpt });
  });
}

const Pedido = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("entrar"), cuenta: z.enum(["claude", "chatgpt"]) }),
  z.object({ accion: z.literal("codigo"), cuenta: z.enum(["claude", "chatgpt"]), codigo: z.string().trim().min(4).max(400).regex(/^[\w#.\-~+/=]+$/) }),
  z.object({ accion: z.literal("cancelar"), cuenta: z.enum(["claude", "chatgpt"]) }),
]);

export async function POST(req: Request) {
  return manejar(async () => {
    const p = Pedido.parse(await req.json());
    if (p.accion === "entrar") return json(await entrar(p.cuenta));
    if (p.accion === "codigo") mandarCodigo(p.cuenta, p.codigo);
    else cancelar(p.cuenta);
    return json({ ok: true });
  });
}
