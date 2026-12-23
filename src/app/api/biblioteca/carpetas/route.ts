import { z } from "zod";
import { ES_TOKEN } from "@/servicios/artcraft-motor/medios";
import { almacenOrganizar, borrarCarpeta, cambiarCarpeta, crearCarpeta, ErrorOrganizar, meterMedios, sacarMedios, type Organizacion } from "@/servicios/artcraft-motor/organizar";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

const Accion = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("crear"), nombre: z.string() }),
  z.object({ accion: z.literal("renombrar"), carpeta: z.string(), nombre: z.string() }),
  z.object({ accion: z.literal("borrar"), carpeta: z.string() }),
  /** `carpeta: null`: lo saca de la carpeta donde estaba. */
  z.object({ accion: z.literal("mover"), medio: z.string().regex(ES_TOKEN), carpeta: z.string().nullable() }),
]);

const lista = (o: Organizacion) =>
  Object.values(o.carpetas)
    .map((c) => ({ token: c.token, nombre: c.nombre, medios: Object.keys(c.medios) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

/** Las carpetas de la biblioteca (las mismas de ArtCraft) con lo que hay en cada una. */
export async function GET() {
  return manejar(async () => json({ carpetas: lista(await almacenOrganizar().leer()) }));
}

/** Crear, renombrar o borrar una carpeta, y mover algo a una. Borrarla no borra lo que tiene adentro. */
export async function POST(req: Request) {
  return manejar(async () => {
    const a = Accion.parse(await req.json());
    const carpetas = await almacenOrganizar().cambiar((o) => {
      if (a.accion === "crear") crearCarpeta(o, { nombre: a.nombre });
      else if (a.accion === "renombrar") cambiarCarpeta(o, a.carpeta, { nombre: a.nombre });
      else if (a.accion === "borrar") borrarCarpeta(o, a.carpeta);
      else {
        if (a.carpeta && !o.carpetas[a.carpeta]) throw new ErrorOrganizar("Esa carpeta ya no está.");
        for (const c of Object.values(o.carpetas)) if (c.token !== a.carpeta && a.medio in c.medios) sacarMedios(o, c.token, [a.medio]);
        if (a.carpeta) meterMedios(o, a.carpeta, [a.medio]);
      }
      return lista(o);
    });
    return json({ carpetas });
  });
}
