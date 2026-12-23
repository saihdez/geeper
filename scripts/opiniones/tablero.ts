import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { esquemaTablero, type Tablero, type Ticket } from "../../src/servicios/shady/entregas";
import type { Gh, Mensaje } from "./triaje";

type Publico = { number: number; title: string; state: string; updated_at: string; labels: { name: string }[]; pull_request?: unknown };
export type Cambio = Pick<Ticket, "fase" | "propuesta" | "paso" | "sha" | "version">;
export type Notificar = (numero: number, titulo: string, cambio: Cambio | null) => void;

export async function sincronizar(gh: Gh, mensajes: Mensaje[], anterior: Tablero): Promise<Tablero> {
  const bloqueados = new Set(mensajes.filter(m => m.etiquetas.includes("automatizacion-error"))
    .flatMap(m => m.etiquetas.filter(e => /^publico:\d+$/.test(e)).map(e => Number(e.slice(8)))));
  const tickets: Ticket[] = [];
  for (let pagina = 1; ; pagina++) {
    const lote = await gh.pedir("GET", "/repos/saihdez/geeper/issues?state=all&labels=aprobada&per_page=100&page=" + pagina) as Publico[];
    for (const i of lote) {
      if (i.pull_request || !i.labels.some(l => l.name === "aprobada")) continue;
      const previo = anterior.tickets.find(t => t.numero === i.number);
      const version = i.labels.find(l => /^version:\d+\.\d+\.\d+$/.test(l.name))?.name.slice(8);
      const fase = i.state === "closed" ? "cerrada" : bloqueados.has(i.number) ? "bloqueada"
        : previo?.sha ? "publicacion" : "cola";
      tickets.push({ numero: i.number, titulo: i.title.slice(0,256), fase, version, sha: previo?.sha,
        paso: fase === "bloqueada" ? previo?.paso : fase === "publicacion" ? "confirmar" : undefined,
        actualizado: previo?.fase === fase ? previo.actualizado : Date.parse(i.updated_at) });
    }
    if (lote.length < 100) break;
  }
  return { sincronizado: Date.now(), tickets };
}

// El bloqueo de vuelta.sh garantiza un solo escritor. Una avería del tablero no debe detener una entrega.
export async function abrirTablero(dir: string, gh: Gh, mensajes: Mensaje[]): Promise<Notificar> {
  const archivo = join(dir, "tablero.json");
  let datos: Tablero = { sincronizado: 0, tickets: [] };
  const guardar = () => {
    try {
      writeFileSync(archivo + ".tmp", JSON.stringify(esquemaTablero.parse(datos)), { mode: 0o600 });
      renameSync(archivo + ".tmp", archivo);
    } catch { console.error("No se pudo guardar el tablero"); }
  };
  try {
    if (existsSync(archivo)) datos = esquemaTablero.parse(JSON.parse(readFileSync(archivo, "utf8")));
  } catch { console.error("Se reconstruirá el tablero"); }
  try {
    datos = await sincronizar(gh, mensajes, datos);
    guardar();
  } catch { console.error("No se pudo sincronizar el tablero"); }
  return (numero, titulo, cambio) => {
    const previo = datos.tickets.find(t => t.numero === numero);
    if (previo?.fase === "cerrada" || (cambio?.fase === "bloqueada" && !previo)) return;
    datos.tickets = datos.tickets.filter(t => t.numero !== numero);
    if (cambio) datos.tickets.push({
      numero, titulo: previo?.titulo ?? titulo.slice(0,256), ...cambio,
      paso: cambio.paso ?? (cambio.fase === "bloqueada" ? previo?.paso : undefined),
      sha: cambio.sha ?? previo?.sha,
      actualizado: previo?.fase === cambio.fase && previo.paso === cambio.paso ? previo.actualizado : Date.now(),
    });
    guardar();
  };
}
