"use client";
/**
 * Con la persona en otra ventana: el avance va en el título de la pestaña (y en la barra de tareas) y, al terminar, sale
 * un aviso del sistema que lleva al resultado. Mientras graba la pantalla no sale nada: se diría encima de su video.
 */
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Aviso } from "@/lib/avisos";
import { queTermino, tituloConAvance } from "@/lib/avisar-afuera";
import { crearSondeo } from "@/lib/sondeo";
import { pedir } from "./comun";
import { Fila, Interruptor } from "./media-piezas";
import type { DatosTareas } from "./trabajos-flotantes";
import { useRecordar } from "./use-recordar";

const CLAVE = "geeper:avisar-afuera";
/** Lo tiene, compartido, cada ventana de Geeper que la persona está usando. El navegador lo suelta solo si se cierra. */
const PRESENTE = "geeper:presente";
/** Lo tiene el grabador de pantalla mientras graba. */
export const GRABANDO = "geeper:grabando";

const afuera = () => document.hidden || !document.hasFocus();
/** Chrome en Android no deja avisar desde una página, y Safari en iPhone no trae Notification. */
const puedeAvisar = () => typeof window !== "undefined" && "Notification" in window && !/Android/i.test(navigator.userAgent);

/** Marca algo que vale para todas las ventanas de Geeper, hasta que se llame a lo que devuelve. */
export function marcar(nombre: string): () => void {
  let soltar = () => {};
  const hasta = new Promise<void>((listo) => { soltar = listo; });
  void navigator.locks?.request(nombre, { mode: "shared" }, () => hasta).catch(() => undefined);
  return soltar;
}

/** Si usa otra ventana de Geeper ya lo ve ahí; si graba, el aviso saldría en su video. */
async function mejorCallar(): Promise<boolean> {
  const q = await navigator.locks?.query().catch(() => null);
  return !!q?.held?.some((l) => l.name === PRESENTE || l.name === GRABANDO);
}

function usePermiso() {
  const [activo, setActivo] = useRecordar<boolean>(CLAVE, true);
  // null hasta saberlo: el servidor no conoce el permiso.
  const [permiso, setPermiso] = useState<NotificationPermission | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- sólo el navegador sabe si dio permiso
  useEffect(() => { if (puedeAvisar()) setPermiso(Notification.permission); }, []);
  /** El navegador sólo pregunta si viene de un toque. */
  async function encender() {
    setActivo(true);
    setPermiso(await Notification.requestPermission());
  }
  return { activo, setActivo, permiso, encender };
}

/** No dibuja nada; va una vez en el layout. */
export function AvisarAfuera() {
  const t = useTranslations("flotantes");
  const { push } = useRouter();
  const [activo] = useRecordar<boolean>(CLAVE, true);
  const estado = useRef({ t, push, activo });
  useEffect(() => { estado.current = { t, push, activo }; });

  useEffect(() => {
    let parar: (() => void) | null = null;
    let soltar: (() => void) | null = null;

    function decir(texto: string, enlace: string, tag: string) {
      try {
        // Con el mismo `tag`, dos ventanas de Geeper muestran un solo aviso.
        const n = new Notification("Geeper", { body: texto, tag });
        n.onclick = () => { window.focus(); estado.current.push(enlace); n.close(); };
      } catch { /* este navegador no deja avisar desde una página */ }
    }

    async function contar(ids: string[]) {
      if (!estado.current.activo || !puedeAvisar() || Notification.permission !== "granted" || await mejorCallar()) return;
      const todos = await pedir<Aviso[]>("/api/avisos").catch(() => [] as Aviso[]);
      const nuevos = todos.filter((a) => ids.some((id) => a.id === `trabajo:${id}`));
      if (nuevos.length === 1) decir(nuevos[0]!.texto, nuevos[0]!.enlace ?? "/trabajos", nuevos[0]!.id);
      else if (nuevos.length) decir(estado.current.t("terminaronVarias", { n: nuevos.length }), "/trabajos", nuevos.map((a) => a.id).sort().join());
    }

    function salir() {
      soltar?.();
      soltar = null;
      if (parar) return;
      const base = document.title;
      let puesto = base;
      let antes: DatosTareas["trabajos"] = [];
      const sondeo = crearSondeo<DatosTareas>({
        url: "/api/trabajos/activos",
        intervalo: (d) => (d?.trabajos.some((x) => x.estado === "corriendo") ? 5000 : 20_000),
        visibilidad: null, // justamente con la pestaña oculta
        alError: () => undefined,
        alDatos: ({ trabajos }) => {
          const ids = queTermino(antes, trabajos);
          antes = trabajos;
          // Si otro cambió el título mientras tanto (el reloj del grabador), no se le pisa.
          if (document.title === puesto) document.title = puesto = tituloConAvance(base, trabajos);
          if (ids.length) void contar(ids);
        },
      });
      sondeo.iniciar();
      parar = () => {
        sondeo.detener();
        if (document.title === puesto) document.title = base;
      };
    }
    function volver() {
      parar?.();
      parar = null;
      soltar ??= marcar(PRESENTE);
    }
    const mirar = () => (afuera() ? salir() : volver());

    mirar();
    window.addEventListener("focus", mirar);
    window.addEventListener("blur", mirar);
    document.addEventListener("visibilitychange", mirar);
    return () => {
      window.removeEventListener("focus", mirar);
      window.removeEventListener("blur", mirar);
      document.removeEventListener("visibilitychange", mirar);
      parar?.();
      soltar?.();
    };
  }, []);
  return null;
}

/** En el recuadro de tareas, con algo en marcha: se ofrece una vez, cuando sirve. */
export function OfrecerAviso() {
  const t = useTranslations("flotantes");
  const { activo, setActivo, permiso, encender } = usePermiso();
  if (!activo || permiso !== "default") return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-borde py-2 text-xs">
      <span className="min-w-0 flex-1 basis-40">{t("avisarPregunta")}</span>
      <button type="button" className="boton px-2.5! py-1! text-xs!" onClick={() => setActivo(false)}>{t("avisarNo")}</button>
      <button type="button" className="boton boton-primario px-2.5! py-1! text-xs!" onClick={() => void encender()}>{t("avisarSi")}</button>
    </div>
  );
}

/** En Configuración → General. */
export function FilaAvisarAfuera() {
  const t = useTranslations("flotantes");
  const { activo, setActivo, permiso, encender } = usePermiso();
  if (permiso === null) return null;
  return (
    <Fila titulo={t("avisarTitulo")} ayuda={t(permiso === "denied" ? "avisarBloqueado" : "avisarAyuda")}>
      <Interruptor etiqueta={t("avisarTitulo")} activo={activo && permiso === "granted"} cambiar={(v) => (v ? void encender() : setActivo(false))} />
    </Fila>
  );
}
