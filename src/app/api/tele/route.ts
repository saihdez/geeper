import { json, manejar } from "@/lib/http";
import { exigirEstaPc } from "@/lib/solo-pc";
import { encenderTele } from "@/lib/tele";

export const dynamic = "force-dynamic";

/** POST → enciende la tele virtual si hace falta y da su dirección. Sólo desde esta PC. */
export async function POST(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    return json(await encenderTele());
  });
}
