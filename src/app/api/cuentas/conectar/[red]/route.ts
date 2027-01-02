import { enIdioma } from "@/lib/http";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { appDe } from "@/servicios/redes/config";
import { leerNegocios } from "@/lib/perfil-disco";
import { cargarAppsPuente } from "@/servicios/redes/puente";
import { componerState, desafioDe } from "@/servicios/redes/puente-servidor";
import { esIdRed, obtenerRed } from "@/servicios/redes/index";
import { privadosBloquean } from "@/servicios/redes/privados";
import { challenge, COOKIE_OAUTH, DURACION_OAUTH_MS, nuevoEstado, nuevoVerifier, sellar } from "@/servicios/redes/oauth";
import { verificarSalida } from "@/servicios/redes/salida";
import { tapar } from "@/servicios/redes/secretos";

export const dynamic = "force-dynamic";

/** A /cuentas con el error. Dirección relativa, como en la vuelta (ESC-02: `req.url` dice localhost). */
function volver(error: string) {
  const q = new URLSearchParams({ error: tapar(error).slice(0, 500) });
  return new NextResponse(null, { status: 302, headers: { Location: `/cuentas?${q}` } });
}

/** localhost o 127.0.0.1 con su puerto, tal como llegó el pedido; cualquier otro host, null. */
function hostLocal(host: string | null): { host: "localhost" | "127.0.0.1"; puerto: number } | null {
  const m = /^(localhost|127\.0\.0\.1):(\d{2,5})$/.exec(host ?? "");
  const puerto = Number(m?.[2]);
  return m && puerto >= 1024 && puerto <= 65535 ? { host: m[1] as "localhost" | "127.0.0.1", puerto } : null;
}

/**
 * Arranca el OAuth: guarda state y code_verifier en una cookie firmada y manda a la pantalla oficial
 * de la red. `?cuenta=ID` reconecta una cuenta existente (la red igual pide elegir cuenta).
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ red: string }> }) {
  const { red: idRed } = await ctx.params;
  try {
    if (!esIdRed(idRed)) return volver(`Red desconocida: ${idRed}`);
    const red = obtenerRed(idRed);
    if (privadosBloquean()) return volver("Tus datos de acceso no están protegidos. Pulsa «Protegerlos ahora» en esta página y vuelve a intentarlo.");
    await cargarAppsPuente();
    let app: ReturnType<typeof appDe>;
    try {
      app = appDe(idRed);
    } catch {
      return volver(`Todavía no se puede conectar ${red.nombre}: la conexión de Geeper con esa red no está lista. Si tienes tu propia app, cárgala en «Apps de las redes».`);
    }
    const vpn = await verificarSalida();
    if (!vpn.ok) return volver(await enIdioma(`No se conecta con el VPN en este estado: ${await enIdioma(vpn.detalle)}`));

    const cuentaId = req.nextUrl.searchParams.get("cuenta") || undefined;
    if (cuentaId) {
      const c = await db.cuenta.findUnique({ where: { id: cuentaId }, select: { red: true } });
      if (!c || c.red !== idRed) return volver("La cuenta a reconectar no existe o es de otra red");
    }

    // «Conectar para <negocio>»: las cuentas nuevas quedan en ese negocio (al reconectar no se toca).
    const negocio = req.nextUrl.searchParams.get("negocio") || undefined;
    if (negocio && !leerNegocios().negocios.some((n) => n.id === negocio)) return volver("Ese negocio ya no existe: elige otro en Cuentas.");

    const estado = nuevoEstado(idRed, cuentaId);
    if (negocio && !cuentaId) estado.negocio = negocio;
    if (app.modo === "puente") {
      // La red vuelve al puente y el puente rebota aquí: al mismo host y puerto por los que se entró (la cookie vive ahí).
      const local = hostLocal(req.headers.get("host"));
      if (!local) return volver("Conecta las redes desde Geeper en esta PC (no desde otro equipo ni desde la web).");
      estado.llave = nuevoVerifier();
      estado.state = componerState({ ...local, aleatorio: estado.state, desafio: desafioDe(estado.llave) });
    }
    const destino = red.urlConexion(estado.state, red.pkce ? challenge(estado.verifier, red.formatoChallenge) : "");
    const res = NextResponse.redirect(destino, 302);
    res.cookies.set(COOKIE_OAUTH, sellar(estado), {
      httpOnly: true,
      sameSite: "lax",
      path: "/api/cuentas",
      maxAge: Math.round(DURACION_OAUTH_MS / 1000),
      secure: req.nextUrl.protocol === "https:",
    });
    return res;
  } catch (e) {
    return volver(e instanceof Error ? e.message : String(e));
  }
}
