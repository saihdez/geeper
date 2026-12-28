"use client";
/**
 * ShadyAI → Lo aprendido: las reglas que valen para todos los agentes (scripts/shady/aprendido.ts). Primero lo que
 * espera el «sí» de la persona; también puede escribir una, corregirla o retirarla.
 */
import { useState } from "react";
import { useNow, useTranslations } from "next-intl";
import { FILTROS_APRENDIDO, grupoDe, MAX_REGLA, type EstadoAprendido, type FiltroAprendido, type Leccion } from "@/servicios/shady/aprendido";
import { Aviso, Cargando, postJson, useSondeo } from "./comun";
import { usePaginado } from "./ventanas";

const URL = "/api/shady/aprendido";
type Mandar = (ruta: string, cuerpo?: object) => Promise<boolean>;

export function VistaAprendido({ alCambiar }: { alCambiar: () => void }) {
  const t = useTranslations("shadyAprendido");
  const { datos, error, recargar } = useSondeo<EstadoAprendido>(URL, () => 15_000);
  const [fallo, setFallo] = useState<string | null>(null);
  const mandar: Mandar = async (ruta, cuerpo = {}) => {
    setFallo(null);
    try { await postJson(`${URL}${ruta}`, cuerpo); } catch (e) { setFallo(e instanceof Error ? e.message : String(e)); return false; }
    await recargar();
    alCambiar();
    return true;
  };
  return (
    <div className="mx-auto w-full max-w-4xl flex-1 space-y-5">
      <header className="space-y-1">
        <h2 className="text-lg font-semibold">{t("titulo")}</h2>
        <p className="text-sm text-tenue">{t("que")}</p>
      </header>
      {(error || fallo) && <Aviso tipo="error">{fallo ?? error}</Aviso>}
      {!datos && !error && <Cargando>{t("cargando")}</Cargando>}
      {datos && !datos.instalado && <Aviso tipo="alerta">{t("falta")}</Aviso>}
      {datos?.instalado && <><Lista lecciones={datos.lecciones} mandar={mandar} /><Nueva repos={datos.repos} mandar={mandar} /></>}
    </div>
  );
}

function Nueva({ repos, mandar }: { repos: string[]; mandar: Mandar }) {
  const t = useTranslations("shadyAprendido");
  const [regla, setRegla] = useState("");
  const [repo, setRepo] = useState("*");
  const [guardando, setGuardando] = useState(false);
  return (
    <form className="tarjeta space-y-2 p-3" onSubmit={(e) => {
      e.preventDefault();
      setGuardando(true);
      void mandar("", { regla, repo }).then((bien) => { if (bien) setRegla(""); setGuardando(false); });
    }}>
      <label htmlFor="regla-nueva" className="text-sm font-medium">{t("nueva.titulo")}</label>
      <div className="flex flex-col gap-2 sm:flex-row">
        {/* «.campo» ocupa todo el ancho: el reparto va en las cajas de afuera. */}
        <div className="min-w-0 flex-1"><input id="regla-nueva" className="campo" placeholder={t("nueva.ejemplo")} minLength={8} maxLength={MAX_REGLA} required value={regla} onChange={(e) => setRegla(e.target.value)} /></div>
        <div className="shrink-0 sm:w-44">
          <select className="campo" aria-label={t("nueva.donde")} value={repo} onChange={(e) => setRepo(e.target.value)}>
            <option value="*">{t("todos")}</option>
            {repos.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
        <button className="boton boton-primario" disabled={guardando || regla.trim().length < 8}>{t("nueva.guardar")}</button>
      </div>
    </form>
  );
}

function Lista({ lecciones, mandar }: { lecciones: Leccion[]; mandar: Mandar }) {
  const t = useTranslations("shadyAprendido");
  const ahora = useNow().getTime();
  const [elegido, setElegido] = useState<FiltroAprendido | null>(null);
  const de = (f: FiltroAprendido) => lecciones.filter((l) => grupoDe(l, ahora) === f);
  const filtro = elegido ?? FILTROS_APRENDIDO.find((f) => f !== "retiradas" && de(f).length > 0) ?? "confirmar";
  const visibles = de(filtro);
  const { pagina, botones } = usePaginado(visibles, [4, 3], filtro);
  return (
    <>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("filtro")}>
        {FILTROS_APRENDIDO.map((f) => (
          <button key={f} type="button" className="opcion" aria-pressed={filtro === f} onClick={() => setElegido(f)}>
            {t(`filtros.${f}`)}<span className="tabular-nums opacity-70">{de(f).length}</span>
          </button>
        ))}
      </div>
      {!visibles.length && <p className="text-sm text-tenue">{t(`nada.${filtro}`)}</p>}
      <ul className="space-y-2">{pagina.map((l) => <Fila key={l.id} l={l} grupo={filtro} mandar={mandar} />)}</ul>
      {botones}
    </>
  );
}

const ACCIONES = {
  confirmar: [["si", "aceptar"], ["no", "rechazar"]],
  repasar: [["sigue", "sigue"], ["no", "retirar"]],
  valen: [["no", "retirar"]],
  retiradas: [["si", "volver"]],
} as const;

function Fila({ l, grupo, mandar }: { l: Leccion; grupo: FiltroAprendido; mandar: Mandar }) {
  const t = useTranslations("shadyAprendido");
  const [texto, setTexto] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const hacer = async (accion: string, cuerpo?: object) => {
    setGuardando(true);
    const bien = await mandar(`/${l.id}/${accion}`, cuerpo);
    setGuardando(false);
    if (bien) setTexto(null);
  };
  const detalle = [l.repo === "*" ? t("todos") : l.repo, t(`origen.${l.origen}`), l.usos > 0 && t("usos", { n: l.usos })].filter(Boolean).join(" · ");
  if (texto !== null) return (
    <li className="tarjeta p-3">
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void hacer("editar", { regla: texto }); }}>
        <textarea autoFocus className="campo" rows={2} aria-label={t("editar")} minLength={8} maxLength={MAX_REGLA} value={texto} onChange={(e) => setTexto(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <button className="boton boton-primario text-sm" disabled={guardando || texto.trim().length < 8}>{t("guardar")}</button>
          <button type="button" className="boton text-sm" onClick={() => setTexto(null)}>{t("cancelar")}</button>
        </div>
      </form>
    </li>
  );
  return (
    <li className="tarjeta flex flex-col gap-3 p-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
        <p className="text-sm font-medium">{l.regla}</p>
        {l.porque && <p className="text-sm text-tenue">{l.porque}</p>}
        <p className="text-xs text-tenue">{detalle}</p>
        {(l.cita || l.paso || l.senal.length > 0) && (
          <details className="text-xs text-tenue">
            <summary className="cursor-pointer py-1">{t("detalle")}</summary>
            {l.cita && <p className="mt-1">{t(l.origen === "persona" ? "dijiste" : "citaDudosa", { cita: l.cita })}</p>}
            {l.paso && <p className="mt-1">{l.paso}</p>}
            {l.senal.length > 0 && <p className="mt-1">{t("senal", { lista: l.senal.join(", ") })}</p>}
          </details>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {ACCIONES[grupo].map(([accion, nombre], i) => (
          <button key={accion} type="button" className={`boton text-sm ${i === 0 && grupo !== "valen" ? "boton-primario" : ""}`} disabled={guardando} onClick={() => void hacer(accion)}>{t(`acciones.${nombre}`)}</button>
        ))}
        {grupo !== "retiradas" && <button type="button" className="boton text-sm" disabled={guardando} onClick={() => setTexto(l.regla)}>{t("editar")}</button>}
      </div>
    </li>
  );
}
