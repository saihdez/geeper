"use client";
/** Sistema → «Computadoras»: unir varias PC con Geeper para que se repartan el trabajo (src/servicios/pcs/equipo.ts). */
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { INSTALADOR_LINUX, INSTALADOR_MAC, INSTALADOR_WINDOWS } from "@/lib/web";
import type { EstadoPantalla } from "@/servicios/pcs/conectar";
import type { PcEnPantalla } from "@/servicios/pcs/equipo";
import { Aviso, Cargando, haceCuanto, hora, postJson, useSondeo } from "./comun";

const INSTALADORES = [["Windows", INSTALADOR_WINDOWS], ["Mac", INSTALADOR_MAC], ["Linux", INSTALADOR_LINUX]] as const;
const MAC = typeof navigator !== "undefined" && /mac/i.test(navigator.platform);
type Hacer = <T>(cuerpo: { accion: string } & Record<string, unknown>) => Promise<T | null>;

/** Un solo botón: instala, pide entrar con la cuenta y conecta. Mientras tanto dice qué está pasando. */
function Empezar({ e, ocupado, hacer }: { e: EstadoPantalla; ocupado: boolean; hacer: Hacer }) {
  const t = useTranslations("ajustes.computadoras");
  const c = e.conexion && !e.conexion.error ? e.conexion : null;
  return (
    <div className="tarjeta space-y-3 p-4 text-sm">
      <p className="max-w-prose">{t("comoEs")}</p>
      {e.tailscale === "falta" && !c && <p className="max-w-prose text-tenue">{t("instalara")}</p>}
      <div role="status" className="space-y-2 empty:hidden">
        {c && <p className="font-medium">{t(`paso.${c.paso}`, { pct: c.pct })}</p>}
        {c && MAC && (c.paso === "instalando" || c.paso === "entrando") && <p className="text-tenue">{t("avisoMac")}</p>}
      </div>
      {c?.enlace && <a href={c.enlace} target="_blank" rel="noreferrer" className="boton inline-block">{t("abrirPagina")}</a>}
      <button type="button" className="boton boton-primario block" disabled={ocupado || !!c} onClick={() => void hacer({ accion: "conectar" })}>{t(c ? "conectando" : "conectar")}</button>
      <p className="max-w-prose text-xs text-tenue">{t("privado")}</p>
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

function Equipo({ e, ocupado, hacer }: { e: EstadoPantalla; ocupado: boolean; hacer: Hacer }) {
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
      {!juntas && !esperando && <p className="max-w-prose text-sm">{t("sola")}</p>}
      {!esperando && <p className="text-sm text-tenue">{t("sinGeeper")} {INSTALADORES.map(([n, url], i) => <span key={n}>{i > 0 && " · "}<a href={url} className="underline">{n}</a></span>)}</p>}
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
      >{t(esperando ? "otroCodigo" : "conCodigo")}</button>
      <div>
        <Opcion texto={t("repartir")} puesta={e.repartir} ocupado={ocupado} cambiar={(repartir) => void hacer({ accion: "ajustar", repartir })} />
        <Opcion texto={t("ayudar")} puesta={e.ayudar} ocupado={ocupado} cambiar={(ayudar) => void hacer({ accion: "ajustar", ayudar })} />
        <Opcion texto={t("juntar")} puesta={e.juntar} ocupado={ocupado} cambiar={(juntar) => void hacer({ accion: "ajustar", juntar })} />
        {e.alEncender !== null && <Opcion texto={t("alEncender")} puesta={e.alEncender} ocupado={ocupado} cambiar={(si) => void hacer({ accion: "al-encender", si })} />}
      </div>
      <p className="max-w-prose text-xs text-tenue">{t("queReparte")} {t("perdida")}</p>
      <button type="button" className="boton" disabled={ocupado} onClick={() => { if (confirm(t("confirmarSalir"))) void hacer({ accion: "salir" }); }}>{t("salir")}</button>
    </>
  );
}

export function Computadoras() {
  const t = useTranslations("ajustes.computadoras");
  const fr = useFraseServidor();
  const { datos: e, error: errorSondeo, recargar } = useSondeo<EstadoPantalla>("/api/pcs", (d) => (d?.conexion && !d.conexion.error ? 1500 : 5000));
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
      {e.conexion?.error && <Aviso tipo="error">{fr(e.conexion.error)}</Aviso>}
      {error && <Aviso tipo="error">{fr(error)}</Aviso>}
      {e.activa ? <Equipo e={e} ocupado={ocupado} hacer={hacer} /> : <Empezar e={e} ocupado={ocupado} hacer={hacer} />}
    </section>
  );
}
