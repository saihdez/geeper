"use client";
import { useState } from "react";
import { hoyIso, MAX_DATOS, MAX_LETRAS_DATO, porRevisar, TIPOS_DATO, vencido, type AccionMemoria, type Dato, type TipoDato } from "@/lib/memoria";
import { Aviso } from "./comun";
import { useMemoria } from "./use-memoria";

const VACIO = { texto: "", tipo: "precio" as TipoDato, vence: "" };

/** Marcas, productos, lugares y personas: para subtítulos y traducciones. */
function Palabras({ lista, ocupado, guardar }: { lista: string[]; ocupado: boolean; guardar: (v: string[]) => Promise<boolean> }) {
  const [texto, setTexto] = useState<string | null>(null);
  const valor = texto ?? lista.join(", ");
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => {
      e.preventDefault();
      const palabras = valor.split(/[,\n;]/).map((p) => p.trim().slice(0, 40)).filter(Boolean);
      void guardar(palabras).then((ok) => ok && setTexto(null));
    }}>
      <label className="grow basis-64 text-sm">
        <span className="etiqueta">Palabras que se escriben así (separadas con comas)</span>
        <input className="campo w-full" value={valor} maxLength={1000} placeholder="Ej.: Café Aurora, Doña Mari, Santa Ana" onChange={(e) => setTexto(e.target.value)} />
      </label>
      <button type="submit" className="boton" disabled={ocupado || texto === null}>Guardar palabras</button>
    </form>
  );
}

/** «Datos de tu negocio», plegado dentro de «Mis negocios»: precios, horarios y demás, anotados una vez. */
export function DatosNegocio() {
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
        Datos de {negocio.nombre} <span className="font-normal text-tenue">(precios, horarios, qué ofreces{memoria.datos.length ? `: ${memoria.datos.length}` : ""})</span>
      </summary>
      <div className="mt-3 space-y-3">
        <p className="text-sm text-tenue">Anótalos una vez y Geeper los usa cuando escribe. Solo cosas de tu negocio que dirías en público: si usas la IA por internet, van con el pedido.</p>
        {roto && <Aviso tipo="error">No pude leer los datos guardados. No los toqué: siguen en la carpeta de datos de Geeper.</Aviso>}
        <ul className="space-y-2">
          {memoria.datos.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-borde p-3 text-sm">
              <div className="min-w-0 flex-1 basis-56">
                <p className={`break-words ${vencido(d, hoy) ? "text-tenue line-through" : ""}`}>{d.texto}</p>
                <p className="text-xs text-tenue">
                  {TIPOS_DATO[d.tipo]}
                  {d.vence && !vencido(d, hoy) ? ` · hasta el ${d.vence}` : ""}
                  {vencido(d, hoy) && <span className="ml-1 text-amber-300">Venció: no se usa</span>}
                </p>
              </div>
              {porRevisar(d, hoy) && (
                <span className="flex items-center gap-2 text-amber-300">
                  ¿Sigue igual?
                  <button type="button" className="boton py-1" disabled={guardando} onClick={() => void correr({ accion: "sigue", id: d.id })}>Sí, sigue</button>
                </span>
              )}
              <button type="button" className="boton py-1" onClick={() => editar(d)}>Editar</button>
              <button type="button" className="boton py-1" disabled={guardando} aria-label={`Borrar el dato «${d.texto}»`}
                onClick={() => { if (confirm(`¿Borrar «${d.texto}»?`)) void correr({ accion: "borrarDato", id: d.id }); }}>Borrar</button>
            </li>
          ))}
        </ul>
        {!roto && (
          <form onSubmit={(e) => void guardar(e)} className="flex flex-wrap items-end gap-2">
            <label className="grow basis-64 text-sm">
              <span className="etiqueta">{form.id ? "Cambiar el dato" : "Nuevo dato"}</span>
              <input className="campo w-full" value={form.texto} maxLength={MAX_LETRAS_DATO} required
                placeholder="Ej.: El corte de cabello cuesta 8.000 colones" onChange={(e) => setForm({ ...form, texto: e.target.value })} />
            </label>
            <label className="text-sm">
              <span className="etiqueta">Es…</span>
              <select className="campo" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoDato })}>
                {Object.entries(TIPOS_DATO).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
              </select>
            </label>
            <label className="text-sm">
              <span className="etiqueta">Vale hasta (opcional)</span>
              <input type="date" className="campo" value={form.vence} onChange={(e) => setForm({ ...form, vence: e.target.value })} />
            </label>
            <button type="submit" className="boton boton-primario" disabled={guardando || lleno || !form.texto.trim()}>{form.id ? "Guardar" : "Añadir"}</button>
            {form.id && <button type="button" className="boton" onClick={() => setForm(VACIO)}>Cancelar</button>}
          </form>
        )}
        {!roto && <Palabras key={negocio.id} lista={memoria.palabras ?? []} ocupado={guardando} guardar={(palabras) => correr({ accion: "palabras", palabras })} />}
        {lleno && <p className="text-xs text-amber-300">Caben {MAX_DATOS} datos. Borra uno que ya no sirva.</p>}
        {error && <Aviso tipo="error">{error}</Aviso>}
      </div>
    </details>
  );
}
