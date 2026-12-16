import { json, manejar } from "@/lib/http";
import { usoChatgpt, usoClaude } from "@/lib/uso-cuentas";

export const dynamic = "force-dynamic";

/** Cuánto queda del plan de Claude y de ChatGPT (cada respuesta se guarda un minuto). */
export async function GET() {
  return manejar(async () => {
    const [claude, chatgpt] = await Promise.all([usoClaude(), usoChatgpt()]);
    return json({ claude, chatgpt });
  });
}
