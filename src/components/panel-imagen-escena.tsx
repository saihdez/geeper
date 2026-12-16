"use client";
import { EnlaceWorkflows } from "@/components/enlace-workflows";
import { SelectorModelo } from "@/components/selector-modelo";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Aviso, AvisoTarjeta, Barra, LineaFalta, faltanConGuardar, postJson, useGuardeAntes, useSondeo } from "./comun";

interface TrabajoV { id: string; estado: string; etapa: string | null; progreso: number; error: string | null; escena: string | null }
interface Datos { falta: string | null; trabajos: TrabajoV[] }

const MODOS = ["retocar", "crear"] as const;
type Modo = (typeof MODOS)[number];

/**
 * «Imagen con IA» en cada escena: retocar la imagen que se ve con una instrucción o dibujar una nueva
 * (imagen-escena.ts, en la tarjeta de este equipo). La nueva reemplaza la de la escena; «Historial» la deshace.
 */
export function PanelImagenEscena({ proyectoId, escena, numero, ocupado }: { proyectoId: string; escena: string; numero: number; ocupado: boolean }) {
  const t = useTranslations("paneles.imagenEscena");
  const [abierto, setAbierto] = useState(false);
  return (
    <details className="text-sm" open={abierto} onToggle={(ev) => setAbierto((ev.target as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer text-tenue">{t("resumen")} <span className="text-xs">{t("resumenAyuda")}</span></summary>
      {abierto && <Form proyectoId={proyectoId} escena={escena} numero={numero} ocupado={ocupado} />}
    </details>
  );
}

function Form({ proyectoId, escena, numero, ocupado }: { proyectoId: string; escena: string; numero: number; ocupado: boolean }) {
  const t = useTranslations("paneles.imagenEscena");
  const tc = useTranslations("comun");
  const tp = useTranslations("paneles.comun");
  const { datos, recargar } = useSondeo<Datos>(`/api/proyectos/${proyectoId}/imagen-escena`, 3000);
  const [modo, setModo] = useState<Modo>("retocar");
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guarde = useGuardeAntes();
  if (!datos) return <p className="mt-2 text-xs text-tenue">{tc("cargando")}</p>;
  if (datos.falta) return <div className="mt-3"><Aviso tipo="alerta">{datos.falta}</Aviso></div>;
  const trabajo = datos.trabajos.find((x) => x.escena === escena);
  const faltan = faltanConGuardar(guarde, texto.trim().length < 3 ? [modo === "crear" ? t("faltaDescribir") : t("faltaCambio")] : []);

  async function enviar() {
    setError(null);
    setEnviando(true);
    try {
      await postJson(`/api/proyectos/${proyectoId}/imagen-escena`, { escena, pedido: { modo, texto: texto.trim() } });
      await recargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  if (trabajo && trabajo.estado !== "fallido") {
    return (
      <div className="mt-3 space-y-1" role="status">
        <p>{trabajo.estado === "pendiente" ? t("enFila") : trabajo.etapa || t("dibujando")} {t("alTerminar", { numero })}</p>
        <Barra valor={trabajo.progreso} etiqueta={t("avance", { numero })} />
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-3">
      {trabajo?.estado === "fallido" && <Aviso tipo="error">{t("fallo", { error: trabajo.error || t("falloSinMotivo") })}</Aviso>}
      <div className="space-y-1">
        <p className="etiqueta">{t("paso1")}</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="group" aria-label={t("queHacer")}>
          {MODOS.map((o) => (
            <button key={o} type="button" aria-pressed={modo === o} onClick={() => setModo(o)}
              className={`rounded border p-2 text-left ${modo === o ? "border-acento bg-acento/10" : "border-borde hover:border-acento/60"}`}>
              <span className="block text-sm font-medium">{t(`modo.${o}`)}</span>
              <span className="block text-xs text-tenue">{t(`modo.${o}Texto`)}</span>
            </button>
          ))}
        </div>
      </div>
      <label className="block space-y-1" htmlFor={`imagen-ia-${escena}`}>
        <span className="etiqueta">{modo === "crear" ? t("paso2Crear") : t("paso2Retocar")}</span>
        <textarea id={`imagen-ia-${escena}`} className="campo min-h-16" maxLength={400} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={t(`modo.${modo}Ejemplo`)} />
      </label>
      <p className="text-xs text-tenue">{t("nota", { numero })}</p>
      <AvisoTarjeta g={guarde} />
      <div className="space-y-1">
        <SelectorModelo tarea="imagen-escena" />
        <button type="button" className="boton boton-primario" disabled={ocupado || enviando || faltan.length > 0}
          aria-describedby={faltan.length ? guarde.idFalta : undefined} onClick={() => void enviar()}>
          {enviando ? tp("enviando") : modo === "crear" ? t("paso3Crear") : t("paso3Retocar")}
        </button>
        <LineaFalta id={guarde.idFalta} faltan={faltan} />
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <EnlaceWorkflows categoria="Imágenes" proyecto={proyectoId} escena={escena} />
    </div>
  );
}
