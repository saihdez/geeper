import { z } from "zod";
import { contextoIdioma } from "@/lib/catalogos-idioma";
import { json, jsonError, manejar } from "@/lib/http";
import { modeloElegido } from "@/servicios/modelos-ia";
import { abrirConControl, appConChat, carpetaProgramas, estaAbierto, type EventoPrograma, pedirAlPrograma, responderPermiso, rutaClaude, usarPantalla, vistaAbierta } from "@/servicios/programa-chat";
import { rutaCodex } from "@/servicios/chatgpt-texto";

export const dynamic = "force-dynamic";

const Pedido = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("instalar") }).strict(),
  z.object({ accion: z.literal("abrir"), donde: z.enum(["dentro", "ventana"]).default("dentro") }).strict(),
  z.object({ accion: z.literal("pedir"), texto: z.string().min(1).max(4000), sesion: z.string().uuid(), nueva: z.boolean() }).strict(),
  z.object({ accion: z.literal("permiso"), si: z.boolean() }).strict(),
]);

type Ctx = { params: Promise<{ app: string }> };

/** Cómo está el programa: instalado, abierto, y si hay con qué conversar. */
export async function GET(_req: Request, ctx: Ctx) {
  return manejar(async () => {
    const a = appConChat((await ctx.params).app);
    if (!a) return await jsonError("Ese programa no admite el asistente", 404);
    return json({
      nombre: a.nombre,
      instalada: await a.version(),
      instalacion: a.instalacion(),
      abierto: estaAbierto(a.app),
      vista: vistaAbierta(a.app),
      claude: rutaClaude() !== null || rutaCodex() !== null,
      carpeta: carpetaProgramas(),
    });
  });
}

/** Instala, abre el programa con control, o le pide algo (responde una línea JSON por paso). */
export async function POST(req: Request, ctx: Ctx) {
  return manejar(async () => {
    const a = appConChat((await ctx.params).app);
    if (!a) return await jsonError("Ese programa no admite el asistente", 404);
    const d = Pedido.parse(await req.json());
    if (d.accion === "instalar") return json(a.instalar(), 202);
    if (d.accion === "abrir") {
      await abrirConControl(a, d.donde);
      return json({ ok: true });
    }
    if (d.accion === "permiso") return json({ ok: responderPermiso(a.app, d.si) });
    const { frase } = await contextoIdioma();
    const modelo = await modeloElegido("programa-chat");
    const corte = new AbortController();
    req.signal.addEventListener("abort", () => corte.abort());
    const flujo = new ReadableStream<Uint8Array>({
      async start(c) {
        let resto = "";
        let errores = "";
        let cerrado = false;
        const enviar = (e: EventoPrograma) => {
          if (!cerrado) c.enqueue(new TextEncoder().encode(`${JSON.stringify(e)}\n`));
        };
        const terminar = () => {
          if (!cerrado) c.close();
          cerrado = true;
        };
        corte.signal.addEventListener("abort", () => (cerrado = true));
        // Un modelo de esta PC puede esperar la tarjeta y tarda en cargar: mientras, se cuenta qué pasa.
        const en = await pedirAlPrograma(a, { texto: d.texto, sesion: d.sesion, nueva: d.nueva, modelo }, { signal: corte.signal, aviso: (t) => enviar({ tipo: "herramienta", texto: frase(t) }) })
          .catch((e: unknown) => {
            enviar({ tipo: "error", texto: frase(e instanceof Error ? e.message : String(e)) });
            terminar();
          });
        if (!en) return;
        const { proceso: p, leer, alFallar } = en;
        const mandar = (lineas: string[]) => lineas.forEach((l) => leer(l).forEach(enviar));
        const manos = usarPantalla(a.app, enviar);
        p.stdout!.on("data", (b: Buffer) => {
          resto += b.toString("utf8");
          const lineas = resto.split("\n");
          resto = lineas.pop() ?? "";
          mandar(lineas);
        });
        p.stderr!.on("data", (b: Buffer) => (errores = (errores + b.toString("utf8")).slice(-1000)));
        p.on("close", (codigo) => {
          mandar(resto ? [resto] : []);
          if (manos.detener().sinComprobar) enviar({ tipo: "aviso", texto: frase("No comprobó cómo quedó: revísalo en el programa.") });
          if (codigo !== 0) {
            const texto = errores.trim().split("\n").slice(-2).join(" ") || frase(alFallar);
            enviar({ tipo: "error", texto });
          }
          terminar();
        });
        const parar = () => {
          manos.detener();
          p.kill();
        };
        corte.signal.addEventListener("abort", parar);
        if (corte.signal.aborted) parar();
      },
      cancel() {
        corte.abort();
      },
    });
    return new Response(flujo, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
  });
}
