import { enPapelera } from "@/lib/eliminar-proyecto";
import { z } from "zod";
import { VozPedida } from "@/lib/pedido-video";
import { CuerpoAvatar } from "@/servicios/actuar";
import { EstiloGeneracion } from "@/lib/estilos-generacion";
import { db } from "@/lib/db";
import { Formato } from "@/lib/esquema";
import { IdsElementos } from "@/servicios/elementos";
import { negocioDeEstilo, negocioPorEstilo } from "@/lib/estilo-negocio";
import { json, manejar } from "@/lib/http";
import { contextoNegocio } from "@/lib/memoria-disco";
import { leerNegocios } from "@/lib/perfil-disco";
import { SetupVideo } from "@/lib/setup-video";
import { crearLote, crearProyecto, importarTareaMpt } from "@/servicios/servicios";
import { MAX_CTA, MAX_FILAS } from "@/lib/tabla-videos";

export const dynamic = "force-dynamic";

const TANDA = 400;

function tandaDeProyectos(desde: number) {
  return db.proyecto.findMany({
    where: { estado: { not: "papelera" } },
    orderBy: [{ creado: "desc" }, { id: "asc" }],
    skip: desde,
    take: TANDA,
    select: {
      id: true, slug: true, negocioId: true, productoNegocio: true, nombre: true, tema: true, formato: true, plantilla: true, estado: true, versionActual: true, creado: true,
      renders: { orderBy: { creado: "desc" }, take: 1, select: { estado: true, ruta: true, creado: true } },
      trabajos: { orderBy: { creado: "desc" }, take: 1, select: { tipo: true, estado: true, etapa: true, progreso: true } },
      lote: { select: { nombre: true } },
    },
  });
}

export async function GET() {
  // Sólo lo que pintan las listas (lista-proyectos, anuncios/conceptos, workflows): sin informes de QC,
  // payloads (la sesión de subida de una publicación no debe salir) ni resultados.
  // Por tandas: SQLite acepta pocos parámetros por consulta y Prisma pone un id por proyecto al traer su
  // último render y trabajo; con unos mil videos de una vez, la consulta falla (P2029) y la portada queda vacía.
  const proyectos: Awaited<ReturnType<typeof tandaDeProyectos>> = [];
  for (let desde = 0; ; desde += TANDA) {
    const tanda = await tandaDeProyectos(desde);
    proyectos.push(...tanda);
    if (tanda.length < TANDA) break;
  }
  // Con dos negocios o más, la lista dice de cuál es cada video (por su estilo).
  const lista = leerNegocios().negocios;
  const papelera = await enPapelera();
  if (lista.length < 2) return json({ proyectos, papelera });
  const porEstilo = await negocioPorEstilo();
  const nombres = new Map(lista.map((n) => [n.id, n.nombre]));
  return json({ papelera, proyectos: proyectos.map((p) => {
    const negocioId = p.negocioId ?? porEstilo.get(p.plantilla) ?? null;
    return { ...p, negocioId, negocio: negocioId ? nombres.get(negocioId) : undefined };
  }) });
}

const Fila = z.object({
  tema: z.string().trim().min(1),
  titulo: z.string().trim().max(120).optional(),
  guion: z.string().trim().max(5000).optional(),
  cta: z.string().trim().max(MAX_CTA).optional(),
});

const Pedido = z.object({
  temas: z.string().min(1, "Escribe al menos un tema"),
  /** Varios videos desde una tabla (tabla-videos.ts): uno por fila, con título, guion y frase final. */
  filas: z.array(Fila).min(1).max(MAX_FILAS).optional(),
  formato: Formato,
  plantilla: z.string().min(1),
  nombreLote: z.string().optional(),
  mptTaskId: z.string().optional(),
  rehacerVoz: z.boolean().optional(),
  /** Avatar de la biblioteca para que Geeper lo ponga en las escenas que más ganan con él. */
  avatar: z.string().regex(/^[a-z0-9-]+$/).optional(),
  /** Cuánto se trabaja cada escena (estilos-generacion.ts); sin él, «Rápido». */
  estilo: EstiloGeneracion.optional(),
  /** Con avatar: de la cintura para arriba o de cuerpo entero. */
  cuerpo: CuerpoAvatar.optional(),
  /** El setup del preset personalizado (modelo, cámara, acabado); sin él, el del preset. */
  setup: SetupVideo.optional(),
  /** Otra voz que la del estilo (de estudio o de la biblioteca): dice el guion completo. */
  voz: VozPedida.optional(),
  /** Lo guardado que sale en todas las escenas, y parar en los dibujos: sólo al crear un video, no varios. */
  elementos: IdsElementos.optional(),
  revisar: z.boolean().optional(),
  /** «Uso los datos de tu negocio»: marcada salvo que la persona la quite. */
  usarDatos: z.boolean().default(true),
});

export async function POST(req: Request) {
  return manejar(async () => {
    const d = Pedido.parse(await req.json());
    const temas = d.temas.split("\n").map((t) => t.trim()).filter(Boolean);
    // El negocio del estilo elegido, no el que esté en uso cuando el worker llegue al guion.
    const datosNegocio = d.usarDatos && !d.mptTaskId?.trim() ? contextoNegocio(await negocioDeEstilo(d.plantilla), "guion") : null;
    if (d.filas && !d.mptTaskId?.trim()) {
      const limpias = d.filas.map((f) => ({ tema: f.tema, titulo: f.titulo || undefined, guion: f.guion || undefined, cta: f.cta || undefined }));
      if (limpias.length === 1) {
        const f = limpias[0]!;
        return json({ proyectos: [await crearProyecto({ tema: f.tema, nombre: f.titulo, guion: f.guion, cta: f.cta, formato: d.formato, plantilla: d.plantilla, avatar: d.avatar, estilo: d.estilo, cuerpo: d.cuerpo, setup: d.estilo ? d.setup : undefined, datosNegocio, voz: d.voz, elementos: d.elementos, revisar: d.revisar })] }, 201);
      }
      const r = await crearLote(limpias, d.formato, d.plantilla, d.nombreLote, d.avatar, d.estilo, d.cuerpo, d.estilo ? d.setup : undefined, datosNegocio, d.voz);
      return json({ lote: r.lote, proyectos: r.proyectos }, 201);
    }
    if (d.mptTaskId?.trim()) {
      const p = await importarTareaMpt(d.mptTaskId.trim(), { tema: temas[0]!, formato: d.formato, plantilla: d.plantilla }, d.rehacerVoz);
      return json({ proyectos: [p] }, 201);
    }
    if (temas.length === 1) return json({ proyectos: [await crearProyecto({ tema: temas[0]!, formato: d.formato, plantilla: d.plantilla, avatar: d.avatar, estilo: d.estilo, cuerpo: d.cuerpo, setup: d.estilo ? d.setup : undefined, datosNegocio, voz: d.voz, elementos: d.elementos, revisar: d.revisar })] }, 201);
    const r = await crearLote(temas, d.formato, d.plantilla, d.nombreLote, d.avatar, d.estilo, d.cuerpo, d.estilo ? d.setup : undefined, datosNegocio, d.voz);
    return json({ lote: r.lote, proyectos: r.proyectos }, 201);
  });
}
