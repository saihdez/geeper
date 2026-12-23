/**
 * El motor de las tareas programadas: guarda la lista en un archivo, vigila la hora y corre cada tarea con la
 * misma charla de ShadyAI. El resultado queda en la tarea y como una conversación nueva del historial.
 * Todo entra por parámetros (archivo, charla, reloj) para probarlo sin IA.
 */
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { MAX_HISTORIAL, PedidoProgramada, proximaVez, vencida, type Programada, type Resultado } from "./programadas";

export class ErrorProgramada extends Error {}

export interface OpcionesMotor {
  archivo: string;
  /** Hace la charla de ShadyAI con ese modelo y devuelve la respuesta. */
  charlar: (modelo: string, pedido: string) => Promise<{ texto: string; motor: string }>;
  /** Guarda la conversación en el historial de ShadyAI y devuelve su id. */
  guardarCharla: (d: { titulo: string; motor: string; pedido: string; texto: string }) => string;
  ahora?: () => Date;
  preparar?: (p: Programada, previo?: Resultado) => string;
  /** Se llama al terminar cada corrida (para avisar). */
  alTerminar?: (p: Programada, r: Resultado) => void;
}

const ID = /^[a-z0-9]{6,20}$/;
const TEXTO_MAX = 60_000;

export function crearMotor(op: OpcionesMotor) {
  const ahora = op.ahora ?? (() => new Date());
  let lista: Programada[] = [];
  const corriendo = new Set<string>();
  let cola: Promise<unknown> = Promise.resolve();

  function cargar() {
    try {
      const d = JSON.parse(fs.readFileSync(op.archivo, "utf8")) as { programadas?: Programada[] };
      lista = Array.isArray(d.programadas) ? d.programadas : [];
    } catch {
      lista = [];
    }
  }
  function guardar() {
    fs.mkdirSync(path.dirname(op.archivo), { recursive: true });
    const tmp = `${op.archivo}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ programadas: lista }), { mode: 0o600 });
    fs.renameSync(tmp, op.archivo);
  }
  const buscar = (id: string) => {
    const p = ID.test(id) ? lista.find((x) => x.id === id) : undefined;
    if (!p) throw new ErrorProgramada("No existe esa tarea programada.");
    return p;
  };
  /** Lo que ve la página: la lista sin los textos largos de los resultados viejos. */
  const vista = (p: Programada) => ({
    ...p,
    corriendo: corriendo.has(p.id),
    historial: p.historial.map((r, i) => (i === 0 ? r : { ...r, texto: r.texto.slice(0, 300) })),
  });

  function calcular(p: Programada) {
    const d = ahora();
    p.proxima = p.activa ? (proximaVez(p.cuando, d, p.ultimaCorrida ? new Date(p.ultimaCorrida) : new Date(p.ancla))?.toISOString() ?? null) : null;
  }
  function validarCuando(c: PedidoProgramada["cuando"]) {
    if (c.tipo === "una" && Date.parse(c.en) <= ahora().getTime()) throw new ErrorProgramada("Esa fecha y hora ya pasaron. Elige una que venga.");
  }

  async function correr(p: Programada, manual: boolean, atrasada: boolean) {
    const inicio = ahora();
    let r: Resultado;
    try {
      const huella = createHash("sha256").update(JSON.stringify([p.modelo, p.pedido])).digest("hex");
      const previo = p.historial.find(r => r.estado === "ok" && r.huella === huella);
      const { texto, motor } = await op.charlar(p.modelo, op.preparar?.(p, previo) ?? p.pedido);
      const limpio = texto.trim().slice(0, TEXTO_MAX);
      if (!limpio) throw new Error("La IA no respondió nada.");
      let charla: string | undefined;
      try {
        charla = op.guardarCharla({ titulo: p.titulo, motor, pedido: p.pedido, texto: limpio });
      } catch { /* el resultado queda igual en la tarea */ }
      r = { huella, id: randomBytes(5).toString("hex"), inicio: inicio.toISOString(), fin: ahora().toISOString(), estado: "ok", texto: limpio, charla, atrasada, manual, visto: false, segundos: 0 };
    } catch (e) {
      r = { id: randomBytes(5).toString("hex"), inicio: inicio.toISOString(), fin: ahora().toISOString(), estado: "error", texto: e instanceof Error ? e.message : String(e), atrasada, manual, visto: false, segundos: 0 };
    }
    r.segundos = Math.max(0, Math.round((Date.parse(r.fin) - Date.parse(r.inicio)) / 1000));
    // La tarea pudo borrarse mientras corría.
    if (lista.includes(p)) {
      p.historial = [r, ...p.historial].slice(0, MAX_HISTORIAL);
      if (!manual) {
        p.ultimaCorrida = r.inicio;
        if (p.cuando.tipo === "una") p.activa = false;
        calcular(p);
      }
      guardar();
    }
    corriendo.delete(p.id);
    try { op.alTerminar?.(p, r); } catch { /* un aviso que falla no frena nada */ }
  }

  /** Pone la tarea en la fila (una a la vez: la IA local sólo atiende un pedido). */
  function encolar(p: Programada, manual: boolean, atrasada: boolean): Promise<void> {
    corriendo.add(p.id);
    const hecho = cola.then(() => correr(p, manual, atrasada));
    cola = hecho.catch(() => {});
    return hecho;
  }

  /** Corre las que ya les tocó; las que se pasaron de hora (servicio apagado) corren una sola vez, «atrasadas». */
  function revisar(): Promise<void>[] {
    const d = ahora();
    const hechas: Promise<void>[] = [];
    for (const p of lista) {
      if (corriendo.has(p.id)) continue;
      const v = vencida(p, d);
      if (v.toca) hechas.push(encolar(p, false, v.atrasada));
    }
    return hechas;
  }

  return {
    cargar,
    listar: () => lista.map(vista).sort((a, b) => (a.proxima ?? "9").localeCompare(b.proxima ?? "9") || b.creada.localeCompare(a.creada)),
    obtener: (id: string) => ({ ...buscar(id), corriendo: corriendo.has(id) }),
    crear(d: unknown): Programada {
      const x = PedidoProgramada.parse(d);
      validarCuando(x.cuando);
      const p: Programada = { ...x, id: randomBytes(5).toString("hex"), creada: ahora().toISOString(), ancla: ahora().toISOString(), proxima: null, historial: [] };
      calcular(p);
      lista.push(p);
      guardar();
      return p;
    },
    editar(id: string, d: unknown): Programada {
      const p = buscar(id);
      const x = PedidoProgramada.partial().parse(d);
      if (x.cuando) validarCuando(x.cuando);
      const cambioHorario = x.cuando !== undefined || (x.activa === true && !p.activa);
      Object.assign(p, x);
      // Si vuelve a empezar, «cada N horas» cuenta desde ahora y una de una sola vez ya corrida se reabre sólo con fecha nueva.
      if (cambioHorario) {
        p.ultimaCorrida = undefined;
        p.ancla = ahora().toISOString();
      }
      calcular(p);
      guardar();
      return p;
    },
    borrar(id: string) {
      const p = buscar(id);
      lista = lista.filter((x) => x !== p);
      guardar();
    },
    marcarVisto(id: string) {
      const p = buscar(id);
      for (const r of p.historial) r.visto = true;
      guardar();
    },
    /** «Probar ahora»: arranca ya y devuelve cuando termina (la página no espera: vuelve a preguntar). */
    probar(id: string): Promise<void> {
      const p = buscar(id);
      if (corriendo.has(id)) throw new ErrorProgramada("Esa tarea ya está corriendo.");
      return encolar(p, true, false);
    },
    revisar,
    /** Revisa al encender y cada medio minuto. Devuelve cómo detenerlo. */
    arrancar(cadaMs = 30_000): () => void {
      cargar();
      void revisar();
      const t = setInterval(() => void revisar(), cadaMs);
      t.unref?.();
      return () => clearInterval(t);
    },
  };
}
export type MotorProgramadas = ReturnType<typeof crearMotor>;
