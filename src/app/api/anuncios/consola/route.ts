import { json, manejar } from "@/lib/http";
import { configuracionConsola, enviarAhora, leerEstado } from "@/servicios/consola-dimerso/enviar";

export const dynamic = "force-dynamic";

/** Si la consola Dimerso está configurada y cómo salió el último envío. Nunca devuelve la configuración. */
export async function GET() {
  return manejar(async () => {
    const configurada = configuracionConsola() !== null;
    return json({ configurada, ultimo: configurada ? await leerEstado() : null });
  });
}

/** «Enviar a la consola»: manda el resumen ya (sin esperar al próximo guardado). */
export async function POST() {
  return manejar(async () => {
    if (!configuracionConsola()) return json({ configurada: false, ultimo: null });
    return json({ configurada: true, ultimo: await enviarAhora() });
  });
}
