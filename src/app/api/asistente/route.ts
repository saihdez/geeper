import { siguientes } from "@/lib/asistente";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Lo más importante de cada proyecto reciente (lo usa el chat del asistente). Sólo lee; sin GPU. */
export async function GET() {
  return manejar(async () => json({ siguientes: await siguientes() }));
}
