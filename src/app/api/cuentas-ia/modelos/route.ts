import { json, manejar } from "@/lib/http";
import { resumenUso } from "@/servicios/uso-modelos-resumen";

export const dynamic = "force-dynamic";

/** Cuánto se usó cada modelo desde Geeper hoy, en 7 días y en 30. */
export async function GET() {
  return manejar(async () => json(resumenUso()));
}
