import { json, manejar } from "@/lib/http";
import { pedidoDeEstaPc } from "@/lib/solo-pc";
import { pedirAShady } from "@/servicios/shady/cliente";
import { adaptarDesdeRepo, leerWeb } from "@/servicios/webs/disco";
import { PedidoRepo } from "@/lib/webs/contenido-repo";
import { investigar, redactar } from "@/servicios/webs/repositorio";
import { iniciarWeb } from "@/servicios/webs/tareas";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  if (!pedidoDeEstaPc(req)) return json({ error: "Elige el repositorio desde esta PC." }, 403);
  return manejar(async () => {
    const pedido = PedidoRepo.parse(await req.json());
    await leerWeb(pedido.baseId);
    return json(iniciarWeb(pedido.nombre, "editor", async (propietario, avance) => {
      avance({ etapa: "analizar" });
      const respuesta = await pedirAShady("/repos", { method: "GET" });
      if (!respuesta.ok) throw new Error("No pude consultar los repositorios de ShadyAI.");
      const { activos } = await respuesta.json() as { activos: { nombre: string; ruta: string }[] };
      const repo = activos.find(r => r.nombre === pedido.repo);
      if (!repo) throw new Error("El repositorio ya no está activo en ShadyAI.");
      const informe = await investigar(repo.ruta).catch(() => {
        throw new Error("No pude leer el repositorio. Comprueba que tenga un commit con documentación o pantallas.");
      });
      avance({ etapa: "redactar" });
      const { datos, ia } = await redactar(pedido, informe);
      const fuentes = [...new Set(datos.funciones.map(f => informe.fuentes[f.fuente]!.archivo))];
      avance({ etapa: "montar", resumen: { repo: pedido.repo, commit: informe.commit.slice(0, 8), ia, fuentes } });
      return adaptarDesdeRepo(pedido, datos, propietario);
    }), 202);
  });
}
