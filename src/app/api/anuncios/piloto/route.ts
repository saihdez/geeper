import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { aprobarFechas, semanaDelPiloto } from "@/servicios/marketing/piloto";

export const dynamic = "force-dynamic";

const Dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** «Aprueba la semana»: lo que toca publicar entre dos días (como mucho 31). Sólo lee. */
export async function GET(req: Request) {
  return manejar(async () => {
    const q = new URL(req.url).searchParams;
    const desde = Dia.parse(q.get("desde"));
    const hasta = Dia.parse(q.get("hasta"));
    const dias = (Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000;
    if (!(dias >= 0 && dias <= 31)) throw new z.ZodError([{ code: "custom", path: ["hasta"], message: "Tramo inválido", input: hasta }]);
    return json({ fechas: await semanaDelPiloto(desde, hasta) });
  });
}

const Aprobacion = z.object({
  campanaId: z.string().min(1),
  entradaId: z.string().min(1),
  renderId: z.string().nullable().optional(),
  sello: z.string().length(64).optional(),
  cuentaId: z.string().min(1).nullable(),
  titulo: z.string().max(100).optional(),
  descripcion: z.string().max(5000).optional(),
});

/** Aprueba (o quita la aprobación de) varias fechas. El worker las publica cuando llega su hora. */
export async function POST(req: Request) {
  return manejar(async () => {
    const { aprobaciones } = z.object({ aprobaciones: z.array(Aprobacion).min(1).max(100) }).parse(await req.json());
    return json(await aprobarFechas(aprobaciones));
  });
}
