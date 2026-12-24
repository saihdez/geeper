"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { BOTONES_CTA, CATEGORIAS_SENSIBLES, OBJETIVOS, UBICACIONES } from "@/lib/anuncios/catalogo";
import { useCatalogoAnuncios } from "@/i18n/anuncios";
import { PRODUCTOS_DIMERSO, ProductoDimerso, type Brief } from "@/lib/anuncios/esquema";
import { Aviso, useSondeo } from "../comun";
import type { Ctx } from "./campana";
import { MarcaDesdeWeb } from "./marca-web";
import { PreguntarAlProducto, SeccionProductoReal, useConsolaConectada } from "./producto-real";
import { useObjetivoSimple, useQue } from "./textos";
import { Campo, Chip, Seccion, nuevoId } from "./ui";
import { ES_WEB } from "@/lib/web";
import { datosDeCampana } from "../usar-datos";
import { ElegirNegocio } from "./elegir-negocio";
import { Secciones, usePaginado } from "../ventanas";

const REDES: { id: (typeof UBICACIONES)[number]["red"]; nombre: string }[] = [
  { id: "youtube", nombre: "YouTube" },
  { id: "tiktok", nombre: "TikTok" },
  { id: "instagram", nombre: "Instagram" },
  { id: "facebook", nombre: "Facebook" },
  { id: "linkedin", nombre: "LinkedIn" },
];

export function PestanaBrief({ ctx }: { ctx: Ctx }) {
  const tIdentidad = useTranslations("editor.plantillas");
  const t = useTranslations("anuncios.brief");
  const QUE = useQue();
  const cat = useCatalogoAnuncios();
  const objetivoSimple = useObjetivoSimple();
  const b = ctx.datos.brief;
  const { datos: pl } = useSondeo<{ plantillas: { slug: string; nombre: string }[]; papelera?: { slug: string; nombre: string }[] }>("/api/plantillas", 60000);
  const set = <K extends keyof Brief>(k: K, v: Brief[K]) => ctx.cambiar((d) => ({ ...d, brief: { ...d.brief, [k]: v } }));
  const alternarUbicacion = (id: string) =>
    set("ubicaciones", (b.ubicaciones.includes(id as never) ? b.ubicaciones.filter((u) => u !== id) : [...b.ubicaciones, id]) as Brief["ubicaciones"]);

  const conectada = useConsolaConectada();
  const afs = b.afirmaciones;
  // Si cambia lo que dice el dato, la respuesta anterior del producto ya no vale.
  const setAf = (i: number, cambio: Partial<Brief["afirmaciones"][number]>) =>
    set("afirmaciones", afs.map((a, j) => (j === i ? { ...a, ...cambio, ...(cambio.texto !== undefined && cambio.texto !== a.texto ? { consulta: null } : {}) } : a)));

  const datosDichos = usePaginado(afs, [2, 2]);

  const [aviso, setAviso] = useState<string | null>(null);
  // Sólo rellena huecos y suma datos sin aprobar: no pisa lo escrito.
  async function traer() {
    const d = await datosDeCampana(b.marca).catch(() => null);
    if (!d?.nombre) return setAviso(t("sinDatos"));
    const ya = new Set(afs.map((a) => a.texto.trim().toLowerCase()));
    const nuevas = (d.afirmaciones ?? []).filter((a) => !ya.has(a.texto.trim().toLowerCase()) && !afs.some((x) => x.id === a.id));
    ctx.cambiar((x) => ({
      ...x,
      brief: { ...x.brief, audiencia: x.brief.audiencia || (d.audiencia ?? ""), oferta: x.brief.oferta || (d.oferta ?? ""), afirmaciones: [...x.brief.afirmaciones, ...nuevas] },
    }));
    setAviso(t("traje", { nombre: d.nombre }));
  }

  return (
      <Secciones grupo="brief" etiqueta={t("secciones")} items={[
        { id: "vendes", titulo: t("vendes.titulo"), aviso: !b.producto.trim(), contenido: (
      <Seccion titulo={t("vendes.titulo")} descripcion={t("vendes.descripcion")}>
        <ElegirNegocio ctx={ctx} />
        {!b.productoDimerso && !b.negocioId && !ES_WEB && (
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="boton" onClick={() => void traer()}>{t("traerDatos")}</button>
            {aviso && <p className="text-sm text-tenue" role="status">{aviso}</p>}
          </div>
        )}
        <div className="grid grid-cols-2 items-end gap-3 xl:grid-cols-3">
          <Campo etiqueta={t("marca")}><input className="campo" value={b.marca} maxLength={120} onChange={(e) => set("marca", e.target.value)} /></Campo>
          <Campo etiqueta={t("queVendes")}><input className="campo" value={b.producto} maxLength={200} onChange={(e) => set("producto", e.target.value)} /></Campo>
          <div className="max-xl:col-span-2">
          <Campo etiqueta={t("productoDimerso")} que={QUE.productoDimerso}>
            <select className="campo" value={b.productoDimerso ?? ""} onChange={(e) => set("productoDimerso", ProductoDimerso.safeParse(e.target.value).data ?? null)}>
              {Object.keys(PRODUCTOS_DIMERSO).map((k) => <option key={k} value={k}>{cat.producto(k as keyof typeof PRODUCTOS_DIMERSO)}</option>)}
              <option value="">{t("otroNinguno")}</option>
            </select>
          </Campo>
          </div>
        </div>
      </Seccion>
        ) },
        { id: "oferta", titulo: t("tuOferta"), aviso: !b.oferta.trim(), contenido: (
      <Seccion titulo={t("tuOferta")}>
        <div className="grid grid-cols-2 items-end gap-3">
          <Campo etiqueta={t("queLograr")} que={QUE.objetivo}>
            <select className="campo" value={b.objetivo} onChange={(e) => set("objetivo", e.target.value as Brief["objetivo"])}>
              {Object.keys(OBJETIVOS).map((k) => <option key={k} value={k}>{objetivoSimple(k as keyof typeof OBJETIVOS).titulo}</option>)}
            </select>
          </Campo>
          <Campo etiqueta={t("botonAnuncio")} que={QUE.boton}>
            <select className="campo" value={b.botonCta} onChange={(e) => set("botonCta", e.target.value as Brief["botonCta"])}>
              {BOTONES_CTA.map((c) => <option key={c} value={c}>{cat.boton(c)}</option>)}
            </select>
          </Campo>
        </div>
        <Campo etiqueta={t("queOfreces")} que={QUE.oferta} ayuda={t("ofreceAyuda")}>
          <textarea className="campo min-h-20" value={b.oferta} maxLength={600} onChange={(e) => set("oferta", e.target.value)} />
        </Campo>
        <Campo etiqueta={t("paginaDestino")} que={QUE.destino}>
          <input className="campo" type="url" inputMode="url" placeholder="https://" value={b.destino} maxLength={500} onChange={(e) => set("destino", e.target.value)} />
        </Campo>
      </Seccion>
        ) },
        { id: "publico", titulo: t("aQuien.titulo"), aviso: !b.audiencia.trim(), contenido: (
      <Seccion titulo={t("aQuien.titulo")} descripcion={t("aQuien.descripcion")}>
        <Campo etiqueta={t("quienCliente")} que={QUE.audiencia}>
          <textarea className="campo min-h-28" value={b.audiencia} maxLength={1000} onChange={(e) => set("audiencia", e.target.value)} placeholder={t("clienteEjemplo")} />
        </Campo>
        <Campo etiqueta={t("temaDelicado")} que={QUE.categoria}>
          <select className="campo" value={b.categoria} onChange={(e) => set("categoria", e.target.value as Brief["categoria"])}>
            {Object.keys(CATEGORIAS_SENSIBLES).map((k) => <option key={k} value={k}>{cat.categoria(k as keyof typeof CATEGORIAS_SENSIBLES)}</option>)}
          </select>
        </Campo>
        {b.categoria !== "ninguna" && (
          <Aviso tipo="alerta">{t("categoriaSensible")}</Aviso>
        )}
      </Seccion>
        ) },
        { id: "donde", titulo: t("donde.titulo"), aviso: b.ubicaciones.length === 0, contenido: (
      <Seccion titulo={t("donde.titulo")} descripcion={t("donde.descripcion")}>
        <div className="space-y-2 sm:space-y-3">
          {REDES.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-1 max-sm:[&>button]:px-1.5 max-sm:[&>button]:py-1 max-sm:[&>button]:text-xs sm:gap-2">
              <span className="w-16 shrink-0 text-sm text-tenue sm:w-20">{r.nombre}</span>
              {UBICACIONES.filter((u) => u.red === r.id).map((u) => (
                <Chip key={u.id} activo={b.ubicaciones.includes(u.id as never)} onClick={() => alternarUbicacion(u.id)}>
                  {cat.ubicacion(u.id).replace(`${r.nombre} `, "")}
                  <span className="rounded bg-black/30 px-1 text-[0.7rem] tabular-nums">{u.formato}</span>
                </Chip>
              ))}
            </div>
          ))}
        </div>
        {b.ubicaciones.length === 0 && <Aviso tipo="alerta">{t("eligeUna")}</Aviso>}
        <Campo etiqueta={t("estiloVideos")} que={QUE.plantilla}>
          <select className="campo" value={b.plantilla} onChange={(e) => set("plantilla", e.target.value)}>
            <option value="">{t("primeraDisponible")}</option>
            {pl?.papelera?.filter(x => x.slug === b.plantilla).map(x => (
              <option key={x.slug} value={x.slug} disabled>{tIdentidad("enPapelera", { nombre: x.nombre })}</option>
            ))}
            {pl?.plantillas.map((p) => <option key={p.slug} value={p.slug}>{p.nombre}</option>)}
          </select>
        </Campo>
      </Seccion>
        ) },
        { id: "datos", titulo: t("datos.titulo"), contenido: (
          <>
      <Seccion
        titulo={t("datos.titulo")}
        descripcion={<span className="max-sm:hidden">{t("datos.descripcion")}</span>}
        accion={<button className="boton shrink-0" onClick={() => {
          set("afirmaciones", [...afs, { id: nuevoId("af"), texto: "", prueba: "", aprobada: false }]);
          datosDichos.irA(Number.MAX_SAFE_INTEGER); // a la última página, donde quedó el nuevo
        }}>{t("datos.mas")}</button>}
      >
        {afs.length === 0 && <p className="text-sm text-tenue">{t("datos.ninguno")} <span className="text-slate-300">{QUE.afirmaciones}</span></p>}
        <ul className="space-y-2 sm:space-y-3">
          {datosDichos.pagina.map((a) => { const i = afs.indexOf(a); return (
            <li key={a.id} className={`rounded-lg border p-2 max-sm:text-xs max-sm:[&_.campo]:py-1.5! sm:p-3 ${a.aprobada ? "border-emerald-800/70 bg-emerald-950/20" : "border-borde bg-fondo"}`}>
              <div className="flex gap-2">
                <input className="campo" placeholder={t("datos.datoEjemplo")} value={a.texto} maxLength={500} onChange={(e) => setAf(i, { texto: e.target.value })} aria-label={t("datos.afirmacion")} />
                <button className="boton shrink-0" aria-label={t("datos.quitar")} onClick={() => set("afirmaciones", afs.filter((_, j) => j !== i))}>✕</button>
              </div>
              <input className="campo mt-2" placeholder={t("datos.pruebaEjemplo")} value={a.prueba} maxLength={500} onChange={(e) => setAf(i, { prueba: e.target.value })} aria-label={t("datos.prueba")} />
              <label className="mt-2 flex items-center gap-2 text-sm max-sm:mt-1 max-sm:text-xs">
                <input type="checkbox" checked={a.aprobada} disabled={(!a.prueba.trim() || negada(a)) && !a.aprobada} onChange={(e) => setAf(i, { aprobada: e.target.checked })} />
                {t("datos.aprobado")}
                {!a.prueba.trim() && <span className="text-xs text-tenue">{t("datos.primeroPrueba")}</span>}
              </label>
              <PreguntarAlProducto ctx={ctx} afirmacion={a} conectada={conectada} />
            </li>
          ); })}
        </ul>
        {datosDichos.botones}
      </Seccion>
            <SeccionProductoReal ctx={ctx} />
          </>
        ) },
        { id: "marca", titulo: t("marcaYNotas"), contenido: (
          <>
            <MarcaDesdeWeb ctx={ctx} />
            <Seccion titulo={t("notas.titulo")}>
          <textarea className="campo min-h-16" value={b.notas} maxLength={2000} onChange={(e) => set("notas", e.target.value)} placeholder={t("notas.ejemplo")} aria-label={t("notas.titulo")} />
        </Seccion>
          </>
        ) },
      ]} />
  );
}

/** El producto dijo que no lo sabe o que no lo tiene: no se aprueba a mano hasta cambiar lo que dice. */
function negada(a: Brief["afirmaciones"][number]): boolean {
  return a.consulta?.estado === "no_se" || a.consulta?.estado === "no_existe";
}
