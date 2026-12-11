"use client";
/**
 * Geeper en la web (docs/WEB.md): antes de mostrar la interfaz, comprueba que el service worker esté a cargo
 * (guarda la web para usarla sin internet y le pasa los pedidos al motor), que esta web esté conectada con
 * la PC y que el Geeper de la PC responda. Sólo se monta en el build de la web.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Aviso } from "./comun";
import { BASE_WEB, enPc, INSTALADOR_LINUX, INSTALADOR_MAC, INSTALADOR_WINDOWS, PUERTO_PUERTA, sistemaDelNavegador, type Sistema } from "@/lib/web";

const CLAVE = "geeper-web-clave";
/** Ya hubo una conexión buena desde esta web: no hace falta el toque para el permiso de red local. */
const YA_CONECTO = "geeper-web-ya-conecto";
const PUERTA = `http://127.0.0.1:${PUERTO_PUERTA}`;

type Paso = "cargando" | "sin-navegador" | "sin-clave" | "permiso" | "buscando" | "sin-motor" | "clave-vieja" | "listo";

/** Lo que la web hace con el resultado de preguntarle a la puerta (función pura). */
export function pasoTrasEstado(r: { ok: boolean; status: number } | "sin-respuesta"): Paso {
  if (r === "sin-respuesta") return "sin-motor";
  if (r.ok) return "listo";
  return r.status === 401 ? "clave-vieja" : "sin-motor";
}

/** Saca la clave de «#vincular=…» (la deja el motor al emparejar). Null si no viene. */
export function claveDelFragmento(hash: string): string | null {
  const m = /(?:^#|&)vincular=([A-Za-z0-9_-]{20,200})(?:&|$)/.exec(hash);
  return m ? m[1]! : null;
}

const nada = () => () => {};
/** El sistema de la persona; al armar la página (sin navegador) es «otro» y se muestran los dos botones. */
function useSistema(): Sistema {
  return useSyncExternalStore(
    nada,
    () => sistemaDelNavegador((navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform, navigator.userAgent),
    () => "otro",
  );
}

/** Los botones de descarga: primero el del sistema de la persona; el otro queda como enlace. */
function BotonesDescarga() {
  const sistema = useSistema();
  const win = (
    <a key="win" className="boton boton-primario inline-block" href={INSTALADOR_WINDOWS} download>
      Descargar e instalar Geeper (Windows)
    </a>
  );
  const mac = (
    <a key="mac" className="boton boton-primario inline-block" href={INSTALADOR_MAC} download>
      Descargar e instalar Geeper (Mac)
    </a>
  );
  const linux = (
    <a key="linux" className="boton boton-primario inline-block" href={INSTALADOR_LINUX} download>
      Descargar Geeper (Linux)
    </a>
  );
  const enlace = (href: string, texto: string) => (
    <a className="text-xs underline text-tenue" href={href} download>
      {texto}
    </a>
  );
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        {sistema === "windows" && <>{win}{enlace(INSTALADOR_MAC, "¿Usas Mac? Descárgalo aquí")}{enlace(INSTALADOR_LINUX, "¿Usas Linux? Descárgalo aquí")}</>}
        {sistema === "mac" && <>{mac}{enlace(INSTALADOR_WINDOWS, "¿Usas Windows? Descárgalo aquí")}{enlace(INSTALADOR_LINUX, "¿Usas Linux? Descárgalo aquí")}</>}
        {sistema === "linux" && <>{linux}{enlace(INSTALADOR_WINDOWS, "¿Usas Windows? Descárgalo aquí")}{enlace(INSTALADOR_MAC, "¿Usas Mac? Descárgalo aquí")}</>}
        {sistema === "otro" && <>{win}{mac}{linux}</>}
      </div>
      <ul className="list-disc space-y-1 pl-5 text-xs text-tenue">
        {(sistema === "windows" || sistema === "otro") && <li>Windows: si avisa que no reconoce el programa, toca «Más información» y «Ejecutar de todas formas».</li>}
        {(sistema === "mac" || sistema === "otro") && (
          <li>
            Mac (con chip Apple, M1 o más nuevo): arrastra Geeper a Aplicaciones. La primera vez, clic derecho sobre Geeper → «Abrir» → «Abrir». Si
            dice que no se puede abrir, ve a Ajustes del Sistema → Privacidad y seguridad → «Abrir igualmente».
          </li>
        )}
        {(sistema === "linux" || sistema === "otro") && (
          <li>
            Linux: haz clic derecho sobre el archivo descargado → Propiedades → «Permitir ejecutar como programa» y ábrelo. Si prefieres que quede en el
            menú de aplicaciones, ejecuta en una terminal: <span className="font-mono">bash instalar-linux.sh</span> (viene en la página de la descarga).
          </li>
        )}
      </ul>
    </div>
  );
}

/** Para quien todavía no tiene Geeper en la PC, o tiene uno viejo que no conoce esta web. */
function Descargar({ titulo }: { titulo: string }) {
  return (
    <section className="space-y-2 rounded-lg border border-borde p-4">
      <h2 className="text-sm font-semibold">{titulo}</h2>
      <p className="text-sm text-tenue">
        Descárgalo e instálalo (también sirve para ponerlo al día; tus videos no se tocan). Después ábrelo y vuelve a esta página.
      </p>
      <BotonesDescarga />
    </section>
  );
}

async function permisoRedLocal(): Promise<PermissionState | "desconocido"> {
  try {
    return (await navigator.permissions.query({ name: "local-network-access" as PermissionName })).state;
  } catch {
    return "desconocido";
  }
}

export function MotorWeb({ children }: { children: React.ReactNode }) {
  const [paso, setPaso] = useState<Paso>("cargando");
  const [nueva, setNueva] = useState<ServiceWorker | null>(null);

  /** Pregunta a la puerta desde la página (no desde el service worker): así Chrome puede pedir el permiso. */
  const probar = useCallback(async () => {
    const clave = localStorage.getItem(CLAVE);
    if (!clave) return setPaso("sin-clave");
    setPaso((p) => (p === "listo" ? p : "buscando"));
    let r: { ok: boolean; status: number } | "sin-respuesta";
    try {
      const resp = await fetch(`${PUERTA}/puerta/estado`, {
        headers: { authorization: `Bearer ${clave}` },
        cache: "no-store",
        // @ts-expect-error: opción de Chrome para la red local (Local Network Access); los demás la ignoran.
        targetAddressSpace: "loopback",
      });
      r = { ok: resp.ok, status: resp.status };
    } catch {
      r = "sin-respuesta";
    }
    const siguiente = pasoTrasEstado(r);
    if (siguiente === "listo") localStorage.setItem(YA_CONECTO, "1");
    setPaso(siguiente);
  }, []);

  // Sin motor, se vuelve a buscar sola cada 5 s (la persona puede estar abriendo Geeper).
  useEffect(() => {
    if (paso !== "sin-motor") return;
    const t = setTimeout(() => void probar(), 5000);
    return () => clearTimeout(t);
  }, [paso, probar]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) {
      void Promise.resolve().then(() => setPaso("sin-navegador"));
      return;
    }
    const sw = navigator.serviceWorker;
    const habiaControlador = !!sw.controller;
    let cancelado = false;

    // La clave que deja el motor al emparejar: se guarda y se borra de la dirección. También si la web ya
    // estaba abierta y sólo cambió el fragmento.
    const tomarClave = () => {
      const clave = claveDelFragmento(window.location.hash);
      if (!clave) return false;
      localStorage.setItem(CLAVE, clave);
      history.replaceState(null, "", window.location.pathname + window.location.search);
      return true;
    };
    tomarClave();
    const alCambiarFragmento = () => {
      if (tomarClave()) void seguir();
    };
    window.addEventListener("hashchange", alCambiarFragmento);

    const alCambiarControlador = () => {
      // Al tocar «Actualizar» la versión nueva toma el control: se recarga con ella.
      if (habiaControlador) window.location.reload();
      else void seguir();
    };
    sw.addEventListener("controllerchange", alCambiarControlador);

    async function seguir() {
      if (cancelado || !sw.controller) return;
      const guardada = localStorage.getItem(CLAVE);
      if (guardada) sw.controller.postMessage({ tipo: "clave", clave: guardada });
      // Una dirección profunda abierta la primera vez pasó por 404.html, que la dejó en «?ir=».
      const ir = new URLSearchParams(window.location.search).get("ir");
      if (ir && ir.startsWith(`${BASE_WEB}/`) && !ir.startsWith("//")) return window.location.replace(ir);
      if (!guardada) return setPaso("sin-clave");
      // Sin el permiso de red local, Chrome pide que el primer pedido salga de un toque de la persona.
      if (!localStorage.getItem(YA_CONECTO) && (await permisoRedLocal()) === "prompt") return setPaso("permiso");
      await probar();
    }

    void (async () => {
      const reg = await sw.register(`${BASE_WEB}/sw.js`, { scope: `${BASE_WEB}/`, updateViaCache: "none" });
      const vigilar = (w: ServiceWorker | null) => {
        if (!w) return;
        const mirar = () => w.state === "installed" && sw.controller && setNueva(w);
        mirar();
        w.addEventListener("statechange", mirar);
      };
      vigilar(reg.waiting);
      reg.addEventListener("updatefound", () => vigilar(reg.installing));
      await sw.ready;
      if (sw.controller) await seguir();
    })().catch(() => setPaso("sin-navegador"));

    return () => {
      cancelado = true;
      sw.removeEventListener("controllerchange", alCambiarControlador);
      window.removeEventListener("hashchange", alCambiarFragmento);
    };
  }, [probar]);

  const barraNueva = nueva && (
    <div className="fixed inset-x-0 top-0 z-[60] flex items-center justify-center gap-3 bg-violet-900 px-3 py-2 text-sm" role="status">
      Hay una versión nueva de Geeper.
      <button type="button" className="boton py-1" onClick={() => nueva.postMessage({ tipo: "saltar" })}>Actualizar</button>
    </div>
  );

  if (paso === "listo") return <>{barraNueva}{children}</>;
  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-16">
      {barraNueva}
      <h1 className="text-2xl font-semibold">Geeper</h1>
      {paso === "cargando" && <p className="text-sm text-tenue">Abriendo Geeper…</p>}
      {paso === "buscando" && <p className="text-sm text-tenue" role="status">Buscando Geeper en tu PC…</p>}
      {paso === "sin-navegador" && <Aviso tipo="error">Este navegador no puede usar Geeper en la web. Ábrelo en Chrome o Edge.</Aviso>}
      {(paso === "sin-clave" || paso === "clave-vieja") && (
        <>
          <p className="text-sm">
            Geeper en la web usa la potencia de tu PC: tu tarjeta de video, tus modelos y tus archivos se quedan ahí. Para empezar, conecta
            esta página con el Geeper de tu PC (sólo se hace una vez).
          </p>
          {paso === "clave-vieja" && <Aviso tipo="alerta">La conexión con tu PC ya no vale (se desconectó o se volvió a conectar). Conéctala de nuevo.</Aviso>}
          <ol className="list-decimal space-y-4 pl-5 text-sm">
            <li className="space-y-2">
              <p>
                <strong>Descarga e instala Geeper en tu computadora.</strong> Si ya lo tienes, instálalo igual: pone al día tu Geeper y tus videos no se tocan.
              </p>
              <BotonesDescarga />
            </li>
            <li>Abre Geeper en tu PC y déjalo abierto.</li>
            <li className="space-y-2">
              <p>Toca «Conectar con tu PC» y, en la página que se abre, «Conectar y volver a la web».</p>
              <a className="boton inline-block" href={enPc("/sistema/web/")}>Conectar con tu PC</a>
            </li>
          </ol>
        </>
      )}
      {paso === "permiso" && (
        <>
          <p className="text-sm">Tu navegador va a preguntar si esta página puede hablar con los dispositivos de tu red. Acepta: así llega a Geeper en tu PC.</p>
          <button type="button" className="boton boton-primario" onClick={() => void probar()}>Continuar</button>
        </>
      )}
      {paso === "sin-motor" && (
        <>
          <Aviso tipo="alerta">No encuentro Geeper en tu PC. Ábrelo y espera unos segundos: esta página lo vuelve a buscar sola.</Aviso>
          <p className="text-xs text-tenue">Si el navegador bloqueó el acceso a tu red, permítelo en el candado junto a la dirección.</p>
          <button type="button" className="boton" onClick={() => void probar()}>Buscar de nuevo</button>
          <Descargar titulo="¿No lo tienes instalado, o lo abriste y sigue sin aparecer? Puede que sea una versión vieja." />
        </>
      )}
    </main>
  );
}
