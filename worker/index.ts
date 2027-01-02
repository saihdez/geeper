/**
 * Worker de Geeper: un ejecutor por motor (mpt, voz, render, red, tarjeta), cada uno con concurrencia 1.
 * Uso: pnpm run worker
 */
import { appendFileSync } from "node:fs";
import path from "node:path";
import {
  CambiarDeFila, cambiarDeFila, Espera, esperar, fallar, guardarLatidoWorker, Interrumpido, latido, LATIDO_MS, marcarEtapa, MOTORES, nuevoWorkerId, reclamar,
  recuperarAlArrancar, terminar, TIPOS, type Motor, type Payload, type TipoTrabajo,
} from "@/lib/cola";
import { cargarConfigDeArchivos, configuracionConsola, enviarAhora } from "@/servicios/consola-dimerso/enviar";
import { db, prepararDb } from "@/lib/db";
import { refrescarSiToca } from "@/servicios/estadisticas/refrescar";
import { leerSiToca } from "@/servicios/referentes";
import { mirarSiToca } from "@/servicios/conversacion";
import { revisarSiToca } from "@/servicios/diagnostico";
import { publicarLoQueToca } from "@/servicios/marketing/piloto";
import { guardarFotoSiToca } from "@/lib/reporte-disco";
import { enTrabajo } from "@/lib/proceso";
import { cerrarHuerfanos } from "@/lib/procesos-largos";
import { tapar } from "@/servicios/redes/secretos";
import { respaldarSiToca } from "@/lib/respaldo";
import { ordenarMiCarpeta } from "@/servicios/mi-carpeta";
import { dirProyecto } from "@/lib/rutas";
import { EJECUTORES, rutaLog } from "./ejecutores";
import { mantenerDespierta } from "./despierta";
import { conMedidas, medidasDeLinea, muestrearGpu, type MedidasGpu } from "./telemetria";
import { barrerLeases, esperarVacio, REVISAR_CANCELADOS_MS, tomarCandadoWorker, TOPE_APAGAR_MS, yaNoSonNuestros } from "./sistema";
import { reanudarPendientes } from "@/lib/liberar-mpt";
import { PYTHON_CLIPS } from "@/lib/fuentes";
import { actualizarYtdlp, CADA_SEMANA } from "@/lib/ytdlp-al-dia";
import { revisarPaginas } from "@/lib/vigia-disco";
import { avisoDeTrabajo } from "@/lib/avisos";
import { avisarTelefono, marchaTelefono } from "@/servicios/telefono";
import type { Companera } from "@/servicios/pcs/equipo";
import { ayudando, cerrarPuerta, vigilarPuerta } from "./pcs-puerta";
import { juntarse } from "./pcs-juntar";
import { correrEnOtraPc, pcParaLoQueEspera, puedeSalir } from "./pcs-reparto";
import { correrTaller } from "./pcs-taller";

const workerId = nuevoWorkerId();
let apagando = false;
const enCurso = new Map<string, AbortController>();
/** Las filas que están trabajando en esta PC, y las otras PC que hacen algo nuestro. */
const filasAqui = new Set<Motor>();
const pcsEnUso = new Set<string>();

function hora() {
  return new Date().toLocaleTimeString("es-MX", { hour12: false });
}

function avisar(msg: string) {
  console.log(`[worker ${hora()}] ${msg}`);
}

const mensaje = (e: unknown) => (e instanceof Error ? e.message.split("\n")[0] : String(e));

/** Cada cuánto se mira si toca el respaldo diario (respaldarSiToca hace uno cada 20 h). */
const REVISAR_RESPALDO_MS = 60 * 60 * 1000;
let respaldando = false;

/** Respaldo diario (SEG-03): nunca tumba el worker ni corre dos a la vez. */
async function respaldoSiToca() {
  if (respaldando || apagando) return;
  respaldando = true;
  try {
    // Con la conexión de Prisma: abrir otra (otra copia de SQLite) en este proceso soltaría sus candados.
    const r = await respaldarSiToca({ vaciar: (sql) => db.$executeRawUnsafe(sql) });
    if (r) {
      avisar(`Copia de seguridad del ${r.fecha} lista${r.copia ? ` (también en ${r.copia.ruta})` : " (sólo la base)"}`);
      if (r.error) avisar(r.error);
    }
  } catch (e) {
    avisar(`No se pudo hacer la copia de seguridad: ${mensaje(e)} (se vuelve a probar en una hora)`);
  } finally {
    respaldando = false;
  }
}

/** Cada cuánto se mira si el piloto tiene algo aprobado cuya hora llegó (src/servicios/marketing/piloto.ts). */
const REVISAR_PILOTO_MS = 60 * 1000;
let publicandoPiloto = false;

/** Publica lo aprobado en «Aprueba la semana» cuando llega su hora. Sólo red: no toma la tarjeta. */
async function pilotoSiToca() {
  if (publicandoPiloto || apagando) return;
  publicandoPiloto = true;
  try {
    const n = await publicarLoQueToca();
    if (n) avisar(`Piloto: ${n} publicación(es) aprobada(s) a la fila`);
  } catch (e) {
    avisar(`El piloto no pudo revisar las publicaciones aprobadas: ${tapar(mensaje(e) ?? "")} (se vuelve a probar en 1 min)`);
  } finally {
    publicandoPiloto = false;
  }
}

/** Cada cuánto se mira si toca visitar las páginas de «En línea» (src/lib/vigia.ts decide cuáles). */
const REVISAR_PAGINAS_MS = 60 * 1000;
let visitando = false;

async function paginasSiToca() {
  if (visitando || apagando) return;
  visitando = true;
  try {
    for (const c of (await revisarPaginas()).cambios) {
      const texto = `${c.nombre} ${c.estado === "caida" ? "no abre" : "volvió a abrir"}`;
      avisar(`En línea: ${texto}`);
      void avisarTelefono(texto, c.estado === "caida" ? "error" : "ok");
    }
  } catch (e) {
    avisar(`No se pudieron revisar las páginas en línea: ${mensaje(e)} (se vuelve a probar en 1 min)`);
  } finally {
    visitando = false;
  }
}

/** Cada cuánto se mira si a la página de algún negocio le toca su revisión semanal (src/servicios/diagnostico.ts). */
const REVISAR_DIAGNOSTICO_MS = 30 * 60 * 1000;
let diagnosticando = false;

async function diagnosticoSiToca() {
  // Abre un navegador: espera a que no haya ningún trabajo.
  if (diagnosticando || apagando || enCurso.size) return;
  diagnosticando = true;
  try {
    const r = await revisarSiToca();
    if (r) avisar(`Revisión semanal de «${r.nombre}»${r.empeoro ? `: ${r.empeoro} cosa(s) dejaron de estar bien` : " lista"}`);
  } catch (e) {
    avisar(`No se pudo hacer la revisión semanal de las páginas: ${mensaje(e)} (se vuelve a probar en 30 min)`);
  } finally {
    diagnosticando = false;
  }
}

/** Cada cuánto se mira si a un tema de «Qué pregunta la gente» le toca su vuelta semanal (sólo red, sin tarjeta). */
const REVISAR_TEMAS_MS = 30 * 60 * 1000;
let mirandoTema = false;

async function temasSiToca() {
  if (mirandoTema || apagando || enCurso.size) return;
  mirandoTema = true;
  try {
    const c = await mirarSiToca();
    if (c) avisar(`Qué pregunta la gente: al día «${c.tema}»`);
  } catch (e) {
    avisar(`No se pudo mirar qué pregunta la gente: ${mensaje(e)} (se vuelve a probar en 30 min)`);
  } finally {
    mirandoTema = false;
  }
}

/** Cada cuánto se mira si toca poner al día yt-dlp (ytdlp-al-dia.ts: una vez por semana). */
const REVISAR_YTDLP_MS = 60 * 60 * 1000;

async function ytdlpSiToca() {
  if (apagando || enCurso.size) return; // sin trabajos: alguno podría estar bajando un video
  await actualizarYtdlp(PYTHON_CLIPS, CADA_SEMANA, avisar).catch((e: unknown) => avisar(`No se pudo revisar yt-dlp: ${mensaje(e)}`));
}

/** Cada cuánto se copia lo nuevo a «Mis creaciones de Geeper» (src/servicios/mi-carpeta.ts). */
const ORDENAR_CARPETA_MS = 2 * 60 * 1000;

async function carpetaSiToca() {
  if (apagando) return;
  try {
    await ordenarMiCarpeta();
  } catch (e) {
    avisar(`No se pudo ordenar «Mis creaciones»: ${mensaje(e)} (se vuelve a probar en 2 min)`);
  }
}

/** Cada cuánto se mira si toca leer las cifras de las redes (refrescarSiToca lee cada 6 h). */
const REVISAR_ESTADISTICAS_MS = 15 * 60 * 1000;
let midiendo = false;

/**
 * Cifras de los videos publicados (PUBLICAR.md §14). Va por fuera de la cola: es sólo red, no toma el
 * candado de la tarjeta ni ocupa la fila «red», así no frena ninguna publicación ni trabajo.
 */
async function estadisticasSiToca() {
  if (midiendo || apagando) return;
  midiendo = true;
  try {
    const r = await refrescarSiToca();
    if (r && !r.omitido) {
      const fallas = r.cuentas.filter((c) => c.error).length;
      avisar(`Cifras de las redes: ${r.leidas} video(s) al día${fallas ? `, ${fallas} cuenta(s) sin leer` : ""}`);
    }
  } catch (e) {
    avisar(`No se pudieron leer las cifras de las redes: ${tapar(mensaje(e) ?? "")} (se vuelve a probar más tarde)`);
  }
  try {
    // La foto de la semana va después de leer, y también sin internet (con la última cifra guardada).
    if (await guardarFotoSiToca()) avisar("Apartadas las cifras de la semana para compararlas la que viene");
  } catch (e) {
    avisar(`No se pudieron apartar las cifras de la semana: ${mensaje(e) ?? ""}`);
  } finally {
    midiendo = false;
  }
}

/** Cada cuánto se mira si a alguna marca le toca la lectura semanal de «Qué funciona» (sólo red, sin tarjeta). */
const REVISAR_REFERENTES_MS = 20 * 60 * 1000;
let leyendoReferentes = false;

async function referentesSiToca() {
  if (leyendoReferentes || apagando) return;
  leyendoReferentes = true;
  try {
    const r = await leerSiToca();
    if (r) avisar(`Qué funciona: al día lo de ${r.nombre}${r.cambio ? " (algo cambió)" : ""}`);
  } catch (e) {
    avisar(`No se pudo leer qué funciona en otras cuentas: ${mensaje(e)} (se vuelve a probar más tarde)`);
  } finally {
    leyendoReferentes = false;
  }
}

/** Con `pc`, el trabajo corre en esa otra computadora (pcs-reparto.ts); lo demás es igual. */
async function correrUno(motor: Motor, pc: Companera | null = null): Promise<boolean> {
  const t = await reclamar(motor, workerId, pc ? puedeSalir : undefined);
  if (!t) return false;
  if (!pc) filasAqui.add(motor);
  let logAbs: string | undefined;
  // Medidas de la tarjeta que imprimen los scripts (cargado_s, vram_pico_gb…): van al resultado (GPU-10).
  const medidas: MedidasGpu = {};
  const escribir = (linea: string) => {
    medidasDeLinea(linea, medidas);
    if (!logAbs) return;
    try {
      // Ningún token llega al log (PUBLICAR.md §6).
      appendFileSync(logAbs, `${hora()} ${tapar(linea)}\n`);
    } catch {
      /* el log no debe tumbar el trabajo */
    }
  };
  const ctrl = new AbortController();
  enCurso.set(t.id, ctrl);
  // Reclamado justo mientras se apagaba: se corta ya para que el apagado no lo espere entero.
  if (apagando) ctrl.abort();
  let pulso: ReturnType<typeof setInterval> | undefined;
  let tele: ReturnType<typeof muestrearGpu> | undefined;
  let proyecto: Awaited<ReturnType<typeof db.proyecto.findUnique>> = null;
  const registrarFallo = async function (e: unknown) {
    const msg = e instanceof Error ? (e.stack ?? e.message) : String(e);
    escribir(`!! ${msg}`);
    if (apagando) await fallar(t.id, workerId, "Interrumpido: el worker se apagó a mitad. Relánzalo cuando quieras.", "interrumpido");
    else if (e instanceof Interrumpido) await fallar(t.id, workerId, e.message, "interrumpido");
    else if (!ctrl.signal.aborted) {
      await fallar(t.id, workerId, tapar(e instanceof Error ? e.message : String(e)));
      // Una publicación fallida no cambia el estado del proyecto (el render sigue entregado), y lo que está en la papelera no vuelve a la lista.
      if (proyecto && t.motor !== "red") await db.proyecto.updateMany({ where: { id: proyecto.id, estado: { not: "papelera" } }, data: { estado: "fallido" } }).catch(() => undefined);
    }
    avisar(`${motor}: ${t.tipo} ${t.id} ${ctrl.signal.aborted ? "detenido" : "falló"}: ${e instanceof Error ? e.message.split("\n")[0] : e}`);
    if (!ctrl.signal.aborted) decirAlTelefono("fallido", tapar(mensaje(e) ?? "").split("\n")[0]!);
  };
  /** Al teléfono va cómo terminó la cadena, no cada paso. */
  const decirAlTelefono = (estado: "hecho" | "fallido", error: string | null = null) => {
    const a = avisoDeTrabajo({ id: t.id, nombre: TIPOS[t.tipo as TipoTrabajo].nombre, estado, error, terminado: null, proyecto });
    if (a) void avisarTelefono(a.texto, estado === "hecho" ? "ok" : "error");
  };

  try {
    const log = await rutaLog({ ...t, payload: t.payload as Payload });
    logAbs = log.abs;
    await db.trabajo.update({ where: { id: t.id }, data: { log: log.rel } });
    avisar(`${motor}: empieza ${t.tipo} ${t.id}`);
    void marchaTelefono(TIPOS[t.tipo as TipoTrabajo].nombre);
    escribir(`== ${t.tipo} (${t.id}), intento ${t.intentos}, worker ${workerId}`);
    pulso = setInterval(() => {
      latido(t.id, workerId).then(
        (sigue) => {
          if (!sigue && !ctrl.signal.aborted) {
            escribir("El trabajo ya no está corriendo (cancelado o en pausa): se detiene");
            ctrl.abort();
          }
        },
        // Un fallo de la base (bloqueo largo, disco lleno) no tumba el worker: el latido reintenta.
        (e: unknown) => escribir(`(el latido no pudo escribir en la base: ${mensaje(e)}; se reintenta)`),
      );
    }, LATIDO_MS);
    proyecto = t.proyectoId ? await db.proyecto.findUnique({ where: { id: t.proyectoId } }) : null;
    // Todo trabajo de tarjeta: nvidia-smi cada 5 s en un CSV junto al registro y el pico en el resultado (GPU-10).
    if (t.usaGpu && !pc) tele = muestrearGpu(path.join(path.dirname(logAbs), `${t.id}-telemetria.csv`));
    // Dentro de enTrabajo, cancelar llega a todo correr() del ejecutor, aunque no reciba la señal (WRK-05).
    const salida = await enTrabajo(ctrl.signal, () => (pc ? correrEnOtraPc.bind(null, pc) : EJECUTORES[t.tipo as TipoTrabajo])(
      { id: t.id, tipo: t.tipo, motor: t.motor, proyectoId: t.proyectoId, payload: t.payload as Payload },
      {
        dir: proyecto ? dirProyecto(proyecto.slug) : dirProyecto("sistema"),
        log: escribir,
        signal: ctrl.signal,
        etapa: async (e, p) => {
          escribir(`— ${e}`);
          // La etapa es sólo informativa: si la base falla, el trabajo sigue.
          await marcarEtapa(t.id, e, p).catch((err: unknown) => escribir(`(no se pudo anotar la etapa: ${mensaje(err)})`));
        },
      },
    ));
    const resultado = conMedidas(salida.resultado, { ...medidas, ...tele?.parar() });
    await terminar(t.id, workerId, resultado, salida.siguiente && { ...salida.siguiente, proyectoId: t.proyectoId });
    escribir(`== hecho${salida.siguiente ? `; sigue ${salida.siguiente.tipo}` : ""}`);
    avisar(`${motor}: terminó ${t.tipo} ${t.id}`);
    if (!salida.siguiente) decirAlTelefono("hecho");
  } catch (e) {
    if (e instanceof Espera && !apagando && !ctrl.signal.aborted) {
      // Espera algo externo (VPN, cuota): vuelve a la cola sin gastar el intento.
      escribir(`.. ${e.etapa}; vuelve a la cola hasta ${e.hasta.toISOString()}`);
      await esperar(t.id, workerId, e.hasta, e.etapa);
      avisar(`${motor}: ${t.tipo} ${t.id} en espera: ${tapar(e.etapa)}`);
      return true;
    }
    if (e instanceof CambiarDeFila && !apagando && !ctrl.signal.aborted) {
      // Espera la tarjeta: sigue en otra fila para no frenar los trabajos de CPU de ésta (GPU-06).
      escribir(`.. ${e.etapa}; pasa a la fila «${e.motor}»`);
      await cambiarDeFila(t.id, workerId, e.motor, e.etapa);
      avisar(`${motor}: ${t.tipo} ${t.id} pasa a la fila ${e.motor}`);
      return true;
    }
    await registrarFallo(e);
  } finally {
    tele?.parar();
    clearInterval(pulso);
    enCurso.delete(t.id);
    if (!pc) filasAqui.delete(motor);
    if (!enCurso.size) void marchaTelefono(null);
  }
  return true;
}

async function bucle(motor: Motor) {
  while (!apagando) {
    let hubo = false;
    try {
      hubo = await correrUno(motor);
    } catch (e) {
      avisar(`${motor}: error del ejecutor: ${e instanceof Error ? e.message : e}`);
    }
    if (!hubo) await new Promise((r) => setTimeout(r, 1500));
  }
}

/** Cada cuánto se mira si algo que espera aquí lo puede hacer otra computadora del equipo. */
const REPARTIR_MS = 4000;

async function bucleReparto() {
  while (!apagando) {
    try {
      const r = await pcParaLoQueEspera((m) => filasAqui.has(m as Motor), pcsEnUso);
      if (r && !apagando) {
        const { id } = r.pc.ficha;
        pcsEnUso.add(id);
        void correrUno(r.motor as Motor, r.pc)
          .catch((e: unknown) => avisar(`Computadoras: ${mensaje(e)}`))
          .finally(() => pcsEnUso.delete(id));
      }
    } catch (e) {
      avisar(`Computadoras: no se pudo repartir: ${mensaje(e)}`);
    }
    await new Promise((r) => setTimeout(r, REPARTIR_MS));
  }
}

async function main() {
  // Dentro de gpu-lock (GPU_LOCK_ACTIVE=1), cada gpu-lock que lance el worker pasaría sin esperar y los
  // trabajos de tarjeta correrían a la vez (GPU-11). No se quita la variable: se avisa y no se sigue.
  if (process.env.GPU_LOCK_ACTIVE === "1") {
    avisar("Se lanzó dentro de gpu-lock (GPU_LOCK_ACTIVE=1): así no se respetaría el turno de la tarjeta. Lánzalo sin gpu-lock.");
    process.exit(1);
  }
  // Un worker por cola: con dos, habría dos trabajos de CPU por fila y uno podría correr código viejo (WRK-10).
  const espera = Number(process.env.GEEPER_WORKER_ESPERA_MS) || undefined;
  const turno = await tomarCandadoWorker({ esperaMs: espera });
  if ("otro" in turno) {
    avisar(`Ya hay otro worker atendiendo esta cola${turno.otro ? ` (proceso ${turno.otro})` : ""}. Ciérralo antes de abrir otro; éste no arranca.`);
    process.exit(1);
  }
  await prepararDb();
  // Para avisar a la consola Dimerso cuando termina una publicación (sólo las GEEPER_CONSOLA_*).
  if (cargarConfigDeArchivos().length) avisar("Consola Dimerso configurada: las publicaciones le avisan al terminar.");
  // Al arrancar, la consola recibe el resumen al día enseguida (sin esperar al próximo guardado). No bloquea.
  if (configuracionConsola()) {
    enviarAhora().then(
      (e) => { if (e && !e.ok) avisar(`No se pudo poner al día la consola Dimerso: ${e.mensaje}`); },
      (e: unknown) => avisar(`No se pudo poner al día la consola Dimerso: ${mensaje(e)}`),
    );
  }
  const r = await recuperarAlArrancar();
  avisar(`id ${workerId}. ${r.reinicio.hubo ? "REINICIO DETECTADO: " + r.reinicio.motivo : "Sin reinicio desde la última corrida"}.`);
  if (r.interrumpidos || r.reencolados) avisar(`Recuperación: ${r.interrumpidos} interrumpidos (esperan que los relances), ${r.reencolados} devueltos a la cola`);
  // ComfyUI o Wan2GP de un worker anterior que murió sin cerrarlos: tienen la tarjeta tomada (WRK-04).
  const huerfanos = cerrarHuerfanos(avisar);
  if (huerfanos.length) avisar(`Cerrados ${huerfanos.length} proceso(s) de tarjeta sin dueño: ${huerfanos.join(", ")}`);
  await guardarLatidoWorker();
  void respaldoSiToca();
  const vigiaRespaldo = setInterval(() => void respaldoSiToca(), REVISAR_RESPALDO_MS);
  void estadisticasSiToca();
  const vigiaEstadisticas = setInterval(() => void estadisticasSiToca(), REVISAR_ESTADISTICAS_MS);
  const vigiaReferentes = setInterval(() => void referentesSiToca(), REVISAR_REFERENTES_MS);
  const vigiaCarpeta = setInterval(() => void carpetaSiToca(), ORDENAR_CARPETA_MS);
  const vigiaTemas = setInterval(() => void temasSiToca(), REVISAR_TEMAS_MS);
  const vigiaDiagnostico = setInterval(() => void diagnosticoSiToca(), REVISAR_DIAGNOSTICO_MS);
  const vigiaPiloto = setInterval(() => void pilotoSiToca(), REVISAR_PILOTO_MS);
  // También al arrancar: si el motor se reinicia seguido, el reloj de abajo no llega a sonar.
  void paginasSiToca();
  const vigiaPaginas = setInterval(() => void paginasSiToca(), REVISAR_PAGINAS_MS);
  void ytdlpSiToca();
  const vigiaYtdlp = setInterval(() => void ytdlpSiToca(), REVISAR_YTDLP_MS);
  // Lo de MPT que Wan dejó parado (liberar-mpt.ts) si el worker se cortó a mitad.
  void reanudarPendientes();
  // Cada 15 s: un trabajo corto no llega a pedirlo.
  const vigiaDespierta = setInterval(() => mantenerDespierta(enCurso.size > 0 || ayudando(), avisar), 15_000);
  const vigiaJuntar = setInterval(() => void juntarse(avisar).catch((e: unknown) => avisar(`Computadoras: ${mensaje(e)}`)), 8000);
  const vigiaPuerta = setInterval(() => void vigilarPuerta(avisar).catch((e: unknown) => avisar(`Computadoras: ${mensaje(e)}`)), 3000);
  const latidoSistema = setInterval(() => {
    guardarLatidoWorker().catch((e: unknown) => avisar(`No se pudo guardar el latido del worker: ${mensaje(e)} (se reintenta en ${LATIDO_MS / 1000} s)`));
    barrerLeases(enCurso.keys(), workerId).then(
      ({ recuperados, perdidos }) => {
        if (recuperados) avisar(`${recuperados} trabajo(s) con lease vencido recuperados`);
        for (const id of perdidos) enCurso.get(id)?.abort();
      },
      (e: unknown) => avisar(`No se pudo revisar los leases vencidos: ${mensaje(e)} (se reintenta en ${LATIDO_MS / 1000} s)`),
    );
  }, LATIDO_MS);
  const vigiaCancelados = setInterval(() => {
    if (!enCurso.size) return;
    yaNoSonNuestros(enCurso.keys(), workerId).then(
      (ids) => {
        for (const id of ids) {
          const c = enCurso.get(id);
          if (c && !c.signal.aborted) {
            avisar(`${id}: cancelado o en pausa; se detiene`);
            c.abort();
          }
        }
      },
      () => undefined, // el latido de cada trabajo lo vuelve a mirar
    );
  }, REVISAR_CANCELADOS_MS);
  const apagar = async (senal: string) => {
    if (apagando) return;
    apagando = true;
    avisar(`${senal}: apagando; los trabajos en curso quedan «interrumpidos»`);
    for (const c of enCurso.values()) c.abort();
    clearInterval(latidoSistema);
    clearInterval(vigiaCancelados);
    clearInterval(vigiaRespaldo);
    clearInterval(vigiaEstadisticas);
    clearInterval(vigiaReferentes);
    clearInterval(vigiaPiloto);
    clearInterval(vigiaYtdlp);
    clearInterval(vigiaTemas);
    clearInterval(vigiaDiagnostico);
    clearInterval(vigiaPaginas);
    clearInterval(vigiaCarpeta);
    clearInterval(vigiaDespierta);
    clearInterval(vigiaPuerta);
    clearInterval(vigiaJuntar);
    mantenerDespierta(false, avisar);
    // Se espera a que cada trabajo cortado termine (sus procesos salieron, p. ej. gpu-solo ya volvió a
    // encender la IA de MPT, y quedó anotado «interrumpido»), con un tope de 12 s (WRK-07).
    const [vacio] = await Promise.all([esperarVacio(enCurso), Promise.race([cerrarPuerta(), new Promise((ok) => setTimeout(ok, TOPE_APAGAR_MS))])]);
    if (!vacio) avisar(`${enCurso.size} trabajo(s) no terminaron en ${TOPE_APAGAR_MS / 1000} s: se sale igual`);
    process.exit(0);
  };
  process.on("SIGINT", () => void apagar("SIGINT"));
  process.on("SIGTERM", () => void apagar("SIGTERM"));
  // Cerrar la ventana de la terminal manda SIGHUP: sin esto el worker moría sin apagar sus procesos.
  process.on("SIGHUP", () => void apagar("SIGHUP"));
  avisar(`Ejecutores: ${MOTORES.join(", ")}. Datos en ${path.dirname(dirProyecto("x"))}`);
  await Promise.all([...MOTORES.map((m) => bucle(m)), bucleReparto()]);
}

// Una promesa rechazada sin atender no debe tumbar el worker entero (y con él hasta 4 trabajos).
process.on("unhandledRejection", (e) => avisar(`AVISO: error sin atender (el worker sigue): ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`));

// El mismo programa, lanzado por la puerta para hacer un solo trabajo de otra computadora (pcs-taller.ts).
const taller = process.argv.indexOf("--taller");

(taller > 0 ? correrTaller(process.argv[taller + 1]!) : main()).catch((e: unknown) => {
  avisar(`No pudo arrancar: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
  process.exit(1);
});
