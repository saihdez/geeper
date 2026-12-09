"use client";
import { useState } from "react";
import { UBICACIONES } from "@/lib/anuncios/catalogo";
import { faltaDelPerfil, type IdPreset, type PerfilNegocio } from "@/lib/perfil";
import { LISTA_PRESETS, PRESETS } from "@/lib/presets";
import { Chip } from "./anuncios/ui";
import { PantallaGuiada } from "./pantalla-guiada";

/**
 * «Tu negocio», una sola vez: nombre, tipo y enlace (las tres obligatorias) y, si quiere, dónde publica.
 * Todo lo demás de Geeper parte de aquí. «Saltar por ahora» usa el preset genérico.
 */
export function PrimerArranque({
  alGuardar, alSaltar, subtitulo = false, inicial,
}: {
  alGuardar: (p: Pick<PerfilNegocio, "nombre" | "preset" | "enlace" | "redes">) => Promise<unknown>;
  alSaltar?: () => Promise<unknown>;
  subtitulo?: boolean;
  inicial?: Partial<PerfilNegocio>;
}) {
  const [nombre, setNombre] = useState(inicial?.nombre ?? "");
  const [preset, setPreset] = useState<IdPreset | "">(inicial?.preset ?? "");
  const [enlace, setEnlace] = useState(inicial?.enlace && inicial.enlace !== "-" ? inicial.enlace : "");
  const [redes, setRedes] = useState<string[]>(inicial?.redes ?? []);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const falta = faltaDelPerfil({ nombre, preset: preset || undefined, enlace });
  const recomendadas = preset ? PRESETS[preset].plataformas : [];

  async function correr(f: () => Promise<unknown>) {
    setOcupado(true);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar. Prueba otra vez.");
      setOcupado(false);
    }
  }
  const alternar = (u: string) => setRedes((r) => (r.includes(u) ? r.filter((x) => x !== u) : [...r, u]));

  return (
    <PantallaGuiada
      subtitulo={subtitulo}
      titulo="Cuéntanos de tu negocio"
      intro="Tres datos, una sola vez. Con eso Geeper arma tus videos, anuncios e invitaciones ya con tu estilo."
      falta={falta}
      accion="Guardar y seguir"
      ocupado={ocupado}
      error={error}
      onAccion={() => void correr(() => alGuardar({ nombre: nombre.trim(), preset: preset as IdPreset, enlace: enlace.trim(), redes }))}
      obligatorio={
        <>
          <label className="block text-sm">
            <span className="etiqueta">1. ¿Cómo se llama tu negocio?</span>
            <input className="campo" value={nombre} maxLength={80} placeholder="Salón Luna" autoComplete="organization" onChange={(e) => setNombre(e.target.value)} />
          </label>
          <div>
            <p className="etiqueta" id="tipo-negocio">2. ¿Qué tipo de negocio es?</p>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby="tipo-negocio">
              {LISTA_PRESETS.map((p) => <Chip key={p.id} activo={preset === p.id} onClick={() => setPreset(p.id)}>{p.nombre}</Chip>)}
            </div>
            {preset && <p className="mt-1 text-sm text-tenue">{PRESETS[preset].que}</p>}
          </div>
          <label className="block text-sm">
            <span className="etiqueta">3. ¿Cuál es tu enlace o WhatsApp? (a dónde llevas a la gente)</span>
            <input className="campo" value={enlace} maxLength={300} placeholder="https://tunegocio.com o +506 8888 8888" onChange={(e) => setEnlace(e.target.value)} />
          </label>
        </>
      }
      ajustes={
        <div>
          <p className="etiqueta">¿Dónde publicas? (si no marcas nada, Geeper te recomienda según tu tipo de negocio)</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Dónde publicas">
            {UBICACIONES.map((u) => (
              <Chip key={u.id} activo={redes.includes(u.id)} onClick={() => alternar(u.id)}>
                {u.nombre}{!redes.length && recomendadas.includes(u.id) ? " ·  recomendado" : ""}
              </Chip>
            ))}
          </div>
        </div>
      }
      ajustesTitulo="Más: dónde publicas (opcional)"
    >
      {alSaltar && (
        <button type="button" className="text-sm text-tenue underline hover:text-white" disabled={ocupado} onClick={() => void correr(alSaltar)}>
          Saltar por ahora
        </button>
      )}
    </PantallaGuiada>
  );
}

/** Portada de quien ya contó de su negocio y todavía no tiene videos: un tema listo y a crear (≤ 3 clics). */
export function PrimerVideo({ perfil }: { perfil: PerfilNegocio }) {
  const pr = PRESETS[perfil.preset];
  return (
    <div className="tarjeta space-y-3 p-6">
      <h2 className="text-lg font-semibold">Crea tu primer video</h2>
      <p className="text-sm text-tenue">
        Elige un tema y Geeper arma el video por ti. Usando: {pr.nombre}{perfil.nombre !== "Mi negocio" ? ` · ${perfil.nombre}` : ""}.
      </p>
      <ul className="flex flex-wrap gap-2" aria-label="Temas para empezar">
        {pr.temas.slice(0, 4).map((t) => (
          <li key={t}>
            <a className="boton" href={`/nuevo?tema=${encodeURIComponent(t)}`}>{t}</a>
          </li>
        ))}
      </ul>
      <a className="boton boton-primario" href="/nuevo">Crear un video</a>
    </div>
  );
}
