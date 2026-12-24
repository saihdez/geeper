/**
 * La fila de PR del tablero, de a uno (docs/DECISIONES.md §97). La llenan los botones «para todos» y arrastrar un PR a
 * otra columna. «Terminar» revisa, hace lo que falta y lo sube a la rama del PR, sin integrar; «integrar» sólo lo listo.
 */
import { existsSync, mkdirSync, readFileSync, statfsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { momentoPr, PedidoLote, PedidoQuitar, planNoConviene, SOLO_PR, type ConQuien, type LotePrs, type MomentoPr, type PrDeLote, type PrTarea, type ResultadoLote } from "../../src/servicios/shady/prs";
import { PR_CERRADO, type TareaPr } from "./prs";

type ConPr<T> = T & { pr: PrTarea };
const CADA = 1000;
/** Pasado este tiempo, el PR sigue esperando sus pruebas solo y el lote pasa al siguiente. */
const ESPERA_INTEGRAR = 30 * 60_000;
/** Fallos seguidos (cuenta sin cupo, sin conexión) que detienen el lote para no gastar en vano. */
const MAX_FALLOS = 3;
/** Un PR avanza como mucho dos veces por lote: aprobar el plan y seguir lo cortado, o integrar y arreglar. */
const MAX_PASOS = 2;
/** Cada PR deja una copia de trabajo hasta que se integra. */
const MIN_LIBRE = 20 * 1024 ** 3;

export function lotePrs<T extends TareaPr>(d: {
  archivo: string;
  abrir: (pr: PrDeLote) => Promise<ConPr<T>>;
  seguir: (t: ConPr<T>, que: "aprobar" | "arreglar", con: ConQuien) => Promise<void>;
  integrar: (t: ConPr<T>) => void;
  parar: (t: ConPr<T>) => void;
}) {
  let lote: LotePrs | null = existsSync(d.archivo) ? JSON.parse(readFileSync(d.archivo, "utf8")) as LotePrs : null;
  let tarea: ConPr<T> | undefined;
  const guardar = () => { mkdirSync(path.dirname(d.archivo), { recursive: true }); writeFileSync(d.archivo, JSON.stringify(lote), { mode: 0o600 }); };

  /** Lo que sigue para este PR sin preguntar, según lo que se pidió; `null` si ya le toca a la persona. */
  function paso({ modo, con }: PrDeLote, t: ConPr<T>, m: MomentoPr, primero: boolean): (() => Promise<void>) | null {
    if (modo === "planear") return null;
    if (modo === "integrar") {
      if ((m === "listo" || m === "sinPruebas") && primero) return async () => d.integrar(t);
      // Chocó o falló una prueba: la IA lo arregla y queda listo para la próxima vez, sin integrar algo que nadie vio.
      return m === "problema" && t.pr.arreglable && !primero ? () => d.seguir(t, "arreglar", con) : null;
    }
    if (m === "aprobar" && !planNoConviene(t.pr.plan!)) return () => d.seguir(t, "aprobar", con);
    return primero && (m === "cortada" || (m === "problema" && t.pr.arreglable)) ? () => d.seguir(t, "arreglar", con) : null;
  }

  async function uno(l: LotePrs, pr: PrDeLote): Promise<Pick<ResultadoLote, "como" | "nota"> & { fallo?: boolean }> {
    let propia: ConPr<T> | undefined;
    try {
      const t = propia = await d.abrir(pr);
      tarea = t;
      // Lo detuvieron mientras se abría.
      if (l.estado !== "trabajando") d.parar(t);
      let pasos = 0, integrando = 0, trabajo = false;
      while (l.estado === "trabajando") {
        const m = momentoPr(t);
        if (SOLO_PR.includes(m)) {
          trabajo = true;
          if (m === "integrando" && Date.now() - (integrando ||= Date.now()) > ESPERA_INTEGRAR) return { como: m };
          await new Promise((r) => setTimeout(r, CADA));
          continue;
        }
        const seguir = pasos < MAX_PASOS ? paso(pr, t, m, pasos === 0) : null;
        if (!seguir) return { como: m === "aprobar" && planNoConviene(t.pr.plan!) ? "noConviene" : m, nota: t.pr.problema, fallo: m === "cortada" && trabajo };
        // El candado de la PC no deja subir ahí: cada subida arma una versión.
        if (pr.modo === "terminar" && t.pr.producto === "geeper" && t.pr.cabeza.startsWith("integracion/")) return { como: m, nota: "Esta rama publica versiones de Geeper: sus cambios se hacen y se suben a mano." };
        pasos++;
        await seguir();
      }
      return { como: "cortada" };
    } catch (e) {
      const nota = e instanceof Error ? e.message : String(e);
      return { como: "fallo", nota, fallo: nota !== PR_CERRADO };
    } finally {
      if (tarea === propia) tarea = undefined;
    }
  }

  async function recorrer(l: LotePrs) {
    let fallos = 0;
    while (l.estado === "trabajando" && (l.actual ??= l.pendientes.shift())) {
      guardar();
      const disco = statfsSync(path.dirname(d.archivo));
      if (l.actual.modo !== "integrar" && disco.bavail * disco.bsize < MIN_LIBRE) { l.estado = "disco"; break; }
      const { fallo, ...r } = await uno(l, l.actual);
      // La persona lo detuvo mientras tanto.
      if (l.estado !== "trabajando") return;
      l.resultados.push({ producto: l.actual.producto, numero: l.actual.numero, ...r });
      l.actual = undefined;
      fallos = fallo ? fallos + 1 : 0;
      if (fallos === MAX_FALLOS && l.pendientes.length) l.estado = "fallos";
    }
    if (l.estado === "trabajando") l.estado = "terminado";
    guardar();
  }

  const activo = () => lote?.estado === "trabajando";
  return {
    activo,
    ver: () => lote,
    /** Suma a la fila lo que no esté ya en ella, y la pone en marcha. */
    sumar(cuerpo: unknown) {
      const { prs, ...resto } = PedidoLote.parse(cuerpo);
      const l: LotePrs = activo() ? lote! : { estado: "trabajando", pendientes: [], resultados: [] };
      const esta = (pr: { producto: string; numero: number }) => [l.actual, ...l.pendientes].some((x) => x?.producto === pr.producto && x.numero === pr.numero);
      // Del más nuevo al más viejo: si uno ya trae lo de otro anterior, GitHub cierra ese otro al integrarlo.
      for (const pr of prs.toSorted((a, b) => a.producto.localeCompare(b.producto) || b.numero - a.numero)) if (!esta(pr)) l.pendientes.push({ ...pr, ...resto });
      if (l === lote) return guardar();
      lote = l;
      void recorrer(l);
    },
    quitar(cuerpo: unknown) {
      const { producto, numero } = PedidoQuitar.parse(cuerpo);
      if (!lote) return;
      lote.pendientes = lote.pendientes.filter((x) => x.producto !== producto || x.numero !== numero);
      guardar();
    },
    detener() {
      if (!lote || !activo()) return;
      lote.estado = "detenido";
      guardar();
      if (tarea && SOLO_PR.includes(momentoPr(tarea)) && momentoPr(tarea) !== "subiendo") d.parar(tarea);
    },
    /** Al encender el servicio: sigue donde iba. */
    reanudar() { if (lote && activo()) void recorrer(lote); },
  };
}
