import { json, manejar } from "@/lib/http";
import { leerLista, visibles } from "@/servicios/cuentas-lista";
import { usoChatgpt, usoClaude } from "@/servicios/uso-cuentas";

export const dynamic = "force-dynamic";

/** Cuánto queda del plan de cada cuenta de Claude y de ChatGPT, por id (cada respuesta se guarda un minuto). */
export async function GET() {
  return manejar(async () => {
    const lista = leerLista();
    const de = async (ids: string[], f: (id: string) => Promise<unknown>) => Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await f(id)])));
    const [claude, chatgpt] = await Promise.all([
      de(visibles(lista.claude).map((c) => c.id), usoClaude),
      de(visibles(lista.chatgpt).map((c) => c.id), usoChatgpt),
    ]);
    return json({ claude, chatgpt });
  });
}
