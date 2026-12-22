import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { disponible, urlCallback } from "@/lib/redes/config";
import { aprobadaPorPuente, cargarAppsPuente } from "@/lib/redes/puente";
import { negociosPorCuenta } from "@/lib/marketing/disco";
import { leerNegocios } from "@/lib/perfil-disco";
import { cuentaPublica } from "@/lib/redes/cuentas";
import { obtenerRed } from "@/lib/redes/index";
import { opcionesDeCuentas } from "@/lib/redes/opciones-cuenta";
import { privadosBloquean } from "@/lib/redes/privados";
import { leerAjustes, verificarSinMedir } from "@/lib/redes/salida";
import { REDES_IDS } from "@/lib/redes/tipos";

export const dynamic = "force-dynamic";

/** Cuentas conectadas (sin tokens), redes disponibles, ajustes de VPN y su estado. */
export async function GET() {
  return manejar(async () => {
    const filas = await db.cuenta.findMany({
      orderBy: [{ red: "asc" }, { creado: "asc" }],
      include: {
        publicaciones: {
          orderBy: { creado: "desc" },
          take: 3,
          select: { id: true, estado: true, titulo: true, urlExterna: true, creado: true, trabajoId: true, idExterno: true },
        },
      },
    });
    // Cada cuenta con sus negocios: una empresa publica en sus cuentas (Mi negocio → Marketing).
    const deCuenta = negociosPorCuenta();
    const opciones = await opcionesDeCuentas(filas.map((c) => c.id));
    const cuentas = filas.map((c) => ({ ...cuentaPublica(c), publicaciones: c.publicaciones, negocios: deCuenta.get(c.id) ?? [], publicar: opciones.get(c.id)! }));
    const lista = leerNegocios();
    const negocios = lista.negocios.map((n) => ({ id: n.id, nombre: n.nombre }));
    // Los id de las apps de Dimerso (puente.ts): se piden al puente como mucho cada 10 min (5 sin internet).
    await cargarAppsPuente();
    const redes = REDES_IDS.map((id) => {
      const r = obtenerRed(id);
      const modo = disponible(id);
      return { id, nombre: r.nombre, configurada: modo !== null, modo, enPrueba: modo === "puente" && !aprobadaPorPuente(id), formatos: r.formatos, privacidades: r.privacidades, programar: r.programar, callback: urlCallback(id) };
    });
    // WEB-09: Cuentas y el panel de publicar piden esto cada 30–60 s; se pinta la última medida, sin
    // salir a internet. Se mide en «Medir ahora» (/api/red), al conectar una cuenta y al publicar.
    const [ajustes, vpn] = await Promise.all([leerAjustes(), verificarSinMedir()]);
    // Con archivos secretos sin proteger, «configurada» da false: la UI explica el motivo real.
    return json({ cuentas, redes, ajustes, vpn, privadosBloquean: privadosBloquean(), negocios, negocioActivo: lista.activo });
  });
}
