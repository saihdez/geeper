import { createHash } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { ghReal } from "./gh";
import { cerrarVersion } from "./cerrar-version";
import { implementar, versionPublicada } from "./entrega";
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
type Trabajo = { plan: Plan; abierto: boolean; aviso?: number; numero?: number; sha?: string; inicio?: number };

export function clave(n: number, p: Plan) {
  return createHash("sha256")
    .update(JSON.stringify([n, p]))
    .digest("hex")
    .slice(0, 16);
}

export function aprobado(comentarios: Comentario[], aviso: number, texto: string, codigo: string) {
  const propuesta = comentarios.find((c) => c.id === aviso && c.user.id === dueno && c.body === texto);
  if (!propuesta) return false;
  const orden = comentarios
    .filter(
      (c) =>
        c.id > aviso &&
        c.user.id === dueno &&
        c.created_at >= propuesta.updated_at &&
        c.updated_at === c.created_at &&
        ["/aprobar " + codigo, "/cancelar " + codigo].includes(c.body.trim()),
    )
    .sort((a, b) => b.id - a.id)[0];
  return orden?.body.trim() === "/aprobar " + codigo;
}

async function paginas<T>(gh: Gh, ruta: string) {
  const lista: T[] = [];
  for (let i = 1; ; i++) {
    const lote = (await gh.pedir("GET", ruta + (ruta.includes("?") ? "&" : "?") + "per_page=100&page=" + i)) as T[];
    lista.push(...lote);
    if (lote.length < 100) return lista;
  }
}

export async function procesar(gh: Gh, m: Mensaje, t: Trabajo, guardar: () => void, ejecutar = implementar) {
  const p = t.plan;
  const codigo = clave(m.numero, p);
  const ruta = privado + "/" + m.numero;
  const opciones = { buzon, publico, gh, ensayo: false };
  const cuerpo = p.cuerpo + "\n\nReferencia de plan " + codigo;
  if (problemasPublicos(p.titulo, cuerpo, [m]).length) throw Error("Texto privado");
  const publicar = async () => {
    if (!t.numero) {
      const anteriores = await paginas<Issue>(gh, general + "?state=all&creator=saihdez&since=" + encodeURIComponent(m.creado));
      const existe = anteriores.find(
        (i) => !i.pull_request && i.user.id === dueno && i.body?.includes("Referencia de plan " + codigo),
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
  if (t.sha) {
    const version = await versionPublicada(gh, t.sha);
    if (!version) {
      if (Date.now() - (t.inicio ?? 0) > 6 * 3600000) throw Error("Falta confirmación de publicación");
      return;
    }
    await gh.pedir("POST", general + "/" + t.numero + "/labels", { labels: ["lista-para-version"] });
    await cerrarVersion({ ...opciones, numeros: [t.numero!], version });
    return;
  }
  if (t.abierto && (!t.numero || !m.etiquetas.includes("publico:" + t.numero))) await publicar();
  const destino = t.abierto ? general + "/" + t.numero : ruta;
  const aviso =
    (t.abierto ? "" : "### " + p.titulo + "\n\n" + cuerpo + "\n\n") +
    "Para autorizar la publicación del plan, implementación, pruebas y entrega en el canal de integración, comenta en una línea:\n\n" +
    "`/aprobar " +
    codigo +
    "`\n\nPara retirar el permiso antes del envío usa `/cancelar " +
    codigo +
    "`.";
  const comentarios = () => paginas<Comentario>(gh, destino + "/comments");
  if (!t.aviso) {
    const previo = (await comentarios()).find((c) => c.user.id === dueno && c.body === aviso);
    const c = previo ?? ((await gh.pedir("POST", destino + "/comments", { body: aviso })) as Comentario);
    t.aviso = c.id;
    guardar();
    const actual = leerMensaje((await gh.pedir("GET", ruta)) as Issue);
    await gh.pedir("PATCH", ruta, { labels: etiquetasCon(actual.etiquetas, ["plan-listo", "area:" + p.area]) });
    return;
  }
  const autorizado = async () => {
    const original = (await gh.pedir("GET", ruta)) as Issue;
    if (original.state !== "open" || original.pull_request) return false;
    if (t.numero) {
      const i = (await gh.pedir("GET", general + "/" + t.numero)) as Issue;
      const contenido = i.body?.split("\n\n**Lo pidieron ")[0];
      if (i.state !== "open" || i.user.id !== dueno || i.pull_request || i.title !== p.titulo || contenido !== cuerpo)
        return false;
    }
    return aprobado(await comentarios(), t.aviso!, aviso, codigo);
  };
  if (!(await autorizado())) return;
  if (!t.abierto) await publicar();
  const comprobar = async () => {
    if (!(await autorizado())) throw Error("Aprobación retirada");
  };
  await comprobar();
  await gh.pedir("POST", general + "/" + t.numero + "/labels", { labels: ["aprobada"] });
  await ejecutar(t.numero!, p.titulo + "\n" + p.cuerpo, comprobar, (sha) => {
    t.sha = sha;
    t.inicio = Date.now();
    guardar();
  });
}

async function main() {
  const gh = ghReal;
  const repo = (await gh.pedir("GET", "/repos/" + buzon)) as { private: boolean; owner: { id: number } };
  if (!repo.private || repo.owner.id !== dueno || ((await gh.pedir("GET", "/user")) as { id: number }).id !== dueno)
    throw Error("Verifica el buzón y la sesión de GitHub");
  console.log("Sesión y buzón privado verificados.");
  const abiertos = () => paginas<Issue>(gh, privado + "?state=open&direction=asc");
  let lista = await abiertos();
  if (!lista.length) return;
  const dir = join(homedir(), ".local/share/geeper/opiniones");
  if (lista.some((i) => leerMensaje(i).etiquetas.includes("nuevo") || leerMensaje(i).etiquetas.includes("estado:en-lista"))) {
    await triar({ gh, buzon, publico, ensayo: false, kev: null, exigirVersion: true });
    lista = await abiertos();
  }
  // Un solo envío por vuelta. Mientras se arma una versión, seguir preparando planes.
  let generados = 0;
  let entregaEnCurso = lista.some((i) => {
    const ruta = join(dir, "plan-" + i.number + ".json");
    return (
      existsSync(ruta) && !leerMensaje(i).etiquetas.includes("automatizacion-error") && JSON.parse(readFileSync(ruta, "utf8")).sha
    );
  });
  for (const i of lista) {
    const m = leerMensaje(i);
    if (
      i.pull_request ||
      !m.huella ||
      !["idea", "error", "duda"].includes(m.tipo) ||
      m.etiquetas.includes("automatizacion-error")
    )
      continue;
    const archivo = join(dir, "plan-" + i.number + ".json");
    if (
      !existsSync(archivo) &&
      (!m.etiquetas.some((e) => ["nuevo", "para-revisar", "revisar-a-mano"].includes(e)) || generados++ >= 3)
    )
      continue;
    try {
      const t: Trabajo = existsSync(archivo)
        ? JSON.parse(readFileSync(archivo, "utf8"))
        : { plan: planLocal(m), abierto: process.env.GEEPER_PLAN_PUBLICO === "1" };
      const guardar = () => {
        writeFileSync(archivo + ".tmp", JSON.stringify(t), { mode: 0o600 });
        renameSync(archivo + ".tmp", archivo);
      };
      guardar();
      if (entregaEnCurso && t.aviso && !t.sha) continue;
      await procesar(gh, m, t, guardar);
      if (t.sha) entregaEnCurso = true;
    } catch (error) {
      const fallo = error as { code?: string; status?: number; name?: string };
      console.error(
        "Mensaje privado",
        i.number,
        fallo.name,
        fallo.code ?? fallo.status ?? "",
        "Revisa plan, permisos, pruebas y entrega.",
      );
      await gh.pedir("POST", privado + "/" + i.number + "/labels", { labels: ["automatizacion-error"] });
      await gh.pedir("POST", privado + "/" + i.number + "/comments", {
        body: "Se detuvo la automatización. Revisa el registro local y el estado de la entrega antes de quitar la etiqueta automatizacion-error para reintentar.",
      });
      process.exitCode = 1;
    }
  }
}

if (process.argv[1]?.endsWith("/automatizar.ts"))
  main().catch(() => {
    console.error("No se pudo consultar el buzón. Comprueba gh auth status y la conexión.");
    process.exitCode = 1;
  });
