import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { negocioActivo } from "@/lib/negocios";
import { leerNegocios } from "@/lib/perfil-disco";
import { comprobar, losQueDestacan, medir, patrones, REDES_REFERENTE } from "@/lib/referentes";
import { leerReferentes } from "@/lib/referentes-disco";
import { buscarCuentas, empezarLectura, estaLeyendo, quitarCuenta, sumarCuenta } from "@/servicios/referentes";

export const dynamic = "force-dynamic";

/** «Qué funciona» de una marca (`?negocio=`, o la que está en uso): lo ya leído, sin salir a internet. */
export async function GET(req: Request) {
  return manejar(async () => {
    const lista = leerNegocios();
    const pedido = new URL(req.url).searchParams.get("negocio");
    const negocio = pedido ? lista.negocios.find((n) => n.id === pedido) : negocioActivo(lista);
    if (!negocio) return json({ negocio: null });
    const r = leerReferentes(negocio.id);
    const medidas = medir(r, Date.now());
    return json({
      negocio: { id: negocio.id, nombre: negocio.nombre },
      cuentas: r.cuentas.map(({ piezas, ...c }) => ({ ...c, videos: piezas.length, sirve: medidas.some((m) => !m.propia && m.cuenta === c.nombre && m.red === c.red) })),
      videos: medidas.length,
      propios: medidas.filter((m) => m.propia).length,
      patrones: patrones(medidas),
      destacan: losQueDestacan(medidas),
      preguntas: r.preguntas,
      cambios: r.cambios,
      medido: r.medido,
      leyendo: estaLeyendo(r),
    });
  });
}

const Pedido = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("sumar"), negocio: z.string().optional(), enlace: z.string().trim().min(1, "Pega el enlace de la cuenta o escribe @usuario.").max(500), red: z.enum(REDES_REFERENTE) }),
  z.object({ accion: z.literal("quitar"), negocio: z.string(), url: z.string().max(300) }),
  z.object({ accion: z.literal("leer"), negocio: z.string() }),
  z.object({ accion: z.literal("comprobar"), negocio: z.string(), texto: z.string().trim().min(3, "Escribe cómo empieza tu video.").max(300), segundos: z.number().int().min(1).max(3600).nullable() }),
  z.object({ accion: z.literal("buscar"), consulta: z.string().trim().min(3, "Escribe al menos una palabra").max(80) }),
]);

export async function POST(req: Request) {
  return manejar(async () => {
    const d = Pedido.parse(await req.json());
    const leer = async (negocio: string, soloNuevas: boolean) => {
      const l = await empezarLectura(negocio, { soloNuevas });
      void l?.fin.catch((e: unknown) => console.error("[referentes]", e));
    };
    switch (d.accion) {
      case "sumar": {
        const negocio = d.negocio ?? negocioActivo(leerNegocios())?.id;
        if (!negocio) throw new Error("Primero crea tu negocio: lo que funciona se mide para cada marca.");
        await sumarCuenta(negocio, d.enlace, d.red);
        await leer(negocio, true);
        return json({ ok: true });
      }
      case "quitar":
        await quitarCuenta(d.negocio, d.url);
        return json({ ok: true });
      case "leer":
        await leer(d.negocio, false);
        return json({ ok: true });
      case "comprobar":
        return json(comprobar(d.texto, d.segundos, medir(leerReferentes(d.negocio), Date.now())));
      case "buscar":
        return json({ cuentas: await buscarCuentas(d.consulta) });
    }
  });
}
