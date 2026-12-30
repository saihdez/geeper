import { z } from "zod";
import { contextoIdioma } from "@/lib/catalogos-idioma";
import { json, jsonError, manejar } from "@/lib/http";
import { modeloElegido } from "@/servicios/modelos-ia";
import { abrirConControl, appConChat, carpetaProgramas, estaAbierto, type EventoPrograma, pedirAlPrograma, marcasDe, ordenarDirecto, quitarMarcas, relevoPrograma, responderPermiso, rutaClaude, usarPantalla, vistaAbierta } from "@/servicios/programa-chat";
import { anotar, anotarPedido, leerRecuerdo, olvidar } from "@/lib/programa-notas";
import { type Modo, modoDe, notaDe, ordenDirecta } from "@/lib/programa-ordenes";
import { esSinUso } from "@/servicios/sin-uso";
import { rutaCodex } from "@/servicios/chatgpt-texto";

export const dynamic = "force-dynamic";

const Pedido = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("instalar") }).strict(),
  z.object({ accion: z.literal("abrir"), donde: z.enum(["dentro", "ventana"]).default("dentro") }).strict(),
  z.object({ accion: z.literal("pedir"), texto: z.string().min(1).max(4000), sesion: z.string().uuid(), nueva: z.boolean(), antes: z.enum(["hacer", "ensenar"]).default("hacer"), modo: z.enum(["hacer", "ensenar"]).optional(), voz: z.boolean().default(false) }).strict(),
  z.object({ accion: z.literal("permiso"), si: z.boolean() }).strict(),
  z.object({ accion: z.literal("olvidar"), nota: z.string().max(200) }).strict(),
  z.object({ accion: z.literal("quitar-marcas") }).strict(),
]);

type Ctx = { params: Promise<{ app: string }> };

const NDJSON = { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" };
/** `directo`: ya quedó, sin llamar a la IA. */
const enLineas = (e: { tipo: "directo"; hecho: "anotado" | "listo" | "sin-cambio" }) => new Response(`${JSON.stringify(e)}\n`, { headers: NDJSON });

/** Cómo está el programa: instalado, abierto, y si hay con qué conversar. */
export async function GET(req: Request, ctx: Ctx) {
  return manejar(async () => {
    const a = appConChat((await ctx.params).app);
    if (!a) return await jsonError("Ese programa no admite el asistente", 404);
    // Se pide seguido mientras hay algo señalado: sin volver a preguntarle la versión al programa.
    if (new URL(req.url).searchParams.has("marcas")) return json({ marcas: marcasDe(a.app) });
    return json({
      ...leerRecuerdo(a.app),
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
    if (d.accion === "olvidar") return json((olvidar(a.app, d.nota), { ok: true }));
    if (d.accion === "quitar-marcas") return json((quitarMarcas(a.app), { ok: true }));
    const { frase } = await contextoIdioma();
    // Lo que no necesita IA: recordar algo o una sola tecla. No empieza ni sigue ninguna conversación.
    const nota = notaDe(d.texto);
    if (nota) {
      anotar(a.app, nota);
      return enLineas({ tipo: "directo", hecho: "anotado" });
    }
    const orden = ordenDirecta(d.texto);
    const cambio = orden ? await ordenarDirecto(a.app, orden) : undefined;
    if (cambio !== undefined) return enLineas({ tipo: "directo", hecho: cambio ? "listo" : "sin-cambio" });
    const modo = d.modo ?? modoDe(d.texto, d.antes);
    if (!d.modo) anotarPedido(a.app, d.texto);
    const modelo = await modeloElegido("programa-chat");
    const corte = new AbortController();
    req.signal.addEventListener("abort", () => corte.abort());
    const flujo = new ReadableStream<Uint8Array>({
      async start(c) {
        let cerrado = false;
        const enviar = (e: EventoPrograma | { tipo: "modo"; modo: Modo }) => {
          if (!cerrado) c.enqueue(new TextEncoder().encode(`${JSON.stringify(e)}\n`));
        };
        const terminar = () => {
          if (!cerrado) c.close();
          cerrado = true;
        };
        corte.signal.addEventListener("abort", () => (cerrado = true));
        enviar({ tipo: "modo", modo });
        const intentar = async (modelo: string, relevo: string | null): Promise<void> => {
          // Un modelo de esta PC puede esperar la tarjeta y tarda en cargar: mientras, se cuenta qué pasa.
          const { proceso: p, leer, alFallar } = await pedirAlPrograma(a, { texto: d.texto, sesion: d.sesion, nueva: d.nueva, modelo, ensena: modo === "ensenar", voz: d.voz, notas: leerRecuerdo(a.app).notas }, { signal: corte.signal, aviso: (t) => enviar({ tipo: "herramienta", texto: frase(t) }) });
          let resto = "";
          let errores = "";
          let empezo = false;
          let sinUso = false;
          let dicho = "";
          const recibir = (e: EventoPrograma) => {
            // Sin uso y sin haber hecho nada: el error no se muestra, porque sigue la otra IA.
            if ("texto" in e && relevo && !empezo && esSinUso(e.texto)) return void (sinUso = true);
            if (sinUso) return;
            if (e.tipo !== "error") empezo = true;
            else if (e.texto === dicho) return;
            else dicho = e.texto;
            enviar(e);
          };
          const mandar = (lineas: string[]) => lineas.forEach((l) => leer(l).forEach(recibir));
          const manos = usarPantalla(a.app, recibir, modo === "ensenar");
          const parar = () => {
            manos.detener();
            p.kill();
          };
          corte.signal.addEventListener("abort", parar);
          if (corte.signal.aborted) parar();
          p.stdout!.on("data", (b: Buffer) => {
            resto += b.toString("utf8");
            const lineas = resto.split("\n");
            resto = lineas.pop() ?? "";
            mandar(lineas);
          });
          p.stderr!.on("data", (b: Buffer) => (errores = (errores + b.toString("utf8")).slice(-1000)));
          const codigo = await new Promise<number | null>((ok) => p.on("close", ok));
          corte.signal.removeEventListener("abort", parar);
          mandar(resto ? [resto] : []);
          const { sinComprobar } = manos.detener();
          if (corte.signal.aborted) return;
          if (sinUso && relevo) {
            enviar({ tipo: "herramienta", texto: frase(relevo === "auto" ? "ChatGPT se quedó sin uso por ahora. Sigo con Claude." : "Claude se quedó sin uso por ahora. Sigo con ChatGPT.") });
            return intentar(relevo, null);
          }
          if (sinComprobar) enviar({ tipo: "aviso", texto: frase("No comprobó cómo quedó: revísalo en el programa.") });
          // Si ya dijo qué pasó, «revisa tu sesión» sólo confunde.
          if (codigo !== 0 && !dicho) enviar({ tipo: "error", texto: errores.trim().split("\n").slice(-2).join(" ") || frase(alFallar) });
        };
        await intentar(modelo, relevoPrograma(modelo))
          .catch((e: unknown) => enviar({ tipo: "error", texto: frase(e instanceof Error ? e.message : String(e)) }));
        terminar();
      },
      cancel() {
        corte.abort();
      },
    });
    return new Response(flujo, { headers: NDJSON });
  });
}
