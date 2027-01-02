/**
 * El viaje entero de un pedido con archivo, con GitHub y kev de mentira: la app lo manda, el relevo lo deja
 * en el buzón, el triaje lo aparta para revisar, `publicar` crea la idea pública con su plan, el dueño la
 * aprueba, el agente la deja lista, `cerrarVersion` la cierra y la app de la persona ve «hecha» con la versión.
 */
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { manejar, memoriaNueva } from "../buzon/src/manejar.js";
import { cerrarVersion } from "../scripts/opiniones/cerrar-version";
import { almacenEnMemoria, ENTORNO_FALSO, githubFalso, type IssueFalso } from "../scripts/opiniones/github-falso";
import { leerMensaje, problemasPublicos, publicar, resumenMd, triar, type Gh, type Kev, type Mensaje, type Propuesta, type RespuestaKev } from "../scripts/opiniones/triaje";
import { leerCola, TAPADO } from "@/lib/opiniones";
import { armarOpinion, enviar, sincronizarEstados, type DepsEnvio } from "@/lib/opiniones-envio";

const INSTALACION = "3f2b8c1e-9a4d-4e6f-8b1a-2c3d4e5f6a7b";
const AHORA = Date.parse("2026-12-14T12:00:00Z");
const BUZON = ENTORNO_FALSO.BUZON_REPO;
const PUBLICO = "falso/geeper";

const kev: Kev = {
  async decidir(_texto, preguntas): Promise<Record<string, RespuestaKev>> {
    if ("igual" in preguntas) return { igual: { choice: "ninguna", confidence: 0.9 } };
    return { clase: { choice: "idea", confidence: 0.9 }, area: { choice: "subtitulos", confidence: 0.9 }, gravedad: { choice: "molesta", confidence: 0.9 } };
  },
};

async function montar(publicos: IssueFalso[] = []) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "geeper-flujo-"));
  const buzon = almacenEnMemoria();
  const publico = almacenEnMemoria(publicos);
  const ghBuzon = githubFalso(buzon, () => AHORA);
  const ghPublico = githubFalso(publico, () => AHORA);
  const memoria = memoriaNueva();
  const relevo = (async (url: RequestInfo | URL, init?: RequestInit) => manejar(new Request(String(url), init), { fetch: ghBuzon.fetch, env: ENTORNO_FALSO, ahora: () => AHORA, memoria })) as typeof fetch;
  const app: DepsEnvio = { fetch: relevo, env: {}, ahora: () => AHORA, archivo: path.join(dir, "opiniones.json") };
  const gh: Gh = {
    async pedir(metodo, ruta, cuerpo) {
      const repo = /^\/repos\/([^/]+\/[^/]+)\//.exec(ruta)![1];
      const destino = repo === BUZON ? ghBuzon : repo === PUBLICO ? ghPublico : null;
      if (!destino) throw new Error(`repo desconocido: ${repo}`);
      return (await destino.fetch(`https://api.github.com${ruta}`, { method: metodo, ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }) })).json();
    },
  };
  return { buzon, publico, app, gh, repos: { buzon: BUZON, publico: PUBLICO } };
}

const PLAN = `Poder elegir el color de los subtítulos desde el estilo del proyecto.

## Plan de implementación
- **Qué se pide:** un selector de color para los subtítulos, guardado en el proyecto.
- **Pasos:**
  1. Sumar el color al esquema en src/lib/esquema.ts (sólo agregar, opcional).
  2. Mostrar el selector en src/components/estilo.tsx.
  3. Usarlo al compilar en src/lib/compilador.ts.
- **Pruebas:** una en tests/compilador.test.ts y revisar el selector en el teléfono.
- **Fuera del plan:** nada.
- **Para decidir:** si el color va también en los textos en pantalla.
`;

describe("de «Cuéntanos» a la versión publicada", () => {
  it("un pedido con archivo llega a idea pública con plan y vuelve a la app como «hecha»", async () => {
    const m = await montar();

    // 1. La app: el archivo sale limpio, con las rutas del código intactas.
    const adjunto = "# Colores\n\nTocar src/lib/compilador.ts y src/components/estilo.tsx.\nMi prueba está en /home/ana/Videos/boda.mp4.";
    const opinion = await armarOpinion({ tipo: "idea", texto: "Quiero subtítulos de colores", adjunto: { formato: "md", texto: adjunto } }, { instalacion: INSTALACION }, { version: async () => "0.1.0", ocultar: [] });
    expect(opinion.adjunto!.texto).toContain("src/lib/compilador.ts y src/components/estilo.tsx");
    expect(opinion.adjunto!.texto).toContain(`está en ${TAPADO}`);
    const enviado = await enviar(opinion, m.app);
    expect(enviado.estado).toBe("recibida");

    // 2. El triaje: con archivo no se junta solo; queda para revisar, marcado, y primero en el resumen.
    const r = await triar({ ...m.repos, ensayo: false, gh: m.gh, kev, ahora: () => new Date(AHORA) });
    const [issue] = m.buzon.leer();
    expect(issue!.labels).toEqual(expect.arrayContaining(["para-revisar", "con-archivo", "area:subtitulos"]));
    expect(resumenMd(r, { buzon: BUZON, ensayo: false, cuando: new Date(AHORA) })).toContain("📎 con archivo: armar el plan");
    expect(leerMensaje(issue!).adjunto).toContain("src/components/estilo.tsx");

    // 3. /opiniones revisar, con el «sí» del dueño: sin plan o con datos de la persona, no se publica.
    const propuesta: Omit<Propuesta, "cuerpo"> = { titulo: "Subtítulos de colores", tipo: "idea", area: "subtitulos", mensajes: [issue!.number] };
    await expect(publicar({ ...m.repos, gh: m.gh, ensayo: false }, { ...propuesta, cuerpo: "Colores para los subtítulos." })).rejects.toThrow(/Plan de implementación/);
    await expect(publicar({ ...m.repos, gh: m.gh, ensayo: false }, { ...propuesta, cuerpo: `${PLAN}\nLo pidió ana@ejemplo.com` })).rejects.toThrow(/correo/);
    const acciones = await publicar({ ...m.repos, gh: m.gh, ensayo: false }, { ...propuesta, cuerpo: PLAN });
    const [idea] = m.publico.leer();
    expect(acciones[0]).toEqual({ repo: "publico", numero: idea!.number, que: "creado: Subtítulos de colores" });
    expect(idea!.labels).toEqual(["idea", "area:subtitulos"]);
    expect(idea!.body).toContain("## Plan de implementación");
    expect(idea!.body).toContain("**Lo pidieron 1 persona**");
    expect(m.buzon.leer()[0]!.labels).toEqual(expect.arrayContaining(["estado:en-lista", `publico:${idea!.number}`]));

    // La app ya lo ve «en la lista».
    await sincronizarEstados(m.app, true);
    expect((await leerCola(m.app.archivo)).mensajes[0]!.estado).toBe("en-lista");

    // 4. El dueño aprueba; /opiniones hacer commitea con «Refs #N» y lo deja listo para la versión.
    await m.gh.pedir("PATCH", `/repos/${PUBLICO}/issues/${idea!.number}`, { labels: [...idea!.labels, "aprobada", "lista-para-version"] });

    // 5. Publicar la versión: se cierra la idea y el mensaje pasa a «hecha» con la versión.
    await cerrarVersion({ gh: m.gh, ...m.repos, version: "0.1.200", numeros: [idea!.number], ensayo: false });
    expect(m.publico.leer()[0]!.state).toBe("closed");

    // 6. La app de la persona: «Lo que pediste ya está en la versión 0.1.200».
    await sincronizarEstados(m.app, true);
    const final = (await leerCola(m.app.archivo)).mensajes[0]!;
    expect(final.estado).toBe("hecha");
    expect(final.version).toBe("0.1.200");
  });

  it("un pedido con archivo parecido a una idea que ya existe le pone el plan a esa idea", async () => {
    const m = await montar([{ number: 7, title: "Subtítulos de colores", body: "Colores.\n\n**Lo pidieron 2 personas** desde Geeper.\n<!-- geeper:personas=2 -->", labels: ["idea", "area:subtitulos"], state: "open", created_at: "2026-12-01T00:00:00Z" }]);
    const kevIgual: Kev = { decidir: async (t, p) => ("igual" in p ? { igual: { choice: "n7", confidence: 0.95 } } : kev.decidir(t, p)) };
    await enviar(await armarOpinion({ tipo: "idea", texto: "Colores en los subtítulos", adjunto: { formato: "md", texto: "# Colores\n1. Selector" } }, { instalacion: INSTALACION }, { version: async () => "0.1.0", ocultar: [] }), m.app);
    const r = await triar({ ...m.repos, ensayo: false, gh: m.gh, kev: kevIgual, ahora: () => new Date(AHORA) });
    expect(r.juntados).toBe(0);
    expect(r.espera[0]).toMatchObject({ archivo: true, parecido: 7 });
    await publicar({ ...m.repos, gh: m.gh, ensayo: false }, { titulo: "", tipo: "idea", area: "subtitulos", mensajes: [m.buzon.leer()[0]!.number], en: 7, cuerpo: PLAN });
    const body = m.publico.leer()[0]!.body;
    expect(body.startsWith("Colores.\n\n## Plan de implementación")).toBe(true);
    expect(body).toMatch(/\*\*Lo pidieron \d+ personas?\*\*/);
  });

  it("no deja pasar frases copiadas del mensaje", () => {
    const frase = "Quiero que los subtítulos cambien de color cuando habla otra persona en el video";
    const m: Mensaje = { texto: frase, adjunto: "", numero: 1, tipo: "idea", huella: "", etiquetas: [], cuerpo: "", estado: "open", creado: "" };
    expect(problemasPublicos("Colores por persona", `Pide: ${frase}.`, [m])).toContain("Copia una frase de un mensaje: escríbelo con tus palabras.");
    expect(problemasPublicos("Colores por persona", "Un color por cada persona que habla.", [m])).toEqual([]);
  });
});
