"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Aviso, archivo, pedir, useSondeo } from "./comun";
import { ClonarVoz } from "./clonar-voz";
import { DisenarVoz } from "./disenar-voz";
import { VocesEstudio, type DatosEstudio } from "./voces-estudio";

interface Kokoro { voz: string; nombre: string; detalle: string }
interface Guardada { id: string; nombre: string; descripcion: string; muestra: string }
interface Voces { instalada: boolean; licencia: string; kokoro: Kokoro[]; guardadas: Guardada[]; estudio?: DatosEstudio }

export type MotorVoz = "kokoro" | "mpt" | "voxcpm" | "wan2gp";

/** ¿Es ésta la voz que tiene el proyecto? (MPT antepone «kokoro:»). */
function enUso(actual: { motor: string; voz: string }, motor: MotorVoz, voz: string): boolean {
  if (motor === "voxcpm" || motor === "wan2gp") return actual.motor === motor && actual.voz === voz;
  return actual.motor !== "voxcpm" && actual.motor !== "wan2gp" && actual.voz.split(":").pop() === voz;
}

/** `latina`: la voz rápida como suena en los videos con acento latino. */
export function Escuchar({ ruta, kokoro, latina = false }: { ruta?: string; kokoro?: string; latina?: boolean }) {
  const t = useTranslations("editor.elegirVoz");
  const [src, setSrc] = useState<string | null>(ruta ? archivo(ruta) : null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (src) return <audio controls preload="none" src={src} className="h-8 w-full" />;
  return (
    <div className="space-y-1">
      <button type="button" className="boton" disabled={cargando} onClick={() => {
        setCargando(true);
        pedir<{ ruta: string }>(`/api/voces/muestra?kokoro=${kokoro}${latina ? "&latina" : ""}`)
          .then((r) => setSrc(archivo(r.ruta)))
          .catch((e: Error) => setError(e.message))
          .finally(() => setCargando(false));
      }}>{cargando ? t("preparandoMuestra") : t("escuchar")}</button>
      {error && <p className="text-xs text-red-300">{error}</p>}
    </div>
  );
}

/**
 * Elegir la voz del video escuchándola (no por el nombre del modelo) y crear una nueva describiéndola.
 * `usar` cambia la voz del proyecto y ofrece ponerla en el video (regenerar el guion completo).
 */
export function ElegirVoz({ actual, idioma, usar, ocupado }: { actual: { motor: string; voz: string; acento?: "latino" }; idioma: string; usar: (motor: MotorVoz, voz: string, nombre: string) => Promise<void>; ocupado: boolean }) {
  const t = useTranslations("editor.elegirVoz");
  const { datos, recargar } = useSondeo<Voces>(`/api/voces?idioma=${encodeURIComponent(idioma)}`, 60_000);
  const [abierto, setAbierto] = useState(false);
  const [clonando, setClonando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const tarjeta = (clave: string, titulo: string, detalle: string, escuchar: React.ReactNode, motor: MotorVoz, voz: string) => {
    const usa = enUso(actual, motor, voz);
    return (
      <li key={clave} className={`space-y-2 rounded-lg border p-3 ${usa ? "border-sky-500 bg-sky-950/30" : "border-borde"}`}>
        <div>
          <p className="font-medium">{titulo}{usa && <span className="ml-2 rounded bg-sky-800 px-1.5 py-0.5 text-xs">{t("enUso")}</span>}</p>
          <p className="text-xs text-tenue">{detalle}</p>
        </div>
        {escuchar}
        {!usa && <button type="button" className="boton" disabled={ocupado} onClick={() => void usar(motor, voz, titulo)}>{t("usar")}</button>}
      </li>
    );
  };

  return (
    <div className="space-y-3">
      <div>
        <h3 className="font-medium">{t("titulo")}</h3>
        <p className="text-xs text-tenue">{t("ayuda")}</p>
      </div>
      {aviso && <Aviso tipo="ok">{aviso}</Aviso>}
      <ul className="rejilla-tarjetas gap-2">
        {(datos?.kokoro ?? []).map((k) => tarjeta(k.voz, k.nombre, t("rapida", { detalle: k.detalle }), <Escuchar kokoro={k.voz} latina={actual.acento === "latino"} />, "kokoro", k.voz))}
        {(datos?.guardadas ?? []).map((g) => tarjeta(g.id, g.nombre, t("naturalGpu", { origen: g.descripcion ? t("creadaPorTi", { descripcion: g.descripcion }) : t("tuVoz") }), <Escuchar ruta={g.muestra} />, "voxcpm", g.id))}
      </ul>
      {datos?.estudio && (
        <VocesEstudio datos={datos.estudio} guardadas={datos.guardadas} idioma={idioma} actual={actual} ocupado={ocupado}
          usar={(voz, nombre) => usar("wan2gp", voz, nombre)} alCambiar={recargar} />
      )}

      {datos && (abierto ? (
        <DisenarVoz instalada={datos.instalada} alInstalar={recargar} alCancelar={() => setAbierto(false)} alGuardar={(v) => {
          setAviso(t("guardada", { nombre: v.nombre }));
          setAbierto(false);
          recargar();
        }} />
      ) : clonando ? (
        <ClonarVoz alCancelar={() => setClonando(false)} alGuardar={(v) => {
          setAviso(t("clonada", { nombre: v.nombre }));
          setClonando(false);
          recargar();
        }} />
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="boton" onClick={() => setClonando(true)}>{t("usarMiVoz")}</button>
          <button type="button" className="boton" onClick={() => setAbierto(true)}>{t("crearNueva")}</button>
        </div>
      ))}
    </div>
  );
}
