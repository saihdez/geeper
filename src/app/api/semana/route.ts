import { json, manejar } from "@/lib/http";
import { semanaDesdeLaBase } from "@/lib/semana-datos";

export const dynamic = "force-dynamic";

/** «Tu semana» de Inicio. Sólo lee; sin IA ni GPU. */
export async function GET() {
  return manejar(async () => json({ puntos: await semanaDesdeLaBase() }));
}
