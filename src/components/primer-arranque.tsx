"use client";
import { KOKORO } from "@/lib/voces-kokoro";
import { MarcaDeWeb } from "./editor-plantilla";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { useState } from "react";
import { useTextoNegocio } from "@/i18n/ajustes";
import { UBICACIONES } from "@/lib/anuncios/catalogo";
import type { NegocioDesdeLink } from "@/lib/negocio-desde-link";
import type { IdPreset, PerfilNegocio } from "@/lib/perfil";
import { LISTA_PRESETS, PRESETS } from "@/lib/presets";
import { Chip } from "./anuncios/ui";
import { Aviso, postJson } from "./comun";
import { PantallaGuiada } from "./pantalla-guiada";
import { ruta } from "@/lib/web";
import { usePasoNegocio } from "./use-paso-negocio";
import type { PasoNegocio } from "@/lib/avance-negocio";

/**
 * «Tu negocio», una sola vez: nombre, tipo y enlace (las tres obligatorias) y, si quiere, dónde publica.
 * Todo lo demás de Geeper parte de aquí. «Saltar por ahora» usa el preset genérico.
 */
export function PrimerArranque({
  alGuardar, alSaltar, alCancelar, subtitulo = false, inicial, titulo, accion, empresas = [],
}: {
  /** `letras`: la de la página leída con «Rellenar por mí»; no es parte del perfil. */
  alGuardar: (p: Pick<PerfilNegocio, "nombre" | "preset" | "enlace" | "redes"> & Partial<Pick<PerfilNegocio, "colores" | "logo" | "ciudad" | "idioma" | "voz">> & { empresa?: string }, letras?: NegocioDesdeLink["letras"]) => Promise<unknown>;
  alSaltar?: () => Promise<unknown>;
  alCancelar?: () => void;
  titulo?: string;
  accion?: string;
  subtitulo?: boolean;
  inicial?: Partial<PerfilNegocio> & { empresa?: string };
  /** De cuáles puede ser un producto; sin ninguno, no se pregunta. */
  empresas?: { id: string; nombre: string }[];
}) {
  const t = useTranslations("ajustes.primerArranque");
  const fr = useFraseServidor();
  const texto = useTextoNegocio();
  const [nombre, setNombre] = useState(inicial?.nombre ?? "");
  const [preset, setPreset] = useState<IdPreset | "">(inicial?.preset ?? "");
  const [enlace, setEnlace] = useState(enlaceInicial(inicial?.enlace));
  const [redes, setRedes] = useState<string[]>(inicial?.redes ?? []);
  const [empresa, setEmpresa] = useState(inicial?.empresa ?? "");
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
  // Qué falta para poder guardar, en el orden en que se piden (como `faltaDelPerfil` de lib/perfil.ts).
  const falta = [!nombre.trim() && t("falta.nombre"), !preset && t("falta.tipo"), !enlace.trim() && t("falta.enlace")].filter((x): x is string => !!x);
  const recomendadas = preset ? PRESETS[preset].plataformas : [];

  async function correr(f: () => Promise<unknown>) {
    setOcupado(true);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("noSePudoGuardar"));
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

  function importarEnlace() {
    return (
      <div className="space-y-2 rounded-lg border border-cyan-900 bg-cyan-950/20 p-3">
        <form className="space-y-1" onSubmit={(e) => { e.preventDefault(); if (link.trim() && !leyendo) void analizar(); }}>
          <label className="etiqueta" htmlFor="link-negocio">{t("link.pregunta")}</label>
          <div className="flex flex-wrap gap-2">
            <input id="link-negocio" className="campo min-w-0 flex-1" value={link} maxLength={2000} placeholder={t("link.placeholder")} inputMode="url" autoComplete="url" onChange={(e) => setLink(e.target.value)} />
            <button type="submit" className="boton" disabled={!link.trim() || leyendo}>{leyendo ? t("link.leyendo") : t("link.rellenar")}</button>
          </div>
        </form>
        {errorLink && <Aviso tipo="error">{errorLink}</Aviso>}
        {leido && (
          <ResumenLeido
            leido={leido}
            faltan={[...falta, ...(color ? [] : [t("faltaExtra.color")]), ...(logo ? [] : [t("faltaExtra.logo")]), ...(ciudad ? [] : [t("faltaExtra.ciudad")]), ...(redes.length ? [] : [t("faltaExtra.redes")])]}
            alUsarWhatsapp={leido.whatsapp && enlace !== leido.whatsapp ? () => setEnlace(leido.whatsapp!) : undefined}
          />
        )}
      </div>
    );
  }

  function seleccionRedes() {
    return (
      <div>
        <p className="etiqueta">{t("dondePublicas")}</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("dondePublicasAria")}>
          {UBICACIONES.map((u) => (
            <Chip key={u.id} activo={redes.includes(u.id)} onClick={() => alternar(u.id)}>
              {fr(u.nombre)}{!redes.length && recomendadas.includes(u.id) ? t("recomendado") : ""}
            </Chip>
          ))}
        </div>
      </div>
    );
  }

  function identidadVisual() {
    return (
      <div className="space-y-2">
        <p className="etiqueta">{t("colorLogo")}</p>
        <MarcaDeWeb textoUsar={t("usarMarca")} alUsar={(r) => { setColor(r.lectura.marca.roles.acento1 ?? color); setLogo(r.logo?.ruta ?? logo); }} />
        <label className="flex items-center gap-2 text-sm">
          <input type="color" className="h-9 w-14 rounded border border-borde bg-transparent" value={color || (preset ? PRESETS[preset].color : "#0369a1")} onChange={(e) => setColor(e.target.value)} />
          {t("colorPrincipal")}{color ? "" : t("colorDelTipo")}
        </label>
        {logo && <p className="text-sm text-emerald-300" role="status">{t("logoGuardado")}</p>}
      </div>
    );
  }

  function preferencias() {
    return (
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm"><span className="etiqueta">{t("ciudad")}</span><input className="campo" value={ciudad} maxLength={80} onChange={(e) => setCiudad(e.target.value)} /></label>
        <label className="block text-sm"><span className="etiqueta">{t("idioma")}</span>
          <select className="campo" value={idioma} onChange={(e) => { setIdioma(e.target.value); setVoz(""); }}>
            <option value="es">{t("idiomas.es")}</option><option value="en">{t("idiomas.en")}</option><option value="pt">{t("idiomas.pt")}</option>
          </select>
        </label>
        <label className="block text-sm"><span className="etiqueta">{t("voz")}</span>
          <select className="campo" value={voz} onChange={(e) => setVoz(e.target.value)}>
            <option value="">{t("vozRecomendada")}</option>
            {(KOKORO[idioma] ?? []).map((v) => <option key={v.voz} value={v.voz}>{v.nombre} · {fr(v.detalle)}</option>)}
          </select>
        </label>
      </div>
    );
  }

  return (
    <PantallaGuiada
      subtitulo={subtitulo}
      titulo={titulo ?? t("titulo")}
      intro={alCancelar ? t("introEditar") : t("intro")}
      falta={falta}
      accion={accion ?? t("accion")}
      ocupado={ocupado}
      error={error}
      onAccion={() => void correr(() => alGuardar({ nombre: nombre.trim(), preset: preset as IdPreset, enlace: enlace.trim(), redes, idioma, ciudad: ciudad.trim() || undefined, voz: voz || undefined, logo: logo || undefined, colores: color ? { principal: color, secundario: inicial?.colores?.secundario } : undefined, ...(empresa ? { empresa } : {}) }, leido?.letras))}
      obligatorio={
        <>
          {importarEnlace()}
          <label className="block text-sm">
            <span className="etiqueta">{t("p1")}</span>
            <input className="campo" value={nombre} maxLength={80} placeholder={t("ejemploNombre")} autoComplete="organization" onChange={(e) => setNombre(e.target.value)} />
          </label>
          <div>
            <p className="etiqueta" id="tipo-negocio">{t("p2")}</p>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby="tipo-negocio">
              {LISTA_PRESETS.map((p) => <Chip key={p.id} activo={preset === p.id} onClick={() => setPreset(p.id)}>{texto.preset(p.id)}</Chip>)}
            </div>
            {preset && <p className="mt-1 text-sm text-tenue">{texto.queEs(preset)}</p>}
          </div>
          <label className="block text-sm">
            <span className="etiqueta">{t("p3")}</span>
            <input className="campo" value={enlace} maxLength={300} placeholder={t("ejemploEnlace")} onChange={(e) => setEnlace(e.target.value)} />
          </label>
          {empresas.length > 0 && (
            <label className="block text-sm">
              <span className="etiqueta">{t("esProducto")}</span>
              <select className="campo" value={empresa} onChange={(e) => setEmpresa(e.target.value)}>
                <option value="">{t("porSuCuenta")}</option>
                {empresas.map((x) => <option key={x.id} value={x.id}>{t("productoDe", { nombre: x.nombre })}</option>)}
              </select>
              <span className="mt-1 block text-xs text-tenue">{t("esProductoAyuda")}</span>
            </label>
          )}
        </>
      }
      ajustes={
        <>
          {seleccionRedes()}
          {identidadVisual()}
          {preferencias()}
        </>
      }
      ajustesTitulo={t("ajustesTitulo")}
    >
      {alCancelar && (
        <button type="button" className="text-sm text-tenue underline hover:text-white" disabled={ocupado} onClick={alCancelar}>
          {t("cancelar")}
        </button>
      )}
      {alSaltar && (
        <button type="button" className="text-sm text-tenue underline hover:text-white" disabled={ocupado} onClick={() => void correr(alSaltar)}>
          {t("saltar")}
        </button>
      )}
    </PantallaGuiada>
  );
}

/** Qué se llenó solo desde el link y qué le toca poner a la persona. */
function ResumenLeido({ leido, faltan, alUsarWhatsapp }: { leido: NegocioDesdeLink; faltan: string[]; alUsarWhatsapp?: () => void }) {
  const t = useTranslations("ajustes.primerArranque.leido");
  const puesto = [
    leido.nombre && t("nombre"),
    leido.preset && t("tipo"),
    t("enlace"),
    leido.color && t("color"),
    leido.logo && t("logo"),
    leido.redes.length > 0 && t("redes"),
    leido.ciudad && t("ciudad"),
    leido.idioma && t("idioma"),
  ].filter(Boolean);
  return (
    <div className="space-y-1 text-sm" role="status">
      <p className="text-emerald-300">{t("pusimos", { lista: puesto.join(", ") })}</p>
      {faltan.length > 0 && <p className="text-amber-300">{t("noLoEncontramos", { lista: faltan.join(", ") })}</p>}
      {leido.avisos.map((a) => <p key={a} className="text-xs text-tenue">{a}</p>)}
      {alUsarWhatsapp && <button type="button" className="boton" onClick={alUsarWhatsapp}>{t("whatsapp", { whatsapp: leido.whatsapp ?? "" })}</button>}
    </div>
  );
}

/** Portada de quien ya contó de su negocio y todavía no tiene videos: un tema listo y a crear (≤ 3 clics). */
export function PrimerVideo({ perfil }: { perfil: PerfilNegocio }) {
  const t = useTranslations("ajustes.primerArranque.primerVideo");
  const texto = useTextoNegocio();
  const pr = PRESETS[perfil.preset];
  const pendiente = usePasoNegocio();
  const idPaso = pendiente?.href.split("#paso-")[1] as PasoNegocio | undefined;
  return (
    <div className="tarjeta space-y-3 p-6">
      <h2 className="text-lg font-semibold">{t("titulo")}</h2>
      <p className="text-sm text-tenue">
        {t("intro", { tipo: texto.preset(perfil.preset), negocio: perfil.nombre !== "Mi negocio" ? ` · ${perfil.nombre}` : "" })}
      </p>
      <ul className="flex flex-wrap gap-2" aria-label={t("temas")}>
        {pr.temas.slice(0, 4).map((t) => (
          <li key={t}>
            <a className="boton" href={`/nuevo?tema=${encodeURIComponent(t)}`}>{t}</a>
          </li>
        ))}
      </ul>
      <a className="boton boton-primario" href="/nuevo">{t("crear")}</a>
      {pendiente && (
        <p className="text-sm text-tenue">
          {t.rich("antes", { paso: idPaso ? texto.paso(idPaso).nombre : pendiente.paso, enlace: (c) => <a className="text-acento underline" href={ruta(pendiente.href)}>{c}</a> })}
        </p>
      )}
    </div>
  );
}

function enlaceInicial(enlace?: string) {
  return enlace && enlace !== "-" ? enlace : "";
}
