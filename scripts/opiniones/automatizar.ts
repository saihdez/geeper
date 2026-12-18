import { createHash } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { abrirTablero, type Notificar } from "./tablero";
import { ghReal } from "./gh";
import { cerrarVersion } from "./cerrar-version";
import { ErrorDeEntrega, implementar, versionPublicada } from "./entrega";
import { planLocal } from "./plan-local";
import { enlazar, etiquetasCon, leerMensaje, problemasPublicos, triar, type Gh, type Mensaje } from "./triaje";

const buzon = "saihdez/geeper-buzon";
const publico = "saihdez/geeper";
const dueno = 106780190;
const privado = "/repos/" + buzon + "/issues";
const general = "/repos/" + publico + "/issues";
type Issue = Parameters<typeof leerMensaje>[0] & { user: { id: number } };
type Comentario = { id: number; user: { id: number }; body: string; created_at: string; updated_at: string };
type Plan = ReturnType<typeof planLocal>;
type Trabajo = {
  plan: Plan;
  abierto: boolean;
  aviso?: number;
  avisoBuzon?: number;
  numero?: number;
  sha?: string;
  inicio?: number;
};

export function clave(n: number, p: Plan) {
  return createHash("sha256")
    .update(JSON.stringify([n, p]))
    .digest("hex")
    .slice(0, 16);
}

type Hilo = { comentarios: Comentario[]; aviso: number; texto: string };

// Cada hilo tiene su propio aviso. Nunca se hereda una orden anterior al plan.
// Los ID de comentarios de GitHub permiten desempatar dos órdenes del mismo segundo.
export function aprobado(hilos: Hilo[]) {
  let ultima: Comentario | undefined;
  for (const { comentarios, aviso, texto } of hilos) {
    const propuesta = comentarios.find((c) => c.id === aviso && c.user.id === dueno && c.body === texto);
    if (!propuesta) return false;
    for (const c of comentarios) {
      if (c.id <= aviso || c.user.id !== dueno || c.created_at < propuesta.updated_at || c.updated_at !== c.created_at) continue;
      if (!["/aprobar", "/cancelar"].includes(c.body.trim())) continue;
      if (!ultima || c.created_at > ultima.created_at || (c.created_at === ultima.created_at && c.id > ultima.id)) ultima = c;
    }
  }
  return ultima?.body.trim() === "/aprobar";
}

async function paginas<T>(gh: Gh, ruta: string) {
  const lista: T[] = [];
  for (let i = 1; ; i++) {
    const lote = (await gh.pedir("GET", ruta + (ruta.includes("?") ? "&" : "?") + "per_page=100&page=" + i)) as T[];
    lista.push(...lote);
    if (lote.length < 100) return lista;
  }
}

export async function procesar(gh: Gh, m: Mensaje, t: Trabajo, guardar: () => void, ejecutar = implementar, notificar?: Notificar, soloCola = false) {
  const p = t.plan;
  const codigo = clave(m.numero, p);
  const ruta = privado + "/" + m.numero;
  const opciones = { buzon, publico, gh, ensayo: false };
  const marca = "<!-- geeper:plan=" + codigo + " -->";
  const cuerpo = p.cuerpo + "\n\n" + marca;
  const anterior = p.cuerpo + "\n\nReferencia de plan " + codigo;
  if (problemasPublicos(p.titulo, p.cuerpo, [m]).length) throw Error("Texto privado");

  function esPlanDelDueno(idea: Issue) {
    return idea.state === "open" && idea.user.id === dueno && !idea.pull_request && idea.title === p.titulo;
  }

  const publicar = async () => {
    if (!t.numero) {
      const anteriores = await paginas<Issue>(gh, general + "?state=all&creator=saihdez&since=" + encodeURIComponent(m.creado));
      const existe = anteriores.find(
        (i) => !i.pull_request && i.user.id === dueno && (i.body?.includes(marca) || i.body?.startsWith(anterior)),
      );
      const idea =
        existe ??
        ((await gh.pedir("POST", general, { title: p.titulo, body: cuerpo, labels: [p.tipo, "area:" + p.area] })) as Issue);
      if (idea.state !== "open" || !Number.isSafeInteger(idea.number)) throw Error("Issue inválido");
      t.numero = idea.number;
      guardar();
    }
    if (!m.etiquetas.includes("publico:" + t.numero)) await enlazar(opciones, t.numero, [m.numero]);
  };
  async function confirmarPublicacion(sha: string) {
    notificar?.(t.numero!, p.titulo, { fase: "publicacion", paso: "confirmar", sha: t.sha });
    const version = await versionPublicada(gh, sha);
    if (!version) {
      if (Date.now() - (t.inicio ?? 0) > 6 * 3600000) throw Error("Falta confirmación de publicación");
      return;
    }
    await gh.pedir("POST", general + "/" + t.numero + "/labels", { labels: ["lista-para-version"] });
    const acciones = await cerrarVersion({ ...opciones, numeros: [t.numero!], version });
    if (acciones.some(a => a.repo === "publico")) notificar?.(t.numero!, p.titulo, { fase: "cerrada", version, sha: t.sha });
  }
  if (t.sha) return confirmarPublicacion(t.sha);
  if (t.abierto && (!t.numero || !m.etiquetas.includes("publico:" + t.numero))) await publicar();
  const instrucciones =
    "Comenta `/aprobar` en una línea para autorizar este plan, las pruebas y la publicación en el canal de integración. " +
    "Puedes retirar el permiso con `/cancelar` antes del envío del commit. Solo cuenta un comentario nuevo del dueño.";
  const aviso = "### Plan listo para revisar\n\n" + instrucciones + "\n\n" + marca;
  const avisoBuzon =
    (t.abierto
      ? "### [Plan público de Geeper #" +
        t.numero +
        "](https://github.com/" +
        publico +
        "/issues/" +
        t.numero +
        ")\n\n**" +
        p.titulo +
        "**\n\nPuedes aprobar aquí o en el issue público. Basta con hacerlo una vez."
      : "### " + p.titulo + "\n\n" + p.cuerpo) +
    "\n\n" +
    instrucciones +
    "\n\n" +
    marca;
  const comentarios = (url: string) => paginas<Comentario>(gh, url + "/comments");
  const destino = general + "/" + t.numero;
  if (!t.avisoBuzon) {
    // Migrar sólo los avisos del formato anterior que sigan intactos.
    const anunciar = async (url: string, texto: string, previo?: number) => {
      const lista = await comentarios(url);
      const existente = lista.find((c) => c.user.id === dueno && c.body === texto);
      if (existente) return existente.id;
      if (previo) {
        const viejo =
          (t.abierto ? "" : "### " + p.titulo + "\n\n" + anterior + "\n\n") +
          "Para autorizar la publicación del plan, implementación, pruebas y entrega en el canal de integración, comenta en una línea:\n\n" +
          "`/aprobar " +
          codigo +
          "`\n\nPara retirar el permiso antes del envío usa `/cancelar " +
          codigo +
          "`.";
        if (!lista.some((c) => c.id === previo && c.user.id === dueno && c.body === viejo))
          throw Error("Cambió el aviso del plan");
        const repo = t.abierto ? general : privado;
        await gh.pedir("PATCH", repo + "/comments/" + previo, { body: texto });
        return previo;
      }
      return ((await gh.pedir("POST", url + "/comments", { body: texto })) as Comentario).id;
    };
    if (t.abierto) {
      const idea = (await gh.pedir("GET", destino)) as Issue;
      const contenido = idea.body?.split("\n\n**Lo pidieron ")[0];
      if (!esPlanDelDueno(idea) || (contenido !== anterior && contenido !== cuerpo))
        throw Error("Cambió el plan público");
      if (contenido === anterior) await gh.pedir("PATCH", destino, { body: cuerpo + idea.body!.slice(anterior.length) });
      t.aviso = await anunciar(destino, aviso, t.aviso);
    }
    t.avisoBuzon = await anunciar(ruta, avisoBuzon, t.abierto ? undefined : t.aviso);
    if (!t.abierto) t.aviso = t.avisoBuzon;
    guardar();
    const actual = leerMensaje((await gh.pedir("GET", ruta)) as Issue);
    await gh.pedir("PATCH", ruta, { labels: etiquetasCon(actual.etiquetas, ["plan-listo", "area:" + p.area]) });
    return;
  }
  let etiquetada = false;
  const autorizado = async () => {
    const original = (await gh.pedir("GET", ruta)) as Issue;
    if (original.state !== "open" || original.pull_request) return false;
    if (t.numero) {
      const i = (await gh.pedir("GET", general + "/" + t.numero)) as Issue;
      etiquetada = leerMensaje(i).etiquetas.includes("aprobada");
      const contenido = i.body?.split("\n\n**Lo pidieron ")[0];
      if (!esPlanDelDueno(i) || contenido !== cuerpo)
        return false;
    }
    const hilos: Hilo[] = [{ comentarios: await comentarios(ruta), aviso: t.avisoBuzon!, texto: avisoBuzon }];
    if (t.abierto) {
      if (!leerMensaje(original).etiquetas.includes("publico:" + t.numero)) return false;
      hilos.push({ comentarios: await comentarios(destino), aviso: t.aviso!, texto: aviso });
    }
    return aprobado(hilos);
  };
  if (!(await autorizado())) {
    if (t.numero) notificar?.(t.numero, p.titulo, null);
    return;
  }
  if (!t.abierto) await publicar();
  const comprobar = async () => {
    if (!(await autorizado())) throw Error("Aprobación retirada");
  };
  if (!t.abierto) await comprobar();
  if (!etiquetada) await gh.pedir("POST", general + "/" + t.numero + "/labels", { labels: ["aprobada"] });
  if (soloCola) {
    notificar?.(t.numero!, p.titulo, { fase: "cola" });
    return true;
  }
  notificar?.(t.numero!, p.titulo, { fase: "desarrollo", paso: "preparar" });
  await ejecutar(t.numero!, p.titulo + "\n" + p.cuerpo, comprobar, (sha) => {
    t.sha = sha;
    t.inicio = Date.now();
    guardar();
  }, (paso) => notificar?.(t.numero!, p.titulo, {
    fase: paso === "implementar" || paso === "preparar" ? "desarrollo" : paso === "integrar" ? "publicacion" : "pruebas", paso,
  }));
  notificar?.(t.numero!, p.titulo, { fase: "publicacion", paso: "confirmar", sha: t.sha });
}

async function main() {
  const gh = ghReal;
  const repo = (await gh.pedir("GET", "/repos/" + buzon)) as { private: boolean; owner: { id: number } };
  if (!repo.private || repo.owner.id !== dueno || ((await gh.pedir("GET", "/user")) as { id: number }).id !== dueno)
    throw Error("Verifica el buzón y la sesión de GitHub");
  console.log("Sesión y buzón privado verificados.");
  const abiertos = () => paginas<Issue>(gh, privado + "?state=open&direction=asc");
  const dir = join(homedir(), ".local/share/geeper/opiniones");
  let lista = await abiertos();
  const notificar = await abrirTablero(dir, gh, lista.map(i => leerMensaje(i)));
  if (!lista.length) return;
  if (lista.some((i) => leerMensaje(i).etiquetas.includes("nuevo") || leerMensaje(i).etiquetas.includes("estado:en-lista"))) {
    await triar({ gh, buzon, publico, ensayo: false, kev: null, exigirVersion: true });
    lista = await abiertos();
  }
  // Un solo envío por vuelta. Mientras se arma una versión, seguir preparando planes.
  let generados = 0;
  const entregaEnCurso = lista.some((i) => {
    const ruta = join(dir, "plan-" + i.number + ".json");
    return (
      existsSync(ruta) && !leerMensaje(i).etiquetas.includes("automatizacion-error") && JSON.parse(readFileSync(ruta, "utf8")).sha
    );
  });
  // Validar primero toda la cola para que los demás planes se vean mientras se trabaja.
  let siguiente: Issue | undefined;
  async function atender(i: Issue, soloCola: boolean) {
    const m = leerMensaje(i);
    if (
      i.pull_request ||
      !m.huella ||
      !["idea", "error", "duda"].includes(m.tipo) ||
      m.etiquetas.includes("automatizacion-error")
    )
      return;
    const archivo = join(dir, "plan-" + i.number + ".json");
    if (
      !existsSync(archivo) &&
      (!m.etiquetas.some((e) => ["nuevo", "para-revisar", "revisar-a-mano"].includes(e)) || generados++ >= 3)
    )
      return;
    let t: Trabajo | undefined;
    try {
      t = existsSync(archivo)
        ? (JSON.parse(readFileSync(archivo, "utf8")) as Trabajo)
        : { plan: planLocal(m), abierto: process.env.GEEPER_PLAN_PUBLICO === "1" };
      const guardar = () => {
        writeFileSync(archivo + ".tmp", JSON.stringify(t), { mode: 0o600 });
        renameSync(archivo + ".tmp", archivo);
      };
      guardar();
      const enCola = await procesar(gh, m, t, guardar, implementar, notificar, soloCola);
      if (enCola && !entregaEnCurso && !siguiente) siguiente = i;
    } catch (error) {
      if (t?.numero) notificar(t.numero, "", { fase: "bloqueada", sha: t.sha });
      const motivo = error instanceof ErrorDeEntrega ? error.message : "Revisa plan, permisos, pruebas y entrega.";
      const fallo = error as { code?: string; status?: number; name?: string };
      console.error(
        "Mensaje privado",
        i.number,
        fallo.name,
        fallo.code ?? fallo.status ?? "",
        motivo,
      );
      await gh.pedir("POST", privado + "/" + i.number + "/labels", { labels: ["automatizacion-error"] });
      await gh.pedir("POST", privado + "/" + i.number + "/comments", {
        body: "Se detuvo la automatización. " + motivo + " Revisa el registro local y el estado de la entrega antes de quitar la etiqueta automatizacion-error para reintentar.",
      });
      process.exitCode = 1;
    }
  }
  for (const i of lista) await atender(i, true);
  if (siguiente) await atender(siguiente, false);
}

if (process.argv[1]?.endsWith("/automatizar.ts"))
  main().catch(() => {
    console.error("No se pudo consultar el buzón. Comprueba gh auth status y la conexión.");
    process.exitCode = 1;
  });
