"use client";
/**
 * Ajustar a gusto una voz de estudio (ajustes-voz.ts): mover los controles, escuchar cómo queda (usa la tarjeta, sólo al
 * pedirlo), comparar con lo ya probado y guardarla en «Tus voces».
 */
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { CONTROLES_VOZ, leerAjustes, ponerAjustes, TOPE_AJUSTE } from "@/lib/ajustes-voz";
import { LineaMuestras } from "./avance-muestras";
import { archivo, postJson } from "./comun";
import { useMuestrasEstudio } from "./use-muestras-estudio";
import { componiendo } from "@/lib/teclado";

const PREFIJO = "zonos3:";
const MAX_PRUEBAS = 5;

export function AjustarVoz({ voz, original, idioma, cambiar, alGuardar }: {
  /** «zonos3:Ximena_es_F_1~a1», con los ajustes de ahora. */
  voz: string;
  /** Como venía al elegirla. */
  original: string;
  idioma: string;
  cambiar: (voz: string) => void;
  alGuardar: (v: { id: string; nombre: string }) => Promise<void>;
}) {
  const t = useTranslations("voces.ajustarVoz");
  const [pruebas, setPruebas] = useState<{ voz: string; ruta: string; n: number }[]>([]);
  const [nombre, setNombre] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const muestras = useMuestrasEstudio({ idioma, voz: original }, (ruta, pedida) => {
    if (ruta && pedida) setPruebas((p) => [{ voz: pedida, ruta, n: (p[0]?.n ?? 0) + 1 }, ...p.filter((x) => x.voz !== pedida)].slice(0, MAX_PRUEBAS));
  });
  const id = useId();
  const { voz: base, ajustes } = leerAjustes(voz.slice(PREFIJO.length));
  const escuchada = pruebas.some((p) => p.voz === voz);

  async function guardar() {
    setGuardando(true);
    setError(null);
    try {
      const r = await postJson<{ voz: { id: string; nombre: string } }>("/api/voces", { estudio: voz, nombre });
      setNombre("");
      await alGuardar(r.voz);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <fieldset className="min-w-0 space-y-4 sm:col-span-2">
      <legend className="etiqueta">{t("titulo")}</legend>
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        {CONTROLES_VOZ.map((c) => {
          const valor = ajustes[c.id] ?? 0;
          const menos = t(`controles.${c.id}.menos`);
          const mas = t(`controles.${c.id}.mas`);
          const lado = valor < 0 ? menos : mas;
          return (
            <div key={c.id}>
              <label htmlFor={`${id}-${c.id}`} className="text-sm">{t(`controles.${c.id}.nombre`)}</label>
              <input id={`${id}-${c.id}`} type="range" min={-TOPE_AJUSTE} max={TOPE_AJUSTE} step={1} value={valor} className="block h-8 w-full accent-sky-400"
                aria-valuetext={valor === 0 ? t("normal") : Math.abs(valor) === TOPE_AJUSTE ? t("mucho", { lado }) : t("unPoco", { lado })}
                onChange={(e) => cambiar(PREFIJO + ponerAjustes(base, { ...ajustes, [c.id]: Number(e.target.value) }))} />
              <div className="flex justify-between gap-2 text-xs text-tenue" aria-hidden="true"><span>{menos}</span><span>{mas}</span></div>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="boton" disabled={muestras.creando} onClick={() => void muestras.crear(voz)}>{muestras.creando ? t("preparando") : t("escuchar")}</button>
        {voz !== original && <button type="button" className="boton" onClick={() => cambiar(original)}>{t("comoVenia")}</button>}
        {!muestras.creando && <p className="text-xs text-tenue">{t("usaTarjeta")}</p>}
      </div>
      <LineaMuestras m={muestras} />
      {pruebas.length > 0 && (
        <ul className="space-y-2" aria-label={t("probadas")}>
          {pruebas.map((p) => (
            <li key={p.voz} className="flex flex-wrap items-center gap-2 rounded-[10px] border border-borde p-2">
              <span className="w-20 text-sm">{t("prueba", { n: p.n })}</span>
              <audio controls preload="none" src={archivo(p.ruta)} className="h-9 min-w-48 flex-1" aria-label={t("prueba", { n: p.n })} />
              {p.voz === voz
                ? <span className="text-xs text-tenue">{t("esLaDeAhora")}</span>
                : <button type="button" className="boton text-xs" onClick={() => cambiar(p.voz)}>{t("volverAEsta")}</button>}
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-1">
        <label htmlFor={`${id}-nombre`} className="etiqueta">{t("guardarla")}</label>
        <div className="flex flex-wrap gap-2">
          <input id={`${id}-nombre`} className="campo min-w-40 flex-1" maxLength={60} value={nombre} placeholder={t("ejemploNombre")} onChange={(e) => setNombre(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || componiendo(e)) return;
              e.preventDefault(); // Está dentro del formulario de «Crear»: Enter guarda la voz, no crea el audio.
              if (escuchada && nombre.trim() && !guardando) void guardar();
            }} />
          <button type="button" className="boton" disabled={!escuchada || !nombre.trim() || guardando} onClick={() => void guardar()}>{guardando ? t("guardando") : t("guardar")}</button>
        </div>
        {!escuchada && <p className="text-xs text-tenue">{t("primeroEscucha")}</p>}
      </div>
      {(error ?? muestras.error) && <p role="alert" className="text-xs text-naranja">{error ?? muestras.error}</p>}
    </fieldset>
  );
}
