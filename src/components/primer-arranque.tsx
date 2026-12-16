"use client";
import { KOKORO } from "@/lib/voces-kokoro";
import { MarcaDeWeb } from "./editor-plantilla";
import { useState } from "react";
import { UBICACIONES } from "@/lib/anuncios/catalogo";
import type { NegocioDesdeLink } from "@/lib/negocio-desde-link";
import { faltaDelPerfil, type IdPreset, type PerfilNegocio } from "@/lib/perfil";
import { LISTA_PRESETS, PRESETS } from "@/lib/presets";
import { Chip } from "./anuncios/ui";
import { Aviso, postJson } from "./comun";
import { PantallaGuiada } from "./pantalla-guiada";
import { ruta } from "@/lib/web";
import { usePasoNegocio } from "./use-paso-negocio";

/**
 * «Tu negocio», una sola vez: nombre, tipo y enlace (las tres obligatorias) y, si quiere, dónde publica.
 * Todo lo demás de Geeper parte de aquí. «Saltar por ahora» usa el preset genérico.
 */
export function PrimerArranque({
  alGuardar, alSaltar, alCancelar, subtitulo = false, inicial, titulo = "Cuéntanos de tu negocio", accion = "Guardar y seguir",
}: {
  /** `letras`: la de la página leída con «Rellenar por mí»; no es parte del perfil. */
  alGuardar: (p: Pick<PerfilNegocio, "nombre" | "preset" | "enlace" | "redes"> & Partial<Pick<PerfilNegocio, "colores" | "logo" | "ciudad" | "idioma" | "voz">>, letras?: NegocioDesdeLink["letras"]) => Promise<unknown>;
  alSaltar?: () => Promise<unknown>;
  alCancelar?: () => void;
  titulo?: string;
  accion?: string;
  subtitulo?: boolean;
  inicial?: Partial<PerfilNegocio>;
}) {
  const [nombre, setNombre] = useState(inicial?.nombre ?? "");
  const [preset, setPreset] = useState<IdPreset | "">(inicial?.preset ?? "");
  const [enlace, setEnlace] = useState(inicial?.enlace && inicial.enlace !== "-" ? inicial.enlace : "");
  const [redes, setRedes] = useState<string[]>(inicial?.redes ?? []);
  const [ocupado, setOcupado] = useState(false);
  // Opcionales: lo que no se toca, no se guarda y manda el tipo de negocio.
  const [color, setColor] = useState(inicial?.colores?.principal ?? "");
  const [logo, setLogo] = useState(inicial?.logo ?? "");
  const [ciudad, setCiudad] = useState(inicial?.ciudad ?? "");
  const [idioma, setIdioma] = useState(inicial?.idioma ?? "es");
  const [voz, setVoz] = useState(inicial?.voz ?? "");
  const [error, setError] = useState<string | null>(null);
  // «Pega tu link»: lo que se leyó, para contar qué se llenó y qué falta.
  const [link, setLink] = useState("");
  const [leyendo, setLeyendo] = useState(false);
  const [leido, setLeido] = useState<NegocioDesdeLink | null>(null);
  const [errorLink, setErrorLink] = useState<string | null>(null);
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
  async function analizar() {
    setLeyendo(true);
    setErrorLink(null);
    setLeido(null);
    try {
      const d = await postJson<NegocioDesdeLink>("/api/perfil/analizar", { url: link });
      // Lo encontrado se pone; lo que no, se queda como estaba.
      if (d.nombre) setNombre(d.nombre);
      if (d.preset) setPreset(d.preset);
      setEnlace(d.enlace);
      if (d.redes.length) setRedes(d.redes);
      setColor(d.color ?? inicial?.colores?.principal ?? "");
      setLogo(d.logo ?? inicial?.logo ?? "");
      if (d.ciudad) setCiudad(d.ciudad);
      if (d.idioma && d.idioma !== idioma) {
        setIdioma(d.idioma);
        setVoz("");
      }
      setLeido(d);
    } catch (e) {
      setErrorLink(e instanceof Error ? e.message : String(e));
    } finally {
      setLeyendo(false);
    }
  }
  const alternar = (u: string) => setRedes((r) => (r.includes(u) ? r.filter((x) => x !== u) : [...r, u]));

  return (
    <PantallaGuiada
      subtitulo={subtitulo}
      titulo={titulo}
      intro={alCancelar ? "Con estos datos Geeper arma lo que crees para este negocio." : "Tres datos, una sola vez. Con eso Geeper arma tus videos, anuncios e invitaciones ya con tu estilo."}
      falta={falta}
      accion={accion}
      ocupado={ocupado}
      error={error}
      onAccion={() => void correr(() => alGuardar({ nombre: nombre.trim(), preset: preset as IdPreset, enlace: enlace.trim(), redes, idioma, ciudad: ciudad.trim() || undefined, voz: voz || undefined, logo: logo || undefined, colores: color ? { principal: color, secundario: inicial?.colores?.secundario } : undefined }, leido?.letras))}
      obligatorio={
        <>
          <div className="space-y-2 rounded-lg border border-cyan-900 bg-cyan-950/20 p-3">
            <form className="space-y-1" onSubmit={(e) => { e.preventDefault(); if (link.trim() && !leyendo) void analizar(); }}>
              <label className="etiqueta" htmlFor="link-negocio">¿Tienes página web o un repositorio de GitHub? Pega el link y llenamos lo que se pueda.</label>
              <div className="flex flex-wrap gap-2">
                <input id="link-negocio" className="campo min-w-0 flex-1" value={link} maxLength={2000} placeholder="tunegocio.com o github.com/usuario/proyecto" inputMode="url" autoComplete="url" onChange={(e) => setLink(e.target.value)} />
                <button type="submit" className="boton" disabled={!link.trim() || leyendo}>{leyendo ? "Leyendo… (unos segundos)" : "Rellenar por mí"}</button>
              </div>
            </form>
            {errorLink && <Aviso tipo="error">{errorLink}</Aviso>}
            {leido && (
              <ResumenLeido
                leido={leido}
                faltan={[...falta, ...(color ? [] : ["tu color"]), ...(logo ? [] : ["tu logo"]), ...(ciudad ? [] : ["tu ciudad"]), ...(redes.length ? [] : ["dónde publicas"])]}
                alUsarWhatsapp={leido.whatsapp && enlace !== leido.whatsapp ? () => setEnlace(leido.whatsapp!) : undefined}
              />
            )}
          </div>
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
        <>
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
        <div className="space-y-2">
          <p className="etiqueta">Tu color y tu logo</p>
          <MarcaDeWeb textoUsar="Usar mi color y mi logo" alUsar={(r) => { setColor(r.lectura.marca.roles.acento1 ?? color); setLogo(r.logo?.ruta ?? logo); }} />
          <label className="flex items-center gap-2 text-sm">
            <input type="color" className="h-9 w-14 rounded border border-borde bg-transparent" value={color || (preset ? PRESETS[preset].color : "#0369a1")} onChange={(e) => setColor(e.target.value)} />
            Color principal{color ? "" : " (el de tu tipo de negocio)"}
          </label>
          {logo && <p className="text-sm text-emerald-300" role="status">Logo guardado de tu página.</p>}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-sm"><span className="etiqueta">Ciudad</span><input className="campo" value={ciudad} maxLength={80} onChange={(e) => setCiudad(e.target.value)} /></label>
          <label className="block text-sm"><span className="etiqueta">Idioma</span>
            <select className="campo" value={idioma} onChange={(e) => { setIdioma(e.target.value); setVoz(""); }}>
              <option value="es">Español</option><option value="en">Inglés</option><option value="pt">Portugués</option>
            </select>
          </label>
          <label className="block text-sm"><span className="etiqueta">Voz</span>
            <select className="campo" value={voz} onChange={(e) => setVoz(e.target.value)}>
              <option value="">La recomendada</option>
              {(KOKORO[idioma] ?? []).map((v) => <option key={v.voz} value={v.voz}>{v.nombre} · {v.detalle}</option>)}
            </select>
          </label>
        </div>
        </>
      }
      ajustesTitulo="Más: color, logo, voz y dónde publicas (opcional)"
    >
      {alCancelar && (
        <button type="button" className="text-sm text-tenue underline hover:text-white" disabled={ocupado} onClick={alCancelar}>
          Cancelar
        </button>
      )}
      {alSaltar && (
        <button type="button" className="text-sm text-tenue underline hover:text-white" disabled={ocupado} onClick={() => void correr(alSaltar)}>
          Saltar por ahora
        </button>
      )}
    </PantallaGuiada>
  );
}

/** Qué se llenó solo desde el link y qué le toca poner a la persona. */
function ResumenLeido({ leido, faltan, alUsarWhatsapp }: { leido: NegocioDesdeLink; faltan: string[]; alUsarWhatsapp?: () => void }) {
  const puesto = [
    leido.nombre && "el nombre",
    leido.preset && "el tipo de negocio",
    "el enlace",
    leido.color && "el color",
    leido.logo && "el logo",
    leido.redes.length > 0 && "dónde publicas",
    leido.ciudad && "la ciudad",
    leido.idioma && "el idioma",
  ].filter(Boolean);
  return (
    <div className="space-y-1 text-sm" role="status">
      <p className="text-emerald-300">Pusimos {puesto.join(", ")}. Revísalo antes de guardar.</p>
      {faltan.length > 0 && <p className="text-amber-300">No lo encontramos, ponlo tú si quieres: {faltan.join(", ")} (lo opcional está en «Más»).</p>}
      {leido.avisos.map((a) => <p key={a} className="text-xs text-tenue">{a}</p>)}
      {alUsarWhatsapp && <button type="button" className="boton" onClick={alUsarWhatsapp}>Llevar a la gente a mi WhatsApp ({leido.whatsapp})</button>}
    </div>
  );
}

/** Portada de quien ya contó de su negocio y todavía no tiene videos: un tema listo y a crear (≤ 3 clics). */
export function PrimerVideo({ perfil }: { perfil: PerfilNegocio }) {
  const pr = PRESETS[perfil.preset];
  const pendiente = usePasoNegocio();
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
      {pendiente && (
        <p className="text-sm text-tenue">
          Antes, si quieres, completa <a className="text-acento underline" href={ruta(pendiente.href)}>«{pendiente.paso}»</a> para que salga más tuyo.
        </p>
      )}
    </div>
  );
}
