"use client";
/** Lo que salió de un diagnóstico: la nota, por dónde empezar, qué arreglar en orden y los botones para hacerlo. */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { bandaDe, costoAMano, cuentasTienda, empeoro, porArreglar, type Diagnostico, type Revision, type VideoCanal } from "@/lib/diagnostico/tipos";
import { Campo, Seccion } from "./anuncios/ui";
import { archivo, Aviso, haceCuanto, numero, postJson, segundos } from "./comun";
import { SelectorModelo } from "./selector-modelo";
import { UsarDatos } from "./usar-datos";

const A_LA_VISTA = 5;
const COLOR = { critico: "bg-red-500", flojo: "bg-amber-500", aceptable: "bg-sky-500", bueno: "bg-emerald-500" } as const;
const crearVideo = (tema: string) => `/nuevo?tema=${encodeURIComponent(tema)}`;

/** El texto de una revisión con sus números. */
function useTextos() {
  const t = useTranslations("diagnostico.revisiones");
  return (r: Revision, parte: "que" | "mal" | "arreglo") => t(`${r.id}.${parte}` as "ritmo.que", { n: 0, total: 0, ...r.valores } as never);
}

function Copiar({ texto, children }: { texto: () => string; children: React.ReactNode }) {
  const t = useTranslations("diagnostico.ideas");
  const [hecho, setHecho] = useState(false);
  return (
    <button type="button" className="boton shrink-0 self-start" onClick={() => void navigator.clipboard.writeText(texto()).then(() => { setHecho(true); setTimeout(() => setHecho(false), 1500); }, () => {})}>
      <span aria-live="polite">{hecho ? t("copiado") : children}</span>
    </button>
  );
}

function Miniatura({ v }: { v: VideoCanal }) {
  const t = useTranslations("diagnostico.canal");
  return (
    <li className="flex flex-col gap-2">
      {/* Al tamaño en que se ve en un teléfono, con la duración encima, que tapa esa esquina. */}
      <div className="relative aspect-video overflow-hidden rounded-lg bg-black/30">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {v.miniatura && <img src={archivo(v.miniatura)} alt="" width={320} height={180} className="h-full w-full object-cover" />}
        <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 text-xs font-medium tabular-nums text-white">{segundos(v.segundos)}</span>
      </div>
      <a href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer" className="line-clamp-2 text-sm font-medium">{v.titulo}</a>
      <p className="text-xs text-tenue">{v.veces !== null && <b className="text-texto">{t("veces", { n: numero(v.veces, v.veces < 10 ? 1 : 0) })} · </b>}{t("vistas", { n: numero(v.vistas) })}</p>
      <Link href={crearVideo(v.titulo)} className="boton mt-auto self-start">{t("otro")}</Link>
    </li>
  );
}

function Ideas({ d, recargar }: { d: Diagnostico; recargar: () => Promise<unknown> }) {
  const t = useTranslations("diagnostico.ideas");
  const [usar, setUsar] = useState(true);
  const [pensando, setPensando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  async function pedirIdeas() {
    setPensando(true);
    setFallo(null);
    try {
      await postJson(`/api/diagnostico/${d.id}`, { usarDatos: usar });
      await recargar();
    } catch (e) {
      setFallo(e instanceof Error ? e.message : String(e));
    }
    setPensando(false);
  }
  return (
    <Seccion titulo={t("titulo")} descripcion={t("texto")}>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={`boton ${d.ideas ? "" : "boton-primario"}`} disabled={pensando} onClick={() => void pedirIdeas()}>{pensando ? t("pensando") : d.ideas ? t("otras") : t("pedir")}</button>
        <SelectorModelo tarea="ideas-tema" />
        <UsarDatos para="temas" usar={usar} alCambiar={setUsar} />
      </div>
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      {!!d.ideas?.reescrituras.length && (
        <ul className="divide-y divide-borde">
          {d.ideas.reescrituras.map((r) => (
            <li key={r.antes + r.despues} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
              <dl className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
                <dt className="text-tenue">{t("antes")}</dt><dd className="break-words text-tenue">{r.antes}</dd>
                <dt className="text-tenue">{t("despues")}</dt><dd className="break-words font-medium">{r.despues}</dd>
                {r.porque && <dd className="col-start-2 text-xs text-tenue">{r.porque}</dd>}
              </dl>
              <Copiar texto={() => r.despues}>{t("copiar")}</Copiar>
            </li>
          ))}
        </ul>
      )}
      {!!d.ideas?.videos.length && (
        <ul className="divide-y divide-borde">
          {d.ideas.videos.map((v) => (
            <li key={v.titulo} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 space-y-1 text-sm">
                <p className="font-medium">{v.titulo}</p>
                <p><span className="text-tenue">{t("gancho")}</span> {v.gancho}</p>
                {v.porque && <p className="text-xs text-tenue">{v.porque}</p>}
              </div>
              <Link href={crearVideo(`${v.titulo}. ${v.gancho}`)} className="boton shrink-0 self-start">{t("crear")}</Link>
            </li>
          ))}
        </ul>
      )}
    </Seccion>
  );
}

function Cuentas({ tienda }: { tienda: boolean }) {
  const t = useTranslations("diagnostico.cuentas");
  const [v, setV] = useState<Record<string, string>>({});
  const n = (k: string) => Number((v[k] ?? "").replace(",", ".")) || 0;
  const campos = tienda ? (["visitas", "pedidos", "ticket"] as const) : (["horas", "costoHora"] as const);
  const venta = tienda ? cuentasTienda(n("visitas"), n("pedidos"), n("ticket")) : null;
  const mano = !tienda && n("horas") > 0 && n("costoHora") > 0 ? costoAMano(n("horas"), n("costoHora")) : null;
  return (
    <details className="tarjeta p-4">
      <summary className="cursor-pointer font-semibold">{t("titulo")}</summary>
      <div className="mt-3 space-y-3">
        <p className="text-sm text-tenue">{t("texto")}</p>
        <div className="grid items-end gap-3 sm:grid-cols-3">
          {campos.map((k) => <Campo key={k} etiqueta={t(k)}><input className="campo" inputMode="decimal" maxLength={12} value={v[k] ?? ""} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Campo>)}
        </div>
        <p className="text-sm" aria-live="polite">
          {venta && t("tienda", { porMil: numero(venta.porMil, 1), ventas: numero(venta.ventas), unaMas: numero(venta.unaMas) })}
          {mano && t("aMano", { semana: numero(n("horas"), 1), horas: numero(mano.horas), dinero: numero(mano.dinero) })}
        </p>
      </div>
    </details>
  );
}

/** El nombre, la nota y cuánto cambió desde la revisión anterior. */
function LaNota({ d, anterior }: { d: Diagnostico; anterior?: Diagnostico }) {
  const t = useTranslations("diagnostico");
  const texto = useTextos();
  const { nota } = d.resultado;
  const danado = empeoro(d, anterior);
  const cambio = nota !== null && anterior?.resultado.nota != null ? nota - anterior.resultado.nota : null;
  return (
    <div>
      <h2 className="break-words text-sm text-tenue">{d.nombre}</h2>
      {nota === null ? <p className="mt-1">{t("sinNota")}</p> : (
        <p className="mt-1 flex flex-wrap items-baseline gap-x-3">
          <span className="text-5xl font-bold tabular-nums tracking-tight" aria-label={t("nota", { n: nota })}>{nota}</span>
          <span className="text-lg font-medium">{t(`banda.${bandaDe(nota)}`)}</span>
        </p>
      )}
      {cambio !== null && <p className="mt-1 text-sm text-tenue">{t(`cambio.${cambio > 0 ? "sube" : cambio < 0 ? "baja" : "igual"}`, { n: Math.abs(cambio), cuando: haceCuanto(anterior!.creado) })}</p>}
      {danado.length > 0 && <p className="mt-1 text-sm text-amber-300">{t("empeoro", { lista: danado.map((r) => texto(r, "que")).join(", ") })}</p>}
    </div>
  );
}

/** Los videos que más rindieron y, sin ese dato, los más vistos. */
function VideosCanal({ canal }: { canal: Diagnostico["canal"] }) {
  const t = useTranslations("diagnostico.canal");
  const videos = canal?.videos ?? [];
  const mejores = videos.filter((v) => v.veces !== null).sort((a, b) => b.veces! - a.veces!).slice(0, 4);
  const clasicos = videos.filter((v) => v.veces === null).sort((a, b) => b.vistas - a.vistas).slice(0, 4);
  return (
    <>
      {!!mejores.length && (
        <Seccion titulo={t("mejores")} descripcion={t("mejoresTexto")}>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(168px,210px))] gap-4">{mejores.map((v) => <Miniatura key={v.id} v={v} />)}</ul>
        </Seccion>
      )}
      {!!clasicos.length && (
        <Seccion titulo={t("clasicos")} descripcion={t("clasicosTexto")}>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(168px,210px))] gap-4">{clasicos.map((v) => <Miniatura key={v.id} v={v} />)}</ul>
        </Seccion>
      )}
    </>
  );
}

/** Revisiones que no piden nada, plegadas; sin ninguna, no se dibuja. */
function ListaRevisiones({ titulo, explica, revisiones }: { titulo: string; explica?: string; revisiones: Revision[] }) {
  const texto = useTextos();
  if (!revisiones.length) return null;
  return (
    <details className="tarjeta p-4 text-sm">
      <summary className="cursor-pointer font-semibold">{titulo}</summary>
      {explica && <p className="mt-3 text-tenue">{explica}</p>}
      <ul className={`${explica ? "mt-1" : "mt-3"} grid gap-1 sm:grid-cols-2`}>{revisiones.map((r) => <li key={r.id}>{texto(r, "que")}</li>)}</ul>
    </details>
  );
}

export function ResultadoDiagnostico({ d, anterior, ocupado, recargar, borrar, otraVez }: { d: Diagnostico; anterior?: Diagnostico; ocupado: boolean; recargar: () => Promise<unknown>; borrar: () => Promise<void>; otraVez?: () => void }) {
  const t = useTranslations("diagnostico");
  const texto = useTextos();
  const [todo, setTodo] = useState(false);
  const [seguro, setSeguro] = useState(false);
  const botones = (
    <div className="flex flex-wrap gap-2">
      {otraVez && <button type="button" className="boton" disabled={ocupado} onClick={otraVez}>{t("otraVez")}</button>}
      <button type="button" className={`boton ${seguro ? "boton-peligro" : ""}`} onClick={() => (seguro ? void borrar() : setSeguro(true))} onBlur={() => setSeguro(false)}>{seguro ? t("borrarSeguro") : t("borrar")}</button>
    </div>
  );

  if (d.estado === "corriendo") {
    return (
      <section className="tarjeta space-y-3 p-4" role="status">
        <h2 className="truncate font-semibold">{d.nombre}</h2>
        <progress className="w-full" aria-label={t("revisando")} />
        <p className="text-sm text-tenue">{t(`corriendo.${d.tipo}`)}</p>
      </section>
    );
  }
  if (d.estado === "fallido") {
    return <section className="space-y-3"><Aviso tipo="error"><b className="break-words">{d.nombre}</b><p>{t(`fallo.${d.fallo ?? "noAbre"}`)}</p></Aviso>{botones}</section>;
  }

  const { nota, areas, primero } = d.resultado;
  const arreglar = porArreglar(d.tipo, d.revisiones, primero);
  const bien = d.revisiones.filter((r) => r.veredicto === "bien");
  const sinDatos = d.revisiones.filter((r) => r.veredicto === "sinDatos");
  const pagina = d.tipo === "web" || d.tipo === "tienda";
  const resumen = () => [
    t("resumen.titulo", { nombre: d.nombre, nota: nota ?? "–" }), d.enlace,
    ...(primero ? ["", t("resumen.primero", { area: t(`areas.${primero}`) })] : []), "",
    ...arreglar.map((r, i) => `${i + 1}. ${texto(r, "que")}\n   ${texto(r, "mal")}\n   ${t("comoArreglar")} ${texto(r, "arreglo")}`),
  ].join("\n");

  /** Una parte del camino, con su nota. */
  function tramo(a: (typeof areas)[number]) {
    return (
      <li key={a.id} className="grid grid-cols-[8.5rem_minmax(0,1fr)_2rem] items-center gap-3 text-sm sm:grid-cols-[10rem_minmax(0,1fr)_2rem]">
        <span className={a.id === primero ? "font-semibold" : ""}>{t(`areas.${a.id}`)}{a.id === primero && <span className="block text-xs font-medium text-amber-300">{t("empieza")}</span>}</span>
        {a.nota === null ? <span className="col-span-2 text-xs text-tenue">{t("sinDatos")}</span> : (
          <>
            <span className="h-2 overflow-hidden rounded-full bg-borde" aria-hidden="true"><span className={`block h-full rounded-full ${COLOR[bandaDe(a.nota)]}`} style={{ width: `${Math.max(3, a.nota)}%` }} /></span>
            <span className="text-right tabular-nums">{a.nota}</span>
          </>
        )}
      </li>
    );
  }

  function arreglo(r: (typeof arreglar)[number], i: number) {
    return (
      <li key={r.id} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 py-4 first:pt-0 last:pb-0">
        <span className="font-semibold tabular-nums text-tenue">{i + 1}</span>
        <div className="space-y-1 text-sm">
          <h4 className="text-base font-medium">{texto(r, "que")} <span className="text-xs font-normal text-tenue">{t(`areas.${r.area}`)}</span></h4>
          <p>{texto(r, "mal")}</p>
          {!!r.pruebas?.length && (
            <ul aria-label={t("loQueLei")} className="space-y-0.5 text-tenue">{r.pruebas.map((p, k) => <li key={k} className="break-words">«{p}»</li>)}</ul>
          )}
          <p><b className="font-medium">{t("comoArreglar")}</b> {texto(r, "arreglo")}</p>
        </div>
      </li>
    );
  }

  return (
    <div className="space-y-6">
      <section className="tarjeta grid gap-6 p-4 sm:p-6 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0 space-y-5">
          <LaNota d={d} anterior={anterior} />
          <div>
            <h3 className="mb-2 text-sm font-medium">{t("camino")}</h3>
            <ol className="space-y-2.5">
              {areas.map(tramo)}
            </ol>
            {primero && <p className="mt-3 text-sm text-tenue">{t("empiezaPorque", { area: t(`areas.${primero}`) })}</p>}
          </div>
          {d.canal && (
            <p className="text-sm text-tenue">{d.canal.suscriptores !== null && `${t("canal.suscriptores", { n: numero(d.canal.suscriptores) })} `}{d.canal.mediana === null ? t("canal.sinNormal") : t("canal.resumen", { mediana: numero(d.canal.mediana) })}</p>
          )}
          {!!d.hecha?.length && <p className="text-sm text-tenue">{t("hecha", { lista: d.hecha.join(", ") })}</p>}
          <div className="flex flex-wrap gap-2">
            {pagina && <Link href={`/webs?de=${encodeURIComponent(d.enlace)}`} className="boton boton-primario">{t("acciones.web")}</Link>}
            {!!arreglar.length && <span title={t("acciones.copiarAyuda")}><Copiar texto={resumen}>{t("acciones.copiar")}</Copiar></span>}
            {botones}
          </div>
        </div>
        {d.foto && (
          <figure className="mx-auto w-48 md:w-56">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={archivo(d.foto)} alt={t("foto")} width={780} height={1688} className="h-auto w-full rounded-2xl border border-borde" />
            <figcaption className="mt-2 text-center text-xs text-tenue">{t("foto")}</figcaption>
          </figure>
        )}
      </section>

      {d.cadena && (
        <Seccion titulo={t("cadena.titulo")}>
          <p className="text-sm">{t("cadena.alcanceVisitas", { p: numero((d.cadena.visitas / d.cadena.alcance) * 100, 1) })}</p>
          <p className="text-sm">{t("cadena.visitasClics", { p: numero((d.cadena.clics / d.cadena.visitas) * 100, 1) })}</p>
        </Seccion>
      )}

      <Seccion titulo={t("arreglar")}>
        {!arreglar.length && <p className="text-sm">{t("nadaQueArreglar")}</p>}
        <ol className="divide-y divide-borde">
          {arreglar.slice(0, todo ? undefined : A_LA_VISTA).map(arreglo)}
        </ol>
        {!todo && arreglar.length > A_LA_VISTA && <button type="button" className="boton" onClick={() => setTodo(true)}>{t("verMas", { n: arreglar.length - A_LA_VISTA })}</button>}
      </Seccion>

      <Ideas d={d} recargar={recargar} />

      <VideosCanal canal={d.canal} />

      {pagina && <Cuentas tienda={d.tipo === "tienda"} />}
      <ListaRevisiones titulo={t("bien", { n: bien.length })} revisiones={bien} />
      <ListaRevisiones titulo={t("noPude", { n: sinDatos.length })} explica={t("noPudeTexto")} revisiones={sinDatos} />
    </div>
  );
}
