"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useTextoNegocio } from "@/i18n/ajustes";
import { hoyIso, MAX_DATOS, MAX_LETRAS_DATO, porRevisar, TIPOS_DATO, vencido, type AccionMemoria, type Dato, type TipoDato } from "@/lib/memoria";
import { Aviso } from "./comun";
import { useMemoria } from "./use-memoria";

const VACIO = { texto: "", tipo: "precio" as TipoDato, vence: "" };

/** Marcas, productos, lugares y personas: para subtítulos y traducciones. */
function Palabras({ lista, ocupado, guardar }: { lista: string[]; ocupado: boolean; guardar: (v: string[]) => Promise<boolean> }) {
  const t = useTranslations("ajustes.datosNegocio");
  const [texto, setTexto] = useState<string | null>(null);
  const valor = texto ?? lista.join(", ");
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => {
      e.preventDefault();
      const palabras = valor.split(/[,\n;]/).map((p) => p.trim().slice(0, 40)).filter(Boolean);
      void guardar(palabras).then((ok) => ok && setTexto(null));
    }}>
      <label className="grow basis-64 text-sm">
        <span className="etiqueta">{t("palabras")}</span>
        <input className="campo w-full" value={valor} maxLength={1000} placeholder={t("ejPalabras")} onChange={(e) => setTexto(e.target.value)} />
      </label>
      <button type="submit" className="boton" disabled={ocupado || texto === null}>{t("guardarPalabras")}</button>
    </form>
  );
}

/** «Datos de tu negocio», plegado dentro de «Mis negocios»: precios, horarios y demás, anotados una vez. */
export function DatosNegocio() {
  const t = useTranslations("ajustes.datosNegocio");
  const nombres = useTextoNegocio();
  const { datos, cambiar } = useMemoria();
  const [form, setForm] = useState<typeof VACIO & { id?: string }>(VACIO);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  if (!datos?.negocio) return null;
  const { negocio, memoria, roto } = datos;
  const hoy = hoyIso();

  async function correr(a: AccionMemoria): Promise<boolean> {
    setError(null);
    setGuardando(true);
    try {
      await cambiar(negocio.id, a);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setGuardando(false);
    }
  }
  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (await correr({ accion: "dato", ...form })) setForm(VACIO);
  }
  const editar = (d: Dato) => setForm({ id: d.id, texto: d.texto, tipo: d.tipo, vence: d.vence ?? "" });
  const lleno = !form.id && memoria.datos.length >= MAX_DATOS;

  return (
    <details className="tarjeta p-4">
      <summary className="cursor-pointer font-medium">
        {t("titulo", { nombre: negocio.nombre })} <span className="font-normal text-tenue">{t("ejemplos", { n: memoria.datos.length })}</span>
      </summary>
      <div className="mt-3 space-y-3">
        <p className="text-sm text-tenue">{t("intro")}</p>
        {roto && <Aviso tipo="error">{t("roto")}</Aviso>}
        <ul className="space-y-2">
          {memoria.datos.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-borde p-3 text-sm">
              <div className="min-w-0 flex-1 basis-56">
                <p className={`break-words ${vencido(d, hoy) ? "text-tenue line-through" : ""}`}>{d.texto}</p>
                <p className="text-xs text-tenue">
                  {nombres.tipoDato(d.tipo)}
                  {d.vence && !vencido(d, hoy) ? t("hasta", { fecha: d.vence }) : ""}
                  {vencido(d, hoy) && <span className="ml-1 text-amber-300">{t("vencio")}</span>}
                </p>
              </div>
              {porRevisar(d, hoy) && (
                <span className="flex items-center gap-2 text-amber-300">
                  {t("sigue")}
                  <button type="button" className="boton py-1" disabled={guardando} onClick={() => void correr({ accion: "sigue", id: d.id })}>{t("siSigue")}</button>
                </span>
              )}
              <button type="button" className="boton py-1" onClick={() => editar(d)}>{t("editar")}</button>
              <button type="button" className="boton py-1" disabled={guardando} aria-label={t("borrarDato", { texto: d.texto })}
                onClick={() => { if (confirm(t("confirmarBorrar", { texto: d.texto }))) void correr({ accion: "borrarDato", id: d.id }); }}>{t("borrar")}</button>
            </li>
          ))}
        </ul>
        {!roto && (
          <form onSubmit={(e) => void guardar(e)} className="flex flex-wrap items-end gap-2">
            <label className="grow basis-64 text-sm">
              <span className="etiqueta">{form.id ? t("cambiarDato") : t("nuevoDato")}</span>
              <input className="campo w-full" value={form.texto} maxLength={MAX_LETRAS_DATO} required
                placeholder={t("ejDato")} onChange={(e) => setForm({ ...form, texto: e.target.value })} />
            </label>
            <label className="text-sm">
              <span className="etiqueta">{t("es")}</span>
              <select className="campo" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoDato })}>
                {(Object.keys(TIPOS_DATO) as TipoDato[]).map((id) => <option key={id} value={id}>{nombres.tipoDato(id)}</option>)}
              </select>
            </label>
            <label className="text-sm">
              <span className="etiqueta">{t("valeHasta")}</span>
              <input type="date" className="campo" value={form.vence} onChange={(e) => setForm({ ...form, vence: e.target.value })} />
            </label>
            <button type="submit" className="boton boton-primario" disabled={guardando || lleno || !form.texto.trim()}>{form.id ? t("guardar") : t("anadir")}</button>
            {form.id && <button type="button" className="boton" onClick={() => setForm(VACIO)}>{t("cancelar")}</button>}
          </form>
        )}
        {!roto && <Palabras key={negocio.id} lista={memoria.palabras ?? []} ocupado={guardando} guardar={(palabras) => correr({ accion: "palabras", palabras })} />}
        {lleno && <p className="text-xs text-amber-300">{t("caben", { n: MAX_DATOS })}</p>}
        {error && <Aviso tipo="error">{error}</Aviso>}
      </div>
    </details>
  );
}
