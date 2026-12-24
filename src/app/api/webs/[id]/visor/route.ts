import { manejar } from "@/lib/http";
import { visorWeb } from "@/servicios/webs/disco";

export async function GET() {
  return manejar(async () => new Response(await visorWeb(), {
    headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "private, max-age=3600" },
  }));
}
