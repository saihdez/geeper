/**
 * La fila de PR del tablero, con tantos a la vez como elija la persona (docs/DECISIONES.md §97). La llenan los botones «para todos» y arrastrar un PR a
 * otra columna. «Terminar» revisa, hace lo que falta y lo sube a la rama del PR, sin integrar; «integrar», sólo lo listo;
 * «cerrar», sólo lo que el plan dice que no conviene.
 */
import { existsSync, mkdirSync, readFileSync, statfsSync, writeFileSync } from "node:fs";
import { freemem } from "node:os";
import path from "node:path";
import { leerLote, momentoPr, PedidoALaVez, PedidoLote, PedidoQuitar, planNoConviene, SOLO_PR, type ConQuien, type LotePrs, type MomentoPr, type PrDeLote, type PrTarea, type ResultadoLote } from "../../src/servicios/shady/prs";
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
/** Con menos memoria libre no se abre otro: el sistema cerraría los que ya trabajan. En macOS `freemem` no cuenta la que se puede soltar. */
const MIN_MEMORIA = 4 * 1024 ** 3;
const memoriaDeSobra = () => process.platform === "darwin" || freemem() > MIN_MEMORIA;

export function lotePrs<T extends TareaPr>(d: {
  archivo: string;
  abrir: (pr: PrDeLote) => Promise<ConPr<T>>;
  seguir: (t: ConPr<T>, que: "aprobar" | "arreglar", con: ConQuien) => Promise<void>;
  integrar: (t: ConPr<T>) => void;
  cerrar: (t: ConPr<T>) => Promise<void>;
  parar: (t: ConPr<T>) => void;
  hayMemoria?: () => boolean;
  /** Entre abrir uno y otro (ms): la memoria se mide cuando el anterior ya ocupa la suya. */
  pausa?: number;
}) {
  const { hayMemoria = memoriaDeSobra, pausa = 15_000 } = d;
  let lote: LotePrs | null = existsSync(d.archivo) ? leerLote(JSON.parse(readFileSync(d.archivo, "utf8"))) : null;
  const enMarcha = new Set<ConPr<T>>();
  const guardar = () => { mkdirSync(path.dirname(d.archivo), { recursive: true }); writeFileSync(d.archivo, JSON.stringify(lote), { mode: 0o600 }); };

  /** Lo que sigue para este PR sin preguntar, según lo que se pidió; `null` si ya le toca a la persona. */
  function paso({ modo, con }: PrDeLote, t: ConPr<T>, m: MomentoPr, primero: boolean): (() => Promise<void>) | null {
    if (modo === "planear" || modo === "cerrar") return null;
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
      enMarcha.add(t);
      // Lo detuvieron mientras se abría.
      if (l.estado !== "trabajando") d.parar(t);
      let pasos = 0, integrando = 0, trabajo = false;
      while (l.estado === "trabajando") {
        const m = momentoPr(t);
        if (pr.modo === "cerrar" && m === "aprobar" && planNoConviene(t.pr.plan!)) {
          await d.cerrar(t);
          return { como: "cerrado" };
        }
        if (SOLO_PR.includes(m)) {
          trabajo = true;
          if (m === "integrando" && Date.now() - (integrando ||= Date.now()) > ESPERA_INTEGRAR) return { como: m };
          await new Promise((r) => setTimeout(r, CADA));
          continue;
        }
        const seguir = pasos < MAX_PASOS ? paso(pr, t, m, pasos === 0) : null;
        if (!seguir) return { como: m === "aprobar" && planNoConviene(t.pr.plan!) ? "noConviene" : m, nota: t.pr.problema, fallo: m === "cortada" && trabajo };
        pasos++;
        await seguir();
      }
      return { como: "cortada" };
    } catch (e) {
      const nota = e instanceof Error ? e.message : String(e);
      return { como: "fallo", nota, fallo: nota !== PR_CERRADO };
    } finally {
      if (propia) enMarcha.delete(propia);
    }
  }

  /** El próximo que puede empezar: en un mismo producto se integra de a uno, para que no choquen entre sí. */
  const proximo = (l: LotePrs) => l.pendientes.findIndex((pr) => pr.modo !== "integrar" || !l.actuales.some((x) => x.modo === "integrar" && x.producto === pr.producto));

  async function recorrer(l: LotePrs) {
    let fallos = 0, abierto = 0, corte: "fallos" | "disco" | undefined;
    const lanzar = async (pr: PrDeLote) => {
      abierto = Date.now();
      const { fallo, ...r } = await uno(l, pr);
      // La persona lo detuvo mientras tanto.
      if (l.estado !== "trabajando") return;
      l.actuales = l.actuales.filter((x) => x !== pr);
      l.resultados.push({ producto: pr.producto, numero: pr.numero, ...r });
      fallos = fallo ? fallos + 1 : 0;
      if (fallos >= MAX_FALLOS && l.pendientes.length) corte = "fallos";
      guardar();
    };
    for (const pr of l.actuales) void lanzar(pr);
    while (l.estado === "trabajando") {
      const i = corte || l.actuales.length >= l.aLaVez ? -1 : proximo(l);
      if (i < 0 && !l.actuales.length) break;
      const otro = i >= 0 && l.actuales.length > 0;
      l.sinMemoria = otro && !hayMemoria();
      if (i >= 0 && !l.sinMemoria && (!otro || Date.now() - abierto >= pausa)) {
        const disco = statfsSync(path.dirname(d.archivo));
        if (l.pendientes[i]!.modo !== "integrar" && disco.bavail * disco.bsize < MIN_LIBRE) { corte = "disco"; continue; }
        const [pr] = l.pendientes.splice(i, 1);
        l.actuales.push(pr!);
        guardar();
        void lanzar(pr!);
      }
      await new Promise((r) => setTimeout(r, CADA));
    }
    if (l.estado === "trabajando") l.estado = corte ?? "terminado";
    guardar();
  }

  const activo = () => lote?.estado === "trabajando";
  return {
    activo,
    ver: () => lote,
    /** Suma a la fila lo que no esté ya en ella, y la pone en marcha. */
    sumar(cuerpo: unknown) {
      const { prs, ...resto } = PedidoLote.parse(cuerpo);
      const l: LotePrs = activo() ? lote! : { estado: "trabajando", actuales: [], aLaVez: lote?.aLaVez ?? 1, pendientes: [], resultados: [] };
      const esta = (pr: { producto: string; numero: number }) => [...l.actuales, ...l.pendientes].some((x) => x.producto === pr.producto && x.numero === pr.numero);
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
    /** Cuántos van a la vez, ahora y en las próximas filas. Si baja, los que ya van terminan. */
    cuantos(cuerpo: unknown) {
      const { aLaVez } = PedidoALaVez.parse(cuerpo);
      lote ??= { estado: "terminado", actuales: [], aLaVez, pendientes: [], resultados: [] };
      lote.aLaVez = aLaVez;
      guardar();
    },
    /** Sigue una fila detenida, con lo que iba a medias primero. */
    seguir() {
      if (!lote || activo() || !lote.actuales.length && !lote.pendientes.length) return;
      // Otro objeto: lo que quede de la vuelta detenida no se mezcla con ésta.
      lote = { ...lote, estado: "trabajando", actuales: [...lote.actuales], pendientes: [...lote.pendientes], resultados: [...lote.resultados] };
      guardar();
      void recorrer(lote);
    },
    detener() {
      if (!lote || !activo()) return;
      lote.estado = "detenido";
      guardar();
      for (const t of enMarcha) if (SOLO_PR.includes(momentoPr(t)) && momentoPr(t) !== "subiendo") d.parar(t);
    },
    /** Al encender el servicio: sigue donde iba. */
    reanudar() { if (lote && activo()) void recorrer(lote); },
  };
}
