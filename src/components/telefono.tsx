"use client";
/** Sistema → «Tu teléfono»: instalar PhoneBox, conectarlo y elegir si Geeper avisa ahí (src/servicios/telefono.ts). */
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { renderSVG } from "uqr";
import { useFraseServidor } from "@/i18n/textos";
import type { Conexion, EstadoTelefono } from "@/servicios/telefono";
import { Aviso, Barra, Cargando, haceCuanto, hora, postJson, useSondeo } from "./comun";

const AHORA_MS = 30_000;
/** La página de descarga, que sirve para iPhone y Android. */
const QR_TAILSCALE = `data:image/svg+xml,${encodeURIComponent(renderSVG("https://tailscale.com/download"))}`;

function Conectar({ c }: { c: Conexion }) {
  const t = useTranslations("ajustes.telefono");
  return (
    <div className="tarjeta flex flex-wrap items-start gap-4 p-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- es un dibujo que llega con la respuesta, no un archivo */}
      <img src={c.qr} alt={t("qr")} width={176} height={176} className="size-44 shrink-0 rounded-lg bg-white p-2" />
      <ol className="min-w-0 flex-1 basis-64 list-decimal space-y-2 pl-5 text-sm">
        {c.fija && (
          <li>
            {t("pasoTailscale")}
            {/* eslint-disable-next-line @next/next/no-img-element -- es un dibujo hecho aquí, no un archivo */}
            <img src={QR_TAILSCALE} alt={t("qrTailscale")} width={96} height={96} className="mt-1 size-24 rounded-md bg-white p-1" />
          </li>
        )}
        <li>{t(c.fija ? "paso1Fija" : "paso1")}</li>
        {c.fija ? <li>{t("pasoIcono")}</li> : <li>{t("paso2", { comprobacion: c.comprobacion })}</li>}
        <li>
          {t("paso3")}
          <span className="mt-1 block font-mono text-2xl font-semibold tracking-wider">{c.codigo}</span>
          <span className="block text-xs text-tenue">{t("vence", { hora: hora(c.vence) })}</span>
        </li>
        {!c.fija && <li>{t("paso4")}</li>}
      </ol>
      <details className="basis-full text-xs text-tenue">
        <summary className="cursor-pointer">{t("noAbre")}</summary>
        <p className="mt-1">{t("noAbreAyuda")}</p>
        <ul className="mt-1 font-mono [overflow-wrap:anywhere]">{c.direcciones.map((d) => <li key={d}>{d}</li>)}</ul>
      </details>
    </div>
  );
}

function Instalar({ ocupado, instalar }: { ocupado: boolean; instalar: () => void }) {
  const t = useTranslations("ajustes.telefono");
  return (
    <div className="tarjeta space-y-3 p-4 text-sm">
      <p>{t("queHace")}</p>
      <p className="text-tenue">{t("firewall")}</p>
      <button type="button" className="boton boton-primario" disabled={ocupado} onClick={instalar}>{t("instalar")}</button>
    </div>
  );
}

function Instalando({ i }: { i: NonNullable<EstadoTelefono["instalacion"]> }) {
  const t = useTranslations("ajustes.telefono");
  return (
    <div className="tarjeta space-y-2 p-4 text-sm" role="status">
      <p>{t(`paso.${i.paso}`)}</p>
      {i.paso === "bajando" && <Barra valor={i.pct / 100} etiqueta={t("paso.bajando")} />}
    </div>
  );
}

function Conectados({ lista, ocupado, quitar }: { lista: EstadoTelefono["conectados"]; ocupado: boolean; quitar: (id: string) => void }) {
  const t = useTranslations("ajustes.telefono");
  if (!lista.length) return null;
  return (
    <ul className="space-y-2">
      {lista.map((c) => (
        <li key={c.id} className="tarjeta flex items-center justify-between gap-3 p-3 text-sm">
          <span className="min-w-0">
            <span className="block font-medium [overflow-wrap:anywhere]">{c.nombre || t("sinNombre")}</span>
            <Visto cuando={c.visto} />
          </span>
          <button type="button" className="boton shrink-0" disabled={ocupado} onClick={() => quitar(c.id)}>{t("quitar")}</button>
        </li>
      ))}
    </ul>
  );
}

function Fijar({ permiso, ocupado, fijar }: { permiso: string | null; ocupado: boolean; fijar: () => void }) {
  const t = useTranslations("ajustes.telefono");
  return (
    <div className="tarjeta space-y-2 p-4 text-sm">
      <h3 className="font-medium">{t("fijar.titulo")}</h3>
      <p className="max-w-prose text-tenue">{t("fijar.ayuda")}</p>
      {permiso
        ? <p>{t("fijar.permiso")} <a href={permiso} target="_blank" rel="noreferrer" className="underline">{t("fijar.abrir")}</a></p>
        : <button type="button" className="boton" disabled={ocupado} onClick={fijar}>{t("fijar.boton")}</button>}
    </div>
  );
}

/** `antes`: cuántos teléfonos había al pedir el código; con uno más, ya se conectó. */
type ConexionPedida = Conexion & { antes: number };
type Prueba = "si" | "no" | "nadie";

/** Ya instalado: el código para conectar, los teléfonos conectados y los avisos. */
function Listo({ e, conexion, haciendo, prueba, permiso, conectar, probar, fijar, quitar, avisar }: {
  e: EstadoTelefono; conexion: ConexionPedida | null; haciendo: string | null; prueba: Prueba | null; permiso: string | null;
  conectar: () => void; probar: () => void; fijar: () => void; quitar: (id: string) => void; avisar: (activos: boolean) => void;
}) {
  const t = useTranslations("ajustes.telefono");
  const ocupado = haciendo !== null;
  const esperando = conexion && e.conectados.length <= conexion.antes;
  return (
    <>
      {esperando ? <Conectar c={conexion} /> : conexion && <Aviso tipo="ok">{t("conectado")}</Aviso>}
      <Conectados lista={e.conectados} ocupado={ocupado} quitar={quitar} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={`boton ${e.conectados.length || esperando ? "" : "boton-primario"}`} disabled={ocupado} onClick={conectar}>{t(esperando ? "otroCodigo" : e.conectados.length ? "conectarOtro" : "conectar")}</button>
        {e.conectados.length > 0 && <button type="button" className="boton" disabled={ocupado} onClick={probar}>{haciendo === "probar" ? t("probando") : t("probar")}</button>}
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input type="checkbox" checked={e.avisos} disabled={ocupado} onChange={(x) => avisar(x.target.checked)} />
          {t("avisos")}
        </label>
      </div>
      {!e.fija && <Fijar permiso={permiso} ocupado={ocupado} fijar={fijar} />}
      <div role="status">{prueba && <Aviso tipo={prueba === "si" ? "ok" : "alerta"}>{t(`prueba.${prueba}`)}</Aviso>}</div>
      <p className="max-w-prose text-xs text-tenue">{t("abierto")}</p>
    </>
  );
}

export function Telefono() {
  const t = useTranslations("ajustes.telefono");
  const fr = useFraseServidor();
  const { datos: e, error: errorSondeo, recargar } = useSondeo<EstadoTelefono>("/api/telefono", (d) => (d?.instalacion && !d.instalacion.error ? 1000 : 4000));
  const [conexion, setConexion] = useState<ConexionPedida | null>(null);
  const [haciendo, setHaciendo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prueba, setPrueba] = useState<Prueba | null>(null);
  const [permiso, setPermiso] = useState<string | null>(null);
  const pidio = useRef(false);

  async function pedir<T>(cuerpo: { accion: string } & Record<string, unknown>): Promise<T | null> {
    setHaciendo(cuerpo.accion);
    setError(null);
    try {
      return await postJson<T>("/api/telefono", cuerpo);
    } catch (x) {
      setError(x instanceof Error ? x.message : String(x));
      return null;
    } finally {
      setHaciendo(null);
      await recargar();
    }
  }
  async function conectar() {
    const c = await pedir<Conexion>({ accion: "conectar" });
    if (c) setConexion({ ...c, antes: e?.conectados.length ?? 0 });
  }
  async function fijar() {
    const r = await pedir<{ permiso: string | null }>({ accion: "fijar" });
    if (r?.permiso) setPermiso(r.permiso);
    else if (r) await conectar();
  }
  async function instalar() {
    pidio.current = true;
    await pedir({ accion: "instalar" });
  }
  async function probar() {
    setPrueba(null);
    const r = await pedir<{ respuesta: boolean | null }>({ accion: "probar" });
    if (r) setPrueba(r.respuesta === null ? "nadie" : r.respuesta ? "si" : "no");
  }

  const instalando = !!e?.instalacion && !e.instalacion.error;
  // Un solo clic: al terminar de instalar aparece el código sin tener que pedirlo.
  const listoParaConectar = !!e?.listo && !instalando;
  useEffect(() => {
    if (!listoParaConectar || !pidio.current) return;
    pidio.current = false;
    void conectar();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sólo cuando pasa a estar listo
  }, [listoParaConectar]);

  if (!e) return errorSondeo ? <Aviso tipo="error">{errorSondeo}</Aviso> : <Cargando>{t("cargando")}</Cargando>;
  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-medium">{t("titulo")}</h2>
        <p className="max-w-prose text-sm text-tenue">{t("ayuda")}</p>
      </div>
      {!e.sePuede && <Aviso tipo="info">{t("soloWindows")}</Aviso>}
      {e.porCable && <Aviso tipo="ok">{t("porCable", { nombre: e.porCable.nombre })}</Aviso>}
      {(error || e.instalacion?.error) && <Aviso tipo="error">{error ?? fr(e.instalacion!.error!, true)}</Aviso>}

      {e.sePuede && !e.listo && !instalando && <Instalar ocupado={haciendo !== null} instalar={() => void instalar()} />}
      {instalando && <Instalando i={e.instalacion!} />}

      {listoParaConectar && (
        <Listo e={e} conexion={conexion} haciendo={haciendo} prueba={prueba} permiso={permiso} conectar={() => void conectar()} probar={() => void probar()}
          fijar={() => void fijar()} quitar={(id) => void pedir({ accion: "quitar", id })} avisar={(activos) => void pedir({ accion: "avisos", activos })} />
      )}
    </section>
  );
}

function Visto({ cuando }: { cuando: string }) {
  const t = useTranslations("ajustes.telefono");
  const [ahora, setAhora] = useState(() => Date.now());
  // eslint-disable-next-line react-hooks/set-state-in-effect -- la hora cambia con cada lectura del estado
  useEffect(() => setAhora(Date.now()), [cuando]);
  return <span className="text-xs text-tenue">{ahora - Date.parse(cuando) < AHORA_MS ? t("ahora") : t("visto", { cuando: haceCuanto(cuando) })}</span>;
}
