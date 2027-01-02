"use client";
import { SelectorModelo } from "@/components/selector-modelo";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Aviso, AvisoTarjeta, LineaFalta, archivo, faltanConGuardar, pedir, postJson, useGuardeAntes, useSondeo } from "./comun";

interface Diseno { estado: string; etapa: string; error: string | null; tomas: string[] }
interface Instalacion { disponible: boolean; instalada: boolean; corriendo: boolean; error: string | null; pasos: { id: string; nombre: string; estado: string }[] }

export interface VozDisenada { id: string; nombre: string }

const EJEMPLOS = ["documental", "radio", "misteriosa", "caricatura", "amiga"] as const;

const ICONO: Record<string, string> = { pendiente: "○", trabajando: "◔", listo: "✓", error: "✗" };

/** Cuando falta VoxCPM2: instalarlo aquí mismo, con su avance (una vez, unos 10 GB). */
function InstalarVoces({ alTerminar }: { alTerminar: () => void }) {
  const t = useTranslations("voces.disenarVoz");
  const { datos, recargar } = useSondeo<Instalacion>("/api/sistema/voxcpm", 3000);
  const [error, setError] = useState<string | null>(null);
  const avisado = useRef(false);
  useEffect(() => {
    if (datos?.instalada && !avisado.current) {
      avisado.current = true;
      alTerminar();
    }
  }, [datos?.instalada, alTerminar]);
  if (!datos) return <p className="text-xs text-tenue">{t("revisando")}</p>;
  if (!datos.disponible) return <p className="text-xs text-tenue">{t("sinTarjeta")}</p>;
  return (
    <div className="space-y-2 rounded-lg border border-borde p-3">
      <p className="text-sm">{t("instalarIntro")}</p>
      {datos.corriendo || datos.pasos.some((p) => p.estado !== "pendiente") ? (
        <ul className="space-y-0.5 text-sm" role="status">
          {datos.pasos.map((p) => (
            <li key={p.id} className={p.estado === "error" ? "text-red-300" : p.estado === "listo" ? "text-emerald-300" : ""}>{ICONO[p.estado] ?? "○"} {p.nombre}</li>
          ))}
        </ul>
      ) : null}
      {datos.error && <Aviso tipo="error">{t("noSePudoInstalar", { error: datos.error })}</Aviso>}
      {!datos.corriendo && (
        <button type="button" className="boton boton-primario" onClick={() => {
          setError(null);
          postJson("/api/sistema/voxcpm", {}).then(recargar, (e: Error) => setError(e.message));
        }}>{datos.error ? t("intentarDeNuevo") : t("instalarCreador")}</button>
      )}
      {datos.corriendo && <p className="text-xs text-tenue">{t("sigueSolo")}</p>}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}

/**
 * Crear una voz nueva describiéndola: 3 opciones para escuchar, se elige una, se le pone nombre y queda en
 * la biblioteca de voces. Se usa en la voz del proyecto y en el paso «Nombre y voz» del avatar.
 */
export function DisenarVoz({ instalada, nombreSugerido = "", alGuardar, alCancelar, alInstalar }: {
  instalada: boolean;
  nombreSugerido?: string;
  alGuardar: (v: VozDisenada) => void;
  alCancelar: () => void;
  /** VoxCPM2 quedó instalado: recargar la lista de voces. */
  alInstalar: () => void;
}) {
  const t = useTranslations("voces.disenarVoz");
  const [descripcion, setDescripcion] = useState("");
  const [pedido, setPedido] = useState<{ propuesta: string; trabajo: string } | null>(null);
  const [diseno, setDiseno] = useState<Diseno | null>(null);
  const [elegida, setElegida] = useState(1);
  const [nombre, setNombre] = useState(nombreSugerido);
  const [error, setError] = useState<string | null>(null);
  const guarde = useGuardeAntes();
  const faltan = faltanConGuardar(guarde, descripcion.trim().length < 8 ? [t("faltaDescribir")] : []);

  // Mientras se diseña, se consulta el avance cada 3 s.
  useEffect(() => {
    if (!pedido) return;
    let vivo = true;
    const tick = async () => {
      try {
        const d = await pedir<Diseno>(`/api/voces/disenar?propuesta=${pedido.propuesta}&trabajo=${pedido.trabajo}`);
        if (!vivo) return;
        setDiseno(d);
        if (d.estado === "pendiente" || d.estado === "corriendo") setTimeout(() => void tick(), 3000);
      } catch (e) {
        if (vivo) setError((e as Error).message);
      }
    };
    void tick();
    return () => {
      vivo = false;
    };
  }, [pedido]);

  if (!instalada) return <InstalarVoces alTerminar={alInstalar} />;

  async function disenar() {
    setError(null);
    setDiseno(null);
    try {
      setPedido(await postJson<{ propuesta: string; trabajo: string }>("/api/voces/disenar", { descripcion }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function guardar() {
    if (!pedido) return;
    setError(null);
    try {
      const r = await postJson<{ voz: VozDisenada }>("/api/voces", { propuesta: pedido.propuesta, toma: elegida, nombre: nombre.trim() || descripcion.slice(0, 40) });
      alGuardar(r.voz);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const otraVez = () => { setPedido(null); setDiseno(null); };

  return (
    <div className="space-y-2 rounded-lg border border-borde p-3">
      <label className="etiqueta" htmlFor="desc-voz">{t("comoQuieres")}</label>
      <textarea id="desc-voz" className="campo min-h-16" maxLength={300} value={descripcion} disabled={Boolean(pedido)}
        placeholder={t("placeholder")} onChange={(e) => setDescripcion(e.target.value)} />
      {!pedido && (
        <div className="flex flex-wrap gap-1">
          {EJEMPLOS.map((e) => <button key={e} type="button" className="rounded-full border border-borde px-2 py-0.5 text-xs hover:bg-white/5" onClick={() => setDescripcion(t(`ejemplos.${e}`))}>{t(`ejemplos.${e}`)}</button>)}
        </div>
      )}
      <p className="text-xs text-tenue">{t("nota")}</p>
      {!pedido && (
        <>
          <AvisoTarjeta g={guarde}>{t("avisoTarjeta")}</AvisoTarjeta>
          <div className="flex gap-2">
            <SelectorModelo tarea="voz-disenada" />
            <button type="button" className="boton boton-primario" disabled={faltan.length > 0} aria-describedby={faltan.length ? guarde.idFalta : undefined}
              onClick={() => void disenar()}>{t("crear3")}</button>
            <button type="button" className="boton" onClick={alCancelar}>{t("cancelar")}</button>
          </div>
          <LineaFalta id={guarde.idFalta} faltan={faltan} />
        </>
      )}
      {pedido && diseno && (diseno.estado === "pendiente" || diseno.estado === "corriendo") && (
        <p className="text-sm" role="status">{diseno.estado === "pendiente" ? t("enLaFila") : diseno.etapa || t("creando")}</p>
      )}
      {pedido && diseno?.estado === "fallido" && (
        <Aviso tipo="error">
          {t("noSePudieronCrear", { error: diseno.error ?? "" })}
          <button type="button" className="boton ml-2" onClick={otraVez}>{t("probarDeNuevo")}</button>
        </Aviso>
      )}
      {pedido && diseno?.estado === "hecho" && (
        <fieldset className="space-y-2">
          <legend className="etiqueta">{t("escucha")}</legend>
          {diseno.tomas.map((toma, i) => (
            <label key={toma} className={`flex items-center gap-2 rounded border p-2 ${elegida === i + 1 ? "border-sky-500" : "border-borde"}`}>
              <input type="radio" name="toma" checked={elegida === i + 1} onChange={() => setElegida(i + 1)} />
              <span className="w-20 shrink-0 text-sm">{t("opcion", { n: i + 1 })}</span>
              <audio controls preload="none" src={archivo(toma)} className="h-8 w-full" />
            </label>
          ))}
          <label className="etiqueta" htmlFor="nombre-voz">{t("ponleNombre")}</label>
          <input id="nombre-voz" className="campo" maxLength={60} value={nombre} placeholder={t("ejemploNombre")} onChange={(e) => setNombre(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="boton boton-primario" onClick={() => void guardar()}>{t("guardarEsta")}</button>
            <button type="button" className="boton" onClick={otraVez}>{t("ningunaMeGusta")}</button>
          </div>
        </fieldset>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}
