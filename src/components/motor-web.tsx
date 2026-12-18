"use client";
/**
 * Geeper en la web (docs/WEB.md): antes de mostrar la interfaz, comprueba que el service worker esté a cargo
 * (guarda la web para usarla sin internet y le pasa los pedidos al motor), que esta web esté conectada con
 * la PC y que el Geeper de la PC responda. Sólo se monta en el build de la web.
 */
import { useTranslations } from "next-intl";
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
  const t = useTranslations("ajustes.motorWeb");
  const sistema = useSistema();
  const win = (
    <a key="win" className="boton boton-primario inline-block" href={INSTALADOR_WINDOWS} download>
      {t("descargarWindows")}
    </a>
  );
  const mac = (
    <a key="mac" className="boton boton-primario inline-block" href={INSTALADOR_MAC} download>
      {t("descargarMac")}
    </a>
  );
  const linux = (
    <a key="linux" className="boton boton-primario inline-block" href={INSTALADOR_LINUX} download>
      {t("descargarLinux")}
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
        {sistema === "windows" && <>{win}{enlace(INSTALADOR_MAC, t("usasMac"))}{enlace(INSTALADOR_LINUX, t("usasLinux"))}</>}
        {sistema === "mac" && <>{mac}{enlace(INSTALADOR_WINDOWS, t("usasWindows"))}{enlace(INSTALADOR_LINUX, t("usasLinux"))}</>}
        {sistema === "linux" && <>{linux}{enlace(INSTALADOR_WINDOWS, t("usasWindows"))}{enlace(INSTALADOR_MAC, t("usasMac"))}</>}
        {sistema === "otro" && <>{win}{mac}{linux}</>}
      </div>
      <ul className="list-disc space-y-1 pl-5 text-xs text-tenue">
        {(sistema === "windows" || sistema === "otro") && <li>{t("notaWindows")}</li>}
        {(sistema === "mac" || sistema === "otro") && (
          <li>
            {t("notaMac")}
          </li>
        )}
        {(sistema === "linux" || sistema === "otro") && (
          <li>
            {t.rich("notaLinux", { code: (c) => <span className="font-mono">{c}</span> })}
          </li>
        )}
      </ul>
    </div>
  );
}

/** Para quien todavía no tiene Geeper en la PC, o tiene uno viejo que no conoce esta web. */
function Descargar({ titulo }: { titulo: string }) {
  const t = useTranslations("ajustes.motorWeb");
  return (
    <section className="space-y-2 rounded-lg border border-borde p-4">
      <h2 className="text-sm font-semibold">{titulo}</h2>
      <p className="text-sm text-tenue">
        {t("descargarIntro")}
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
  const t = useTranslations("ajustes.motorWeb");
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
      {t("nueva")}
      <button type="button" className="boton py-1" onClick={() => nueva.postMessage({ tipo: "saltar" })}>{t("actualizar")}</button>
    </div>
  );

  if (paso === "listo") return <>{barraNueva}{children}</>;
  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-16">
      {barraNueva}
      <h1 className="titulo-pagina">Geeper</h1>
      {paso === "cargando" && <p className="text-sm text-tenue">{t("abriendo")}</p>}
      {paso === "buscando" && <p className="text-sm text-tenue" role="status">{t("buscando")}</p>}
      {paso === "sin-navegador" && <Aviso tipo="error">{t("sinNavegador")}</Aviso>}
      {(paso === "sin-clave" || paso === "clave-vieja") && (
        <>
          <p className="text-sm">
            {t("paraEmpezar")}
          </p>
          {paso === "clave-vieja" && <Aviso tipo="alerta">{t("claveVieja")}</Aviso>}
          <ol className="list-decimal space-y-4 pl-5 text-sm">
            <li className="space-y-2">
              <p>
                {t.rich("paso1", { b: (c) => <strong>{c}</strong> })}
              </p>
              <BotonesDescarga />
            </li>
            <li>{t("paso2")}</li>
            <li className="space-y-2">
              <p>{t("paso3")}</p>
              <a className="boton inline-block" href={enPc("/sistema/web/")}>{t("conectarConPc")}</a>
            </li>
          </ol>
        </>
      )}
      {paso === "permiso" && (
        <>
          <p className="text-sm">{t("permiso")}</p>
          <button type="button" className="boton boton-primario" onClick={() => void probar()}>{t("continuar")}</button>
        </>
      )}
      {paso === "sin-motor" && (
        <>
          <Aviso tipo="alerta">{t("sinMotor")}</Aviso>
          <p className="text-xs text-tenue">{t("bloqueado")}</p>
          <button type="button" className="boton" onClick={() => void probar()}>{t("buscarDeNuevo")}</button>
          <Descargar titulo={t("versionVieja")} />
        </>
      )}
      {/* Google, TikTok y Meta piden que la página de inicio diga qué es la app y enlace sus políticas (sitio/). */}
      <footer className="space-y-1 border-t border-borde pt-4 text-xs text-tenue">
        <p>{t("queEs")}</p>
        <nav className="flex flex-wrap gap-3">
          <a className="underline" href={`${BASE_WEB}/privacidad`}>{t("privacidad")}</a>
          <a className="underline" href={`${BASE_WEB}/terminos`}>{t("terminos")}</a>
          <a className="underline" href={`${BASE_WEB}/borrar-datos`}>{t("borrarDatos")}</a>
        </nav>
      </footer>
    </main>
  );
}
