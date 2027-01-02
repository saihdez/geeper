"use client";
/** Sistema → «Computadoras»: unir varias PC con Geeper para que se repartan el trabajo (src/servicios/pcs/equipo.ts). */
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import type { EstadoPcs, PcEnPantalla } from "@/servicios/pcs/equipo";
import { Aviso, Cargando, haceCuanto, hora, postJson, useSondeo } from "./comun";

const BAJAR_TAILSCALE = "https://tailscale.com/download";
type Hacer = <T>(cuerpo: { accion: string } & Record<string, unknown>) => Promise<T | null>;

/** Sin Tailscale, sin conectar o sin activar: lo único que falta hacer. */
function Empezar({ e, ocupado, hacer }: { e: EstadoPcs; ocupado: boolean; hacer: Hacer }) {
  const t = useTranslations("ajustes.computadoras");
  const [permiso, setPermiso] = useState<string | null>(null);
  return (
    <div className="tarjeta space-y-3 p-4 text-sm">
      <p className="text-tenue">{t("privado")}</p>
      {e.tailscale === "falta" && <p>{t("falta")} <a href={BAJAR_TAILSCALE} target="_blank" rel="noreferrer" className="underline">{t("bajar")}</a></p>}
      {e.tailscale === "sin-conectar" && <p>{t("sinConectar")}</p>}
      {permiso && <p>{t("permiso")} <a href={permiso} target="_blank" rel="noreferrer" className="underline">{t("abrirPermiso")}</a></p>}
      <button
        type="button" className="boton boton-primario" disabled={ocupado || e.tailscale !== "listo"}
        onClick={() => void hacer<{ permiso: string | null }>({ accion: "activar" }).then((r) => setPermiso(r?.permiso ?? null))}
      >{t(ocupado ? "activando" : "activar")}</button>
    </div>
  );
}

function Compu({ pc, ocupado, olvidar }: { pc: PcEnPantalla; ocupado: boolean; olvidar: () => void }) {
  const t = useTranslations("ajustes.computadoras");
  const sistema = pc.sistema && { windows: "Windows", mac: "Mac", linux: "Linux" }[pc.sistema];
  return (
    <li className="tarjeta flex items-center justify-between gap-3 p-3 text-sm">
      <span className="min-w-0">
        <span className="block font-medium [overflow-wrap:anywhere]">{pc.nombre}</span>
        {pc.enLinea
          ? <span className="block text-xs text-tenue">{[sistema, pc.tarjeta, pc.nucleos && t("nucleos", { n: pc.nucleos })].filter(Boolean).join(" · ")}</span>
          : <span className="block text-xs text-tenue">{t("apagada", { cuando: pc.visto ? haceCuanto(pc.visto) : "" })}</span>}
      </span>
      {pc.enLinea
        ? <span className="shrink-0 text-right text-xs text-tenue">{t(`estado.${pc.porQueNo ?? "lista"}`)}</span>
        : <button type="button" className="boton shrink-0" disabled={ocupado} onClick={olvidar}>{t("olvidar")}</button>}
    </li>
  );
}

/** Otra PC con Geeper que no es del equipo: se escribe el código que ella muestra. */
function Encontrada({ pc, ocupado, unir }: { pc: { id: string; nombre: string }; ocupado: boolean; unir: (codigo: string) => void }) {
  const t = useTranslations("ajustes.computadoras");
  const [abierta, setAbierta] = useState(false);
  const [codigo, setCodigo] = useState("");
  return (
    <li className="tarjeta space-y-3 p-3 text-sm">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="block font-medium [overflow-wrap:anywhere]">{pc.nombre}</span>
          <span className="block text-xs text-tenue">{t("encontrada")}</span>
        </span>
        {!abierta && <button type="button" className="boton shrink-0" onClick={() => setAbierta(true)}>{t("unirme")}</button>}
      </div>
      {abierta && (
        <form className="flex flex-wrap items-end gap-3" onSubmit={(x) => { x.preventDefault(); unir(codigo); }}>
          <label className="min-w-0 flex-1 basis-48 space-y-1">
            <span className="block text-xs text-tenue">{t("escribe", { nombre: pc.nombre })}</span>
            <input className="campo font-mono tracking-wider" inputMode="numeric" autoComplete="off" autoFocus required maxLength={7} value={codigo} onChange={(x) => setCodigo(x.target.value)} />
          </label>
          <button type="submit" className="boton boton-primario" disabled={ocupado || codigo.replace(/\D/g, "").length !== 6}>{t(ocupado ? "uniendo" : "unir")}</button>
        </form>
      )}
    </li>
  );
}

function Opcion({ texto, puesta, ocupado, cambiar }: { texto: string; puesta: boolean; ocupado: boolean; cambiar: (v: boolean) => void }) {
  return (
    <label className="flex min-h-10 items-center gap-2 text-sm">
      <input type="checkbox" checked={puesta} disabled={ocupado} onChange={(x) => cambiar(x.target.checked)} />
      {texto}
    </label>
  );
}

function Equipo({ e, ocupado, hacer }: { e: EstadoPcs; ocupado: boolean; hacer: Hacer }) {
  const t = useTranslations("ajustes.computadoras");
  const [codigo, setCodigo] = useState<{ codigo: string; vence: string; antes: number } | null>(null);
  const [unida, setUnida] = useState(false);
  const juntas = e.equipo.length;
  // Con una más en el equipo, el código ya se usó.
  const esperando = codigo !== null && juntas <= codigo.antes;
  return (
    <>
      <p className="text-sm font-medium">{t("esta", { nombre: e.nombre })}</p>
      <div role="status">
        {!e.lista && <Aviso tipo="alerta">{t("abriendo")}</Aviso>}
        {unida && juntas > 0 && <Aviso tipo="ok">{t("unida")}</Aviso>}
      </div>
      {juntas > 0 && <ul className="space-y-2">{e.equipo.map((pc) => <Compu key={pc.id} pc={pc} ocupado={ocupado} olvidar={() => void hacer({ accion: "olvidar", id: pc.id })} />)}</ul>}
      {!juntas && !esperando && <p className="max-w-prose text-sm text-tenue">{t("sola")}</p>}
      {/* Con un equipo ya hecho no se pasa a otro: primero hay que salir. */}
      {!juntas && !esperando && e.encontradas.length > 0 && (
        <ul className="space-y-2">{e.encontradas.map((pc) => <Encontrada key={pc.id} pc={pc} ocupado={ocupado} unir={(c) => void hacer({ accion: "unirse", id: pc.id, codigo: c }).then((r) => setUnida(r !== null))} />)}</ul>
      )}
      {esperando && (
        <div className="tarjeta space-y-1 p-4 text-sm" role="status">
          <p>{t("codigo", { nombre: e.nombre })}</p>
          <p className="font-mono text-3xl font-semibold tracking-wider">{codigo.codigo.slice(0, 3)} {codigo.codigo.slice(3)}</p>
          <p className="text-xs text-tenue">{t("vence", { hora: hora(codigo.vence) })}</p>
        </div>
      )}
      <button
        type="button" className="boton" disabled={ocupado || !e.lista}
        onClick={() => void hacer<{ codigo: string; vence: string }>({ accion: "codigo" }).then((r) => r && setCodigo({ ...r, antes: juntas }))}
      >{t(esperando ? "otroCodigo" : "agregar")}</button>
      <div>
        <Opcion texto={t("repartir")} puesta={e.repartir} ocupado={ocupado} cambiar={(repartir) => void hacer({ accion: "ajustar", repartir })} />
        <Opcion texto={t("ayudar")} puesta={e.ayudar} ocupado={ocupado} cambiar={(ayudar) => void hacer({ accion: "ajustar", ayudar })} />
      </div>
      <p className="max-w-prose text-xs text-tenue">{t("queReparte")} {t("perdida")}</p>
      <button type="button" className="boton" disabled={ocupado} onClick={() => { if (confirm(t("confirmarSalir"))) void hacer({ accion: "salir" }); }}>{t("salir")}</button>
    </>
  );
}

export function Computadoras() {
  const t = useTranslations("ajustes.computadoras");
  const fr = useFraseServidor();
  const { datos: e, error: errorSondeo, recargar } = useSondeo<EstadoPcs>("/api/pcs", 5000);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hacer: Hacer = async <T,>(cuerpo: { accion: string } & Record<string, unknown>) => {
    setOcupado(true);
    setError(null);
    try {
      return await postJson<T>("/api/pcs", cuerpo);
    } catch (x) {
      setError(x instanceof Error ? x.message : String(x));
      return null;
    } finally {
      await recargar();
      setOcupado(false);
    }
  };

  if (!e) return errorSondeo ? <Aviso tipo="error">{fr(errorSondeo)}</Aviso> : <Cargando />;
  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-medium">{t("titulo")}</h2>
        <p className="max-w-prose text-sm text-tenue">{t("ayuda")}</p>
      </div>
      {error && <Aviso tipo="error">{fr(error)}</Aviso>}
      {e.activa ? <Equipo e={e} ocupado={ocupado} hacer={hacer} /> : <Empezar e={e} ocupado={ocupado} hacer={hacer} />}
    </section>
  );
}
