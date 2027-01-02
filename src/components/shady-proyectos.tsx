"use client";
/**
 * ShadyAI → Proyectos: carpetas de conversaciones con instrucciones, archivos de texto y una memoria.
 *
 * Para conectarlo (lo hace shady.tsx): «Nueva conversación en este proyecto» llama a `elegirProyectoNuevo(id)` y
 * abre `{ tipo: "nueva" }`; `Charla` lee `tomarProyectoNuevo()` al empezar, antepone `contextoProyecto(id)` a lo
 * que manda a la IA y guarda `proyecto` con la conversación.
 */
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { pedir, postJson } from "./comun";
import type { Vista } from "./shady-historial";
import type { Proyecto, ResumenProyecto } from "@/servicios/shady/proyectos";

export type { Proyecto, ResumenProyecto };
const TOPE_KB = 100;
const TOPE_ARCHIVOS = 12;
const CLAVE = "shady.proyectoNuevo";

/** Los proyectos con sus conversaciones, para la lista y la barra lateral. */
export function useProyectos() {
  const [proyectos, setProyectos] = useState<ResumenProyecto[]>([]);
  const [cargando, setCargando] = useState(true);
  const recargar = useCallback(async () => {
    await pedir<{ proyectos: ResumenProyecto[] }>("/api/shady/proyectos").then((r) => setProyectos(r.proyectos), () => {});
    setCargando(false);
  }, []);
  useEffect(() => {
    const primera = setTimeout(() => void recargar(), 0);
    const reloj = setInterval(() => void recargar(), 15_000);
    return () => { clearTimeout(primera); clearInterval(reloj); };
  }, [recargar]);
  return { proyectos, cargando, recargar };
}

/** Lo que se antepone a la conversación: instrucciones, memoria y archivos del proyecto. Vacío si falla. */
export async function contextoProyecto(id: string): Promise<{ texto: string; recortado: boolean }> {
  try { return await pedir<{ texto: string; recortado: boolean }>(`/api/shady/proyectos/${id}/contexto`); } catch { return { texto: "", recortado: false }; }
}
/** Deja anotado el proyecto de la próxima conversación nueva. */
export function elegirProyectoNuevo(id: string) {
  try { sessionStorage.setItem(CLAVE, id); } catch { /* sin almacenamiento: la conversación queda suelta */ }
}
/** Lee (y olvida) el proyecto elegido para la conversación nueva. */
export function tomarProyectoNuevo(): string | undefined {
  try {
    const id = sessionStorage.getItem(CLAVE) ?? undefined;
    sessionStorage.removeItem(CLAVE);
    return id;
  } catch { return undefined; }
}

const enviar = <T,>(url: string, method: string, cuerpo?: unknown) =>
  pedir<T>(url, { method, headers: { "content-type": "application/json" }, ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }) });
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** `id`: el proyecto abierto (si hay); `ir`: abrir otra vista de ShadyAI. */
export function VistaProyectos({ id, ir }: { id?: string; ir: (v: Vista) => void }) {
  return id ? <Detalle id={id} ir={ir} /> : <Lista ir={ir} />;
}

function Lista({ ir }: { ir: (v: Vista) => void }) {
  const t = useTranslations("shadyProyectos");
  const { proyectos, cargando, recargar } = useProyectos();
  const [creando, setCreando] = useState(false);
  const [nombre, setNombre] = useState("");
  const [error, setError] = useState<string | null>(null);
  const crear = async () => {
    setError(null);
    try {
      const p = await postJson<Proyecto>("/api/shady/proyectos", { nombre });
      setNombre(""); setCreando(false);
      await recargar();
      ir({ tipo: "proyectos", id: p.id });
    } catch (e) { setError(msg(e)); }
  };
  return (
    <div className="mx-auto w-full max-w-4xl flex-1 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">{t("titulo")}</h2>
          <p className="text-sm text-tenue">{t("intro")}</p>
        </div>
        {!creando && <button type="button" className="boton boton-primario" onClick={() => setCreando(true)}>{t("nuevo")}</button>}
      </div>
      {creando && (
        <form className="tarjeta flex flex-wrap items-end gap-2 p-3" onSubmit={(e) => { e.preventDefault(); void crear(); }}>
          <label className="min-w-0 flex-1 basis-56 text-sm">
            <span className="mb-1 block text-tenue">{t("nombreNuevo")}</span>
            <input className="campo" value={nombre} maxLength={80} autoFocus onChange={(e) => setNombre(e.target.value)} />
          </label>
          <button type="submit" className="boton boton-primario" disabled={!nombre.trim()}>{t("crear")}</button>
          <button type="button" className="boton" onClick={() => { setCreando(false); setNombre(""); }}>{t("cancelar")}</button>
        </form>
      )}
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      {cargando ? <p className="text-sm text-tenue">{t("cargando")}</p> : proyectos.length === 0 ? (
        <p className="tarjeta p-4 text-sm text-tenue">{t("vacio")}</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {proyectos.map((p) => (
            <li key={p.id}>
              <button type="button" className="tarjeta block w-full p-3 text-left transition-colors hover:bg-white/5" onClick={() => ir({ tipo: "proyectos", id: p.id })}>
                <span className="block truncate font-medium">{p.nombre}</span>
                <span className="block text-xs text-tenue">{t("resumen", { conversaciones: p.charlas.length, archivos: p.archivos })}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Detalle({ id, ir }: { id: string; ir: (v: Vista) => void }) {
  const t = useTranslations("shadyProyectos");
  const [p, setP] = useState<Proyecto | null>(null);
  const [charlas, setCharlas] = useState<ResumenProyecto["charlas"]>([]);
  const [perdido, setPerdido] = useState(false);
  const [nombre, setNombre] = useState("");
  const [instr, setInstr] = useState("");
  const [guardado, setGuardado] = useState(false);
  const [nota, setNota] = useState("");
  const [editando, setEditando] = useState<{ id: string; texto: string } | null>(null);
  const [borrando, setBorrando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const [proy, lista] = await Promise.all([pedir<Proyecto>(`/api/shady/proyectos/${id}`), pedir<{ proyectos: ResumenProyecto[] }>("/api/shady/proyectos")]);
      setP(proy);
      setCharlas(lista.proyectos.find((x) => x.id === id)?.charlas ?? []);
      return proy;
    } catch { setPerdido(true); return null; }
  }, [id]);
  useEffect(() => {
    let vivo = true;
    const t0 = setTimeout(() => void cargar().then((proy) => { if (vivo && proy) { setNombre(proy.nombre); setInstr(proy.instrucciones); } }), 0);
    return () => { vivo = false; clearTimeout(t0); };
  }, [cargar]);

  const hacer = async (f: () => Promise<Proyecto | void>) => {
    setError(null);
    try { const r = await f(); if (r) setP(r); } catch (e) { setError(msg(e)); }
  };
  const base = `/api/shady/proyectos/${id}`;

  const subir = async (lista: FileList | null) => {
    for (const f of Array.from(lista ?? [])) {
      if (f.size > TOPE_KB * 1024 * 4) { setError(t("archivosAyuda", { kb: TOPE_KB, max: TOPE_ARCHIVOS })); continue; }
      await hacer(async () => postJson<Proyecto>(`${base}/archivos`, { nombre: f.name, texto: await f.text() }));
    }
  };

  if (perdido) return (
    <div className="mx-auto w-full max-w-4xl flex-1 space-y-3">
      <p className="text-sm text-tenue">{t("noExiste")}</p>
      <button type="button" className="boton" onClick={() => ir({ tipo: "proyectos" })}>{t("todos")}</button>
    </div>
  );
  if (!p) return <p className="mx-auto w-full max-w-4xl flex-1 text-sm text-tenue">{t("cargando")}</p>;

  return (
    <div className="mx-auto w-full max-w-4xl flex-1 space-y-6 pb-8">
      <button type="button" className="text-sm text-tenue underline-offset-2 hover:underline" onClick={() => ir({ tipo: "proyectos" })}>← {t("todos")}</button>

      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void hacer(() => enviar<Proyecto>(base, "PATCH", { nombre })); }}>
        <label className="min-w-0 flex-1 basis-56 text-sm">
          <span className="mb-1 block text-tenue">{t("nombre")}</span>
          <input className="campo text-base font-semibold" value={nombre} maxLength={80} onChange={(e) => setNombre(e.target.value)} />
        </label>
        <button type="submit" className="boton" disabled={!nombre.trim() || nombre.trim() === p.nombre}>{t("guardarNombre")}</button>
      </form>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}

      <button type="button" className="boton boton-primario" onClick={() => { elegirProyectoNuevo(id); ir({ tipo: "nueva" }); }}>{t("nueva")}</button>

      <section className="space-y-2" aria-labelledby="pr-ins">
        <h3 id="pr-ins" className="font-semibold">{t("instrucciones")}</h3>
        <p className="text-sm text-tenue">{t("instruccionesAyuda")}</p>
        <textarea className="campo min-h-28" rows={5} maxLength={8000} value={instr} placeholder={t("instruccionesEjemplo")} aria-labelledby="pr-ins"
          onChange={(e) => { setInstr(e.target.value); setGuardado(false); }} />
        <div className="flex items-center gap-3">
          <button type="button" className="boton" disabled={instr === p.instrucciones}
            onClick={() => void hacer(async () => { const r = await enviar<Proyecto>(base, "PATCH", { instrucciones: instr }); setGuardado(true); return r; })}>{t("guardar")}</button>
          <span role="status" className="text-sm text-tenue">{guardado ? t("guardado") : ""}</span>
        </div>
      </section>

      <section className="space-y-2" aria-labelledby="pr-arc">
        <h3 id="pr-arc" className="font-semibold">{t("archivos")}</h3>
        <p className="text-sm text-tenue">{t("archivosAyuda", { kb: TOPE_KB, max: TOPE_ARCHIVOS })}</p>
        {p.archivos.length === 0 ? <p className="text-sm text-tenue">{t("sinArchivos")}</p> : (
          <ul className="space-y-1">
            {p.archivos.map((a) => (
              <li key={a.id} className="tarjeta flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span className="min-w-0 truncate">{a.nombre} <span className="text-tenue">· {Math.max(1, Math.round(a.texto.length / 1024))} KB</span></span>
                <button type="button" className="boton shrink-0" aria-label={t("quitarArchivo", { nombre: a.nombre })}
                  onClick={() => void hacer(() => enviar<Proyecto>(`${base}/archivos?archivo=${a.id}`, "DELETE"))}>{t("quitar")}</button>
              </li>
            ))}
          </ul>
        )}
        <label className="boton cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2">
          {t("subir")}
          <input type="file" multiple className="sr-only" onChange={(e) => { void subir(e.target.files); e.target.value = ""; }} />
        </label>
      </section>

      <section className="space-y-2" aria-labelledby="pr-mem">
        <h3 id="pr-mem" className="font-semibold">{t("memoria")}</h3>
        <p className="text-sm text-tenue">{t("memoriaAyuda")}</p>
        {p.memoria.length === 0 ? <p className="text-sm text-tenue">{t("sinNotas")}</p> : (
          <ul className="space-y-1">
            {p.memoria.map((n) => (
              <li key={n.id} className="tarjeta flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                {editando?.id === n.id ? (
                  <form className="flex min-w-0 flex-1 basis-56 gap-2" onSubmit={(e) => { e.preventDefault(); void hacer(async () => { const r = await enviar<Proyecto>(`${base}/memoria`, "PATCH", { nota: n.id, texto: editando.texto }); setEditando(null); return r; }); }}>
                    <input className="campo" aria-label={t("editar")} value={editando.texto} maxLength={500} autoFocus onChange={(e) => setEditando({ id: n.id, texto: e.target.value })} />
                    <button type="submit" className="boton" disabled={!editando.texto.trim()}>{t("guardar")}</button>
                    <button type="button" className="boton" onClick={() => setEditando(null)}>{t("cancelar")}</button>
                  </form>
                ) : (
                  <>
                    <span className="min-w-0 flex-1 basis-56 break-words">{n.texto}</span>
                    <button type="button" className="boton" onClick={() => setEditando({ id: n.id, texto: n.texto })}>{t("editar")}</button>
                    <button type="button" className="boton" onClick={() => void hacer(() => enviar<Proyecto>(`${base}/memoria?nota=${n.id}`, "DELETE"))}>{t("borrarNota")}</button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void hacer(async () => { const r = await postJson<Proyecto>(`${base}/memoria`, { texto: nota }); setNota(""); return r; }); }}>
          <input className="campo min-w-0 flex-1 basis-56" aria-label={t("notaNueva")} placeholder={t("notaNueva")} value={nota} maxLength={500} onChange={(e) => setNota(e.target.value)} />
          <button type="submit" className="boton" disabled={!nota.trim()}>{t("agregar")}</button>
        </form>
      </section>

      <section className="space-y-2" aria-labelledby="pr-con">
        <h3 id="pr-con" className="font-semibold">{t("conversaciones")}</h3>
        {charlas.length === 0 ? <p className="text-sm text-tenue">{t("sinConversaciones")}</p> : (
          <ul className="space-y-1">
            {charlas.map((c) => (
              <li key={c.id}>
                <button type="button" className="tarjeta block w-full truncate px-3 py-2 text-left text-sm transition-colors hover:bg-white/5" onClick={() => ir({ tipo: "charla", id: c.id })}>{c.titulo}</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="border-t border-white/10 pt-4">
        {borrando ? (
          <div className="space-y-2">
            <p className="text-sm">{t("borrarPregunta")}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="boton boton-peligro" onClick={() => void hacer(async () => { await enviar(base, "DELETE"); ir({ tipo: "proyectos" }); })}>{t("borrarSi")}</button>
              <button type="button" className="boton" onClick={() => setBorrando(false)}>{t("cancelar")}</button>
            </div>
          </div>
        ) : <button type="button" className="boton boton-peligro" onClick={() => setBorrando(true)}>{t("borrar")}</button>}
      </section>
    </div>
  );
}
