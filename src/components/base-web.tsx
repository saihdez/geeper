"use client";

import { useEffect, useState } from "react";
import { encargarWeb } from "./tareas-web";
import { useFormatter, useTranslations } from "next-intl";
import { Aviso, pedir } from "./comun";

type Base = { id: string; nombre: string; libre: boolean };
type Guardada = Base & { actualizada: string; cobertura?: { leidas: number; encontradas: number; omitidas: number } };

export function PuntoDePartida({ webs, ocupado, children, seleccion, alCopiar }: {
  alCopiar?: (valor: boolean) => void;
  seleccion: [string, (id: string) => void];
  webs?: Guardada[]; ocupado: boolean; children: React.ReactNode;
}) {
  const t = useTranslations("shadySites");
  const formato = useFormatter();
  const [id, elegir] = seleccion;
  const [copiando, marcar] = useState(false);
  const base = webs?.find(w => w.id === id);
  const etiqueta = (w: Guardada) => w.nombre + " · " + formato.dateTime(new Date(w.actualizada), { dateStyle: "short", timeStyle: "short" });
  const nombres = webs?.map(etiqueta) ?? [];
  const conteo = new Map<string, number>();
  for (const n of nombres) conteo.set(n, (conteo.get(n) ?? 0) + 1);
  return (
    <>
      {!!webs?.length && (
        <label className="block space-y-1 text-sm font-medium">
          <span>{t("partida")}</span>
          <select className="campo" disabled={ocupado || copiando} value={base?.id ?? ""} onChange={e => elegir(e.target.value)}>
            <option value="">{t("desdeCero")}</option>
            <optgroup label={t("tus")}>
              {webs.map((w, i) => <option key={w.id} value={w.id}>
                {nombres[i]}{(conteo.get(nombres[i]!) ?? 0) > 1 ? " · " + w.id.slice(-6) : ""}
              </option>)}
            </optgroup>
          </select>
        </label>
      )}
      {base ? (
        <div className="space-y-2">
          <FormularioBase key={base.id} web={base} cancelar={() => elegir("")} alCopiar={valor => { marcar(valor); alCopiar?.(valor); }} />
        </div>
      ) : children}
    </>
  );
}

/** El nombre que se propone para la web de un repo: «mi-tienda» → «Mi tienda». */
const sugerido = (id: string) => id.charAt(0).toUpperCase() + id.slice(1).replaceAll("-", " ");

/** `repos`: undefined mientras se buscan, null si no se pudieron leer. */
function SinRepos({ repos, reintentar }: { repos: string[] | null | undefined; reintentar: () => void }) {
  const t = useTranslations("shadySites");
  return (
    <div role="status" className="text-sm text-tenue">
      {t(repos === null ? "repo.error" : repos ? "repo.vacio" : "repo.buscando")}
      {repos !== undefined && <button type="button" className="boton ml-2"
        onClick={reintentar}>{t("repo.reintentar")}</button>}
    </div>
  );
}

function ElegirRepo({ repos, valor, ocupado, elegir }: { repos: string[]; valor: string; ocupado: boolean; elegir: (repo: string) => void }) {
  const t = useTranslations("shadySites");
  return (
    <label className="min-w-0 flex-[1_1_15rem] text-sm font-medium">{t("repo.etiqueta")}
      <select className="campo mt-1" value={valor} required disabled={ocupado} onChange={e => elegir(e.target.value)}>
        <option value="" disabled>{t("repo.elegir")}</option>
        {repos.map(r => <option key={r} value={r}>{r}</option>)}
      </select>
    </label>
  );
}

function OpcionesRepo({ ocupado, enfoque, orientar, correo, contactar }: { ocupado: boolean; enfoque: string; orientar: (v: string) => void; correo: string; contactar: (v: string) => void }) {
  const t = useTranslations("shadySites");
  return (
    <details className="text-sm" onInvalidCapture={e => { e.currentTarget.open = true; }}>
      <summary className="cursor-pointer py-2">{t("repo.opciones")}</summary>
      <label className="mt-2 block">{t("repo.enfoque")}
        <textarea className="campo mt-1" disabled={ocupado} rows={2} maxLength={700} value={enfoque}
          placeholder={t("repo.ejemplo")} onChange={e => orientar(e.target.value)} />
      </label>
      <label className="mt-2 block">{t("repo.correo")}
        <input className="campo mt-1" type="email" maxLength={200} disabled={ocupado} value={correo} onChange={e => contactar(e.target.value)} />
      </label>
    </details>
  );
}

/** Los repos de la persona (se piden al elegir «desde un repo»), el elegido y el nombre que se propone con él. */
function useDesdeRepo(activo: boolean, origen: string) {
  const [repos, listar] = useState<string[] | null>();
  const [repo, seleccionar] = useState("");
  const [nombre, nombrar] = useState("");
  useEffect(() => {
    if (!activo || repos !== undefined) return;
    let vigente = true;
    void pedir<{ activos: { nombre: string }[] }>("/api/shady/repos")
      .then(r => {
        if (!vigente) return;
        const nombres = r.activos.map(a => a.nombre);
        listar(nombres);
        if (origen && nombres.includes(origen)) {
          seleccionar(origen);
          nombrar(actual => actual || sugerido(origen));
        }
      })
      .catch(() => { if (vigente) listar(null); });
    return () => { vigente = false; };
  }, [activo, repos, origen]);
  const elegirRepo = (siguiente: string) => {
    if (!nombre.trim() || nombre === sugerido(repo)) nombrar(sugerido(siguiente));
    seleccionar(siguiente);
  };
  return { repos, reintentar: () => listar(undefined), repo, elegirRepo, nombre, nombrar };
}

function FormularioBase({ web, cancelar, alCopiar }: { web: Base; cancelar: () => void; alCopiar: (valor: boolean) => void }) {
  const t = useTranslations("shadySites");
  const [ocupado, esperar] = useState(false);
  const [fallo, error] = useState("");

  const [origen] = useState(() => typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("repo") ?? "");
  const [adaptar, modo] = useState(!!origen);
  const { repos, reintentar, repo, elegirRepo, nombre, nombrar } = useDesdeRepo(adaptar, origen);
  const [nombreCopia, nombrarCopia] = useState("");
  const [enfoque, orientar] = useState("");
  const [correo, contactar] = useState("");
  const listo = adaptar ? !!repo && !!nombre.trim() : !!nombreCopia.trim();

  async function copiar(e: React.FormEvent) {
    e.preventDefault();
    if (ocupado || !listo) return;
    esperar(true);
    alCopiar(true);
    error("");
    try {
      if (adaptar) await encargarWeb("/api/webs/desde-repo", { baseId: web.id, nombre, repo, enfoque, correo });
      else await encargarWeb(web.libre ? "/api/webs?fondo=editor" : "/api/webs?fondo=ajustes", { baseId: web.id, nombre: nombreCopia.trim() });
      cancelar();
    } catch (err) {
      error(err instanceof Error ? err.message : String(err));
    } finally {
      esperar(false);
      alCopiar(false);
    }
  }

  return (
    <form onSubmit={copiar} className="min-w-0 basis-full space-y-3" aria-busy={ocupado}>
      <fieldset disabled={ocupado} className="min-w-0">
        <legend className="mb-2 text-sm font-medium">{t("repo.origen", { nombre: web.nombre })}</legend>
        <div className="flex flex-wrap gap-2">
          {[false, true].map(valor => (
            <button type="button" key={String(valor)} className="opcion" aria-pressed={adaptar === valor}
              onClick={() => { modo(valor); error(""); }}>
              {t(valor ? "repo.usar" : "repo.copia")}
            </button>
          ))}
        </div>
      </fieldset>
      <p className="text-sm text-tenue">{t(adaptar ? "repo.ayuda" : "baseAyuda")}</p>
      {adaptar && !repos?.length && <SinRepos repos={repos} reintentar={reintentar} />}
      {(!adaptar || !!repos?.length) && <div className="flex flex-wrap gap-3">
        {adaptar && <ElegirRepo repos={repos ?? []} valor={repo} ocupado={ocupado} elegir={siguiente => { elegirRepo(siguiente); error(""); }} />}
        <label className="min-w-0 flex-[1_1_15rem] text-sm font-medium">{t("nuevaDesde")}
          <input className="campo mt-1" required maxLength={80} value={adaptar ? nombre : nombreCopia} disabled={ocupado}
            onChange={e => { (adaptar ? nombrar : nombrarCopia)(e.target.value); error(""); }} />
        </label>
      </div>}
      {adaptar && !!repos?.length && <OpcionesRepo ocupado={ocupado} enfoque={enfoque} orientar={orientar} correo={correo} contactar={contactar} />}
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      <div className="flex flex-wrap gap-2">
        <button className="boton boton-primario" disabled={ocupado || !listo}>{ocupado ? t("creando") : t(adaptar ? "repo.crear" : "crearCopia")}</button>
        <button type="button" className="boton" disabled={ocupado} onClick={cancelar}>{t("cancelar")}</button>
      </div>
    </form>
  );
}
