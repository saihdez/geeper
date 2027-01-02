import { json } from "@/lib/http";
import { generadorPropioListo, hayGeneradorPropio } from "@/servicios/generador-propio";

export const dynamic = "force-dynamic";

/** ¿Los videos nuevos los hace Geeper en esta computadora, y ya bajó lo que necesita? */
export async function GET() {
  const propio = hayGeneradorPropio();
  return json({ propio, listo: propio && generadorPropioListo() });
}
