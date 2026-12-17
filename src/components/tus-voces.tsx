"use client";
/**
 * Tus voces: las que creaste describiéndolas o copiaste de una grabación (voces.ts). Se eligen escuchándolas,
 * se les cambia el nombre o la descripción, se quitan y se suman nuevas. La usan el avatar y «Crear audio»,
 * así que una voz hecha en un lado aparece en el otro.
 */
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Aviso, archivo, pedir, useSondeo } from "./comun";
import { ClonarVoz } from "./clonar-voz";
import { DisenarVoz } from "./disenar-voz";

interface Guardada { id: string; nombre: string; descripcion: string; muestra: string }
interface Voces { instalada: boolean; guardadas: Guardada[] }

function EditarVoz({ voz, alTerminar }: { voz: Guardada; alTerminar: (cambio: boolean) => void }) {
  const t = useTranslations("voces.tusVoces");
  const [nombre, setNombre] = useState(voz.nombre);
  const [descripcion, setDescripcion] = useState(voz.descripcion);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idNombre = useId();
  const idDescripcion = useId();
  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      await pedir(`/api/voces/${voz.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ nombre, descripcion }) });
      alTerminar(true);
    } catch (err) {
      setError((err as Error).message);
      setGuardando(false);
    }
  }
  return (
    <form onSubmit={(e) => void guardar(e)} className="w-full space-y-2">
      <label htmlFor={idNombre} className="etiqueta">{t("nombre")}</label>
      <input id={idNombre} className="campo" value={nombre} maxLength={60} required onChange={(e) => setNombre(e.target.value)} />
      <label htmlFor={idDescripcion} className="etiqueta">{t("descripcion")}</label>
      <textarea id={idDescripcion} className="campo" rows={3} maxLength={300} value={descripcion} placeholder={t("descripcionAyuda")} onChange={(e) => setDescripcion(e.target.value)} />
      {error && <p className="text-xs text-red-300">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" className="boton" disabled={guardando || !nombre.trim()}>{guardando ? t("guardando") : t("guardar")}</button>
        <button type="button" className="boton" onClick={() => alTerminar(false)}>{t("cancelar")}</button>
      </div>
    </form>
  );
}

export function TusVoces({ idioma = "es", elegida, elegir, nombreSugerido = "", alCambiar }: {
  idioma?: string;
  /** El id de la voz guardada que está elegida, si es una de éstas. */
  elegida: string | null;
  elegir: (v: { id: string; nombre: string }) => void;
  nombreSugerido?: string;
  /** Después de crear, editar o quitar una voz (para refrescar otras listas). */
  alCambiar?: () => void;
}) {
  const t = useTranslations("voces.tusVoces");
  const { datos, recargar } = useSondeo<Voces>(`/api/voces?idioma=${encodeURIComponent(idioma)}`, 120_000);
  const [creando, setCreando] = useState(false);
  const [clonando, setClonando] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);

  const cambio = async () => {
    await recargar();
    alCambiar?.();
  };

  async function quitar(v: Guardada) {
    if (!confirm(t("confirmarQuitar", { nombre: v.nombre }))) return;
    setAviso(null);
    try {
      const r = await pedir<{ avatares: string[] }>(`/api/voces/${v.id}`, { method: "DELETE" });
      setAviso({ tipo: "ok", texto: r.avatares.length ? t("quitadaConAvatares", { nombre: v.nombre, avatares: r.avatares.join(", ") }) : t("quitada", { nombre: v.nombre }) });
      await cambio();
    } catch (err) {
      setAviso({ tipo: "error", texto: (err as Error).message });
    }
  }

  const guardada = (v: { id: string; nombre: string }) => {
    elegir(v);
    setCreando(false);
    setClonando(false);
    setAviso({ tipo: "ok", texto: t("lista", { nombre: v.nombre }) });
    void cambio();
  };

  if (!datos) return <p className="text-xs text-tenue">{t("cargando")}</p>;
  return (
    <div className="space-y-2">
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
      {datos.guardadas.length > 0 && (
        <div className="rejilla-tarjetas gap-2 [--min-tarjeta:18rem]" role="radiogroup" aria-label={t("titulo")}>
          {datos.guardadas.map((v) => {
            const esta = elegida === v.id;
            return (
              <div key={v.id} className={`flex flex-wrap items-center gap-2 rounded-lg border p-2 ${esta ? "border-cyan-500 bg-cyan-950/30" : "border-borde"}`}>
                {editando === v.id ? (
                  <EditarVoz voz={v} alTerminar={(c) => { setEditando(null); if (c) void cambio(); }} />
                ) : (
                  <>
                    <label className="flex min-w-40 flex-1 cursor-pointer items-start gap-2">
                      <input type="radio" className="mt-1" checked={esta} onChange={() => elegir({ id: v.id, nombre: v.nombre })} />
                      <span className="min-w-0"><span className="block text-sm">{v.nombre}</span><span className="line-clamp-2 block text-xs text-tenue" title={v.descripcion}>{v.descripcion || t("creadaPorTi")}</span></span>
                    </label>
                    <audio controls preload="none" src={archivo(v.muestra)} className="h-8 w-full" aria-label={t("muestraDe", { nombre: v.nombre })} />
                    <div className="ml-auto flex gap-3 text-xs">
                      <button type="button" className="text-tenue hover:text-white" onClick={() => setEditando(v.id)}>{t("editar")}</button>
                      <button type="button" className="text-tenue hover:text-red-200" onClick={() => void quitar(v)}>{t("quitar")}</button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
      {creando ? (
        <DisenarVoz instalada={datos.instalada} nombreSugerido={nombreSugerido} alInstalar={recargar} alCancelar={() => setCreando(false)} alGuardar={guardada} />
      ) : clonando ? (
        <ClonarVoz nombreSugerido={nombreSugerido} idioma={idioma} alCancelar={() => setClonando(false)} alGuardar={guardada} />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="boton" onClick={() => setClonando(true)}>{t("usarMiVoz")}</button>
          <button type="button" className="boton" onClick={() => setCreando(true)}>{t("crearDescribiendola")}</button>
          <span className="text-xs text-tenue">{t("ningunaConvence")}</span>
        </div>
      )}
    </div>
  );
}
