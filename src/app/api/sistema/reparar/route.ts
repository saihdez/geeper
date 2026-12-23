import { diagnosticar } from "@/servicios/doctor";
import { json, manejar } from "@/lib/http";
import { repararTodo } from "@/servicios/reparar-sistema";

export const dynamic = "force-dynamic";

/** «Arreglar todo»: revisa ahora, arregla lo que sabe arreglar solo y devuelve qué hizo con cada cosa. */
export async function POST() {
  return manejar(async () => json({ hechos: await repararTodo(await diagnosticar()) }));
}
