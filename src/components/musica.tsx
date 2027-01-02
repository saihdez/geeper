"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { buscarCanciones, minutos, type Cancion, type ListaMusica, type OrigenCancion } from "@/lib/musica";
import { Aviso, Cargando, pedir, postJson } from "./comun";
import { Carpetas } from "./desde-carpeta";
import { BotonFavorita, IconoMusica, Portada, tonoAnimo, useNombreAnimo, useSubtitulo, useTono } from "./musica-piezas";
import { alternar, cambiarCarpetas, cambiarMusica, cancionActual, cargarMusica, despues, iniciarReproductor, tocarLista, urlCancion, useReproductor } from "./reproductor";
import { Ventana } from "./ventana";

/** Cuántas filas más se ven con cada «Ver más». */
const DE_A = 100;
const textoDe = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Algo que se abre y se toca entero: un disco, un ánimo, una lista. */
interface Coleccion { clave: string; titulo: string; detalle: string; canciones: Cancion[]; tono?: number; portada?: Cancion; lista?: ListaMusica }

function Filas({ canciones, alMenu }: { canciones: Cancion[]; alMenu: (c: Cancion) => void }) {
  const t = useTranslations("musica");
  const r = useReproductor();
  const actual = cancionActual(r)?.id;
  const subtitulo = useSubtitulo();
  const [hasta, setHasta] = useState(DE_A);
  return (
    <>
      <ul className="space-y-0.5">
        {canciones.slice(0, hasta).map((c) => {
          const esta = c.id === actual;
          return (
            <li key={c.id} className="fila-musica" data-actual={esta || undefined}>
              <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={t(esta && r.sonando ? "pausarEsta" : "reproducirEsta", { titulo: c.titulo })} onClick={() => (esta ? alternar() : tocarLista(canciones, c.id))}>
                <span className="relative size-11 shrink-0">
                  <Portada c={c} className="size-11 rounded-md" />
                  <span className="fila-musica-tocar"><IconoMusica que={esta && r.sonando ? "pausa" : "tocar"} /></span>
                </span>
                <span className="min-w-0"><span className={`block truncate text-sm font-medium ${esta ? "text-enlace" : ""}`}>{c.titulo}</span><span className="block truncate text-xs text-tenue">{subtitulo(c)}</span></span>
              </button>
              <BotonFavorita c={c} />
              <span className="w-11 text-right text-xs tabular-nums text-tenue max-sm:hidden">{c.segundos ? minutos(c.segundos) : ""}</span>
              <button type="button" className="boton-redondo" aria-label={t("masDe", { titulo: c.titulo })} onClick={() => alMenu(c)}><IconoMusica que="mas" /></button>
            </li>
          );
        })}
      </ul>
      {canciones.length > hasta && <button type="button" className="boton mx-auto mt-3 flex" onClick={() => setHasta(hasta + DE_A)}>{t("verMas")}</button>}
    </>
  );
}

function Estante({ titulo, cosas, abrir }: { titulo: string; cosas: Coleccion[]; abrir?: (clave: string) => void }) {
  const t = useTranslations("musica");
  if (!cosas.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-bold tracking-tight">{titulo}</h2>
      <ul className="estante-musica">
        {cosas.map((x) => (
          <li key={x.clave} className="tarjeta-musica">
            <button type="button" className="block w-full text-left" onClick={() => (abrir ? abrir(x.clave) : tocarLista(cosas.flatMap((y) => y.canciones), x.canciones[0]?.id))} aria-label={abrir ? t("abrirColeccion", { titulo: x.titulo }) : t("reproducirEsta", { titulo: x.titulo })}>
              <Portada c={x.portada} tono={x.tono} className="aspect-square w-full rounded-xl" />
              <span className="mt-2 block truncate text-sm font-semibold">{x.titulo}</span>
              <span className="block truncate text-xs text-tenue">{x.detalle}</span>
            </button>
            {abrir && <button type="button" className="tocar-musica tarjeta-musica-tocar" aria-label={t("reproducirEsta", { titulo: x.titulo })} onClick={() => tocarLista(x.canciones)}><IconoMusica que="tocar" /></button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function VerColeccion({ x, alMenu, volver }: { x: Coleccion; alMenu: (c: Cancion) => void; volver: () => void }) {
  const t = useTranslations("musica");
  const [nombre, setNombre] = useState<string | null>(null);
  const [borrar, setBorrar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const deLaPortada = useTono(x.portada ?? null);
  const tono = x.tono ?? deLaPortada;
  const hacer = (p: Promise<unknown>, luego: () => void) => void p.then(luego, (e: unknown) => setError(textoDe(e)));
  return (
    <section className="space-y-5">
      <button type="button" className="text-sm text-enlace" onClick={volver}>{t("volver")}</button>
      <div className="cabeza-musica" style={{ "--tono": tono } as React.CSSProperties}>
        <Portada c={x.portada} tono={x.tono} className="size-32 rounded-xl shadow-xl sm:size-44" />
        <div className="min-w-0 flex-1 space-y-3">
          <div><h2 className="line-clamp-2 text-3xl font-bold tracking-tight sm:text-4xl">{x.titulo}</h2><p className="mt-1 text-sm text-tenue">{x.detalle}</p></div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="boton boton-primario" disabled={!x.canciones.length} onClick={() => tocarLista(x.canciones, undefined, false)}><IconoMusica que="tocar" className="size-4" />{t("reproducir")}</button>
            <button type="button" className="boton" disabled={!x.canciones.length} onClick={() => tocarLista(x.canciones, undefined, true)}><IconoMusica que="aleatorio" className="size-4" />{t("aleatorio")}</button>
            {x.lista && <button type="button" className="boton" onClick={() => setNombre(x.titulo)}>{t("cambiarNombre")}</button>}
            {x.lista && <button type="button" className="boton" onClick={() => setBorrar(true)}>{t("borrarLista")}</button>}
          </div>
        </div>
      </div>
      {x.canciones.length ? <Filas canciones={x.canciones} alMenu={alMenu} /> : <p className="text-sm text-tenue">{t("listaVacia")}</p>}
      {x.lista && (
        <>
          <Ventana abierta={nombre !== null} cerrar={() => setNombre(null)} titulo={t("cambiarNombre")} ancho="26rem">
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); hacer(cambiarMusica({ tipo: "renombrarLista", lista: x.lista!.id, nombre: nombre! }), () => setNombre(null)); }}>
              <label className="block"><span className="etiqueta">{t("nombreLista")}</span><input className="campo" autoFocus maxLength={80} value={nombre ?? ""} onChange={(e) => setNombre(e.target.value)} /></label>
              {error && <Aviso tipo="error">{error}</Aviso>}
              <button className="boton boton-primario" disabled={!nombre?.trim()}>{t("guardar")}</button>
            </form>
          </Ventana>
          <Ventana abierta={borrar} cerrar={() => setBorrar(false)} titulo={t("borrarPregunta", { nombre: x.titulo })} ancho="26rem">
            <p className="text-sm text-tenue">{t("borrarAyuda")}</p>
            {error && <Aviso tipo="error">{error}</Aviso>}
            <button type="button" className="boton boton-peligro" onClick={() => hacer(cambiarMusica({ tipo: "borrarLista", lista: x.lista!.id }), volver)}>{t("borrarLista")}</button>
          </Ventana>
        </>
      )}
    </section>
  );
}

/** Lo que se puede hacer con una canción: ponerla después, guardarla en una lista o usarla en un video. */
function MenuCancion({ c, lista, cerrar }: { c: Cancion; lista?: string; cerrar: () => void }) {
  const t = useTranslations("musica");
  const { datos } = useReproductor();
  const [nueva, setNueva] = useState("");
  const [proyectos, setProyectos] = useState<{ id: string; nombre: string; versionActual: number }[] | null>(null);
  const [proyecto, setProyecto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [dicho, setDicho] = useState<{ tipo: "ok" | "error"; texto: string; enlace?: string } | null>(null);
  const sirve = c.origen !== "pc";
  useEffect(() => {
    if (sirve) pedir<{ proyectos: { id: string; nombre: string; versionActual: number }[] }>("/api/proyectos").then((r) => setProyectos(r.proyectos.filter((p) => p.versionActual > 0)), () => setProyectos([]));
  }, [sirve]);
  async function hacer(f: () => Promise<unknown>, texto: string, enlace?: string) {
    setOcupado(true);
    try {
      await f();
      setDicho({ tipo: "ok", texto, enlace });
    } catch (e) {
      setDicho({ tipo: "error", texto: textoDe(e) });
    }
    setOcupado(false);
  }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="boton" onClick={() => { despues(c); setDicho({ tipo: "ok", texto: t("vaDespues") }); }}>{t("ponerDespues")}</button>
        {lista && <button type="button" className="boton" disabled={ocupado} onClick={() => void cambiarMusica({ tipo: "quitar", lista, cancion: c.id }).then(cerrar, (e: unknown) => setDicho({ tipo: "error", texto: textoDe(e) }))}>{t("quitarDeLista")}</button>}
      </div>
      <section className="space-y-2">
        <h3 className="titulo-grupo">{t("guardarEnLista")}</h3>
        <div className="flex flex-wrap gap-2">
          {datos?.listas.map((l) => {
            const esta = l.canciones.includes(c.id);
            return <button key={l.id} type="button" className="ficha-musica" aria-pressed={esta} disabled={ocupado} onClick={() => void hacer(() => cambiarMusica({ tipo: esta ? "quitar" : "agregar", lista: l.id, cancion: c.id }), t(esta ? "quitadaDe" : "guardadaEn", { lista: l.nombre }))}>{l.nombre}</button>;
          })}
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void hacer(() => cambiarMusica({ tipo: "crearLista", nombre: nueva, canciones: [c.id] }).then(() => setNueva("")), t("guardadaEn", { lista: nueva.trim() })); }}>
          <input className="campo" aria-label={t("nombreLista")} placeholder={t("nombreLista")} maxLength={80} value={nueva} onChange={(e) => setNueva(e.target.value)} />
          <button className="boton shrink-0" disabled={ocupado || !nueva.trim()}>{t("crearLista")}</button>
        </form>
      </section>
      <section className="space-y-2">
        <h3 className="titulo-grupo">{t("usarEnVideo")}</h3>
        {!sirve ? <p className="text-sm text-tenue">{t("soloEscuchar")}</p> : !proyectos ? <Cargando /> : !proyectos.length ? <p className="text-sm text-tenue">{t("sinVideos")} <Link href="/nuevo" className="text-enlace">{t("crearVideo")}</Link></p> : (
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void hacer(() => postJson(urlCancion(c.id, "usar"), { proyecto }), t("puestaEnVideo"), `/proyectos/${proyecto}`); }}>
            <select className="campo min-w-0" aria-label={t("elegirVideo")} value={proyecto} onChange={(e) => setProyecto(e.target.value)}>
              <option value="">{t("elegirVideo")}</option>
              {proyectos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
            <button className="boton boton-primario shrink-0" disabled={ocupado || !proyecto}>{t("usar")}</button>
          </form>
        )}
      </section>
      <div aria-live="polite">{dicho && <Aviso tipo={dicho.tipo}>{dicho.texto} {dicho.enlace && <Link href={dicho.enlace} className="underline">{t("verVideo")}</Link>}</Aviso>}</div>
    </div>
  );
}

function VentanaCarpetas({ abierta, cerrar }: { abierta: boolean; cerrar: () => void }) {
  const t = useTranslations("musica");
  const { datos } = useReproductor();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function cambiar(c: Parameters<typeof cambiarCarpetas>[0]) {
    setOcupado(true);
    setError(null);
    try {
      await cambiarCarpetas(c);
    } catch (e) {
      setError(textoDe(e));
    }
    setOcupado(false);
  }
  return (
    <Ventana abierta={abierta} cerrar={cerrar} titulo={t("tuMusica")} ancho="36rem">
      <p className="text-sm text-tenue">{t("carpetasAyuda")}</p>
      {!!datos?.carpetas.length && (
        <ul className="divide-y divide-borde">
          {datos.carpetas.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 truncate">{c.nombre}{c.falta && <span className="ml-2 text-xs text-naranja">{t("carpetaFalta")}</span>}</span>
              <button type="button" className="boton" disabled={ocupado} aria-label={t("quitarCarpeta", { nombre: c.nombre })} onClick={() => void cambiar({ tipo: "quitarCarpeta", carpeta: c.id })}>{t("quitar")}</button>
            </li>
          ))}
        </ul>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {ocupado ? <Cargando /> : <Carpetas elegida="" elegir={(ruta) => void cambiar({ tipo: "agregarCarpeta", ruta })} />}
    </Ventana>
  );
}

const SECCIONES = ["inicio", "canciones", "favoritas", "listas"] as const;
type Seccion = (typeof SECCIONES)[number];
const ORIGENES = ["pc", "ia", "libre"] as const satisfies OrigenCancion[];

/** La app «Música»: inicio con portadas, canciones, favoritas, listas y buscador. */
export function Musica() {
  const t = useTranslations("musica");
  const { datos, error } = useReproductor();
  const router = useRouter();
  const q = useSearchParams();
  const nombreAnimo = useNombreAnimo();
  const subtitulo = useSubtitulo();
  const [buscar, setBuscar] = useState("");
  const [origen, setOrigen] = useState<OrigenCancion | null>(null);
  const [menu, setMenu] = useState<Cancion | null>(null);
  const [carpetas, setCarpetas] = useState(false);
  const [nueva, setNueva] = useState("");
  const [fallo, setFallo] = useState<string | null>(null);
  useEffect(() => { iniciarReproductor(); void cargarMusica(); }, []);

  const ver = SECCIONES.find((s) => s === q.get("ver")) ?? "inicio";
  const abierta = q.get("abrir");
  const ir = (s: Seccion, abrir?: string) => { setBuscar(""); router.push(`/musica?ver=${s}${abrir ? `&abrir=${encodeURIComponent(abrir)}` : ""}`); };

  const todo = useMemo(() => {
    const canciones = datos?.canciones ?? [];
    const porId = new Map(canciones.map((c) => [c.id, c]));
    const de = (ids: readonly string[]) => ids.flatMap((id) => porId.get(id) ?? []);
    const cuantas = (n: number) => t("cuantas", { n });
    const suelta = (c: Cancion): Coleccion => ({ clave: c.id, titulo: c.titulo, detalle: subtitulo(c), canciones: [c], portada: c });
    const juntar = (l: Cancion[], clave: (c: Cancion) => string) => {
      const m = new Map<string, Cancion[]>();
      for (const c of l) m.set(clave(c), [...(m.get(clave(c)) ?? []), c]);
      return [...m];
    };
    const animos = juntar(canciones.filter((c) => c.animo), (c) => c.animo!).map(([a, l]): Coleccion => ({ clave: `animo:${a}`, titulo: nombreAnimo(a), detalle: cuantas(l.length), canciones: l, tono: tonoAnimo(a) }));
    const discos = juntar(canciones.filter((c) => c.origen === "pc"), (c) => c.album).map(([a, l]): Coleccion => {
      const quien = new Set(l.map((c) => c.artista).filter(Boolean));
      return { clave: `disco:${a}`, titulo: a, detalle: quien.size === 1 ? [...quien][0]! : cuantas(l.length), canciones: l, portada: l.find((c) => c.portada) ?? l[0] };
    });
    const listas = (datos?.listas ?? []).map((l): Coleccion => { const s = de(l.canciones); return { clave: `lista:${l.id}`, titulo: l.nombre, detalle: cuantas(s.length), canciones: s, lista: l, portada: s.find((c) => c.portada) ?? s[0] }; });
    return { canciones, animos, discos, listas, favoritas: de(datos?.favoritas ?? []), recientes: de(datos?.recientes ?? []).map(suelta), ia: canciones.filter((c) => c.origen === "ia").slice(0, 12).map(suelta) };
  }, [datos, t, nombreAnimo, subtitulo]);

  const coleccion = abierta ? [...todo.listas, ...todo.animos, ...todo.discos].find((x) => x.clave === abierta) : undefined;
  const abrir = (clave: string) => ir(clave.startsWith("lista:") ? "listas" : "inicio", clave);

  function contenido() {
    if (buscar.trim()) {
      const l = buscarCanciones(todo.canciones, buscar);
      return l.length ? <Filas key={buscar} canciones={l} alMenu={setMenu} /> : <p className="py-10 text-center text-sm text-tenue">{t("nadaCoincide", { buscar })}</p>;
    }
    if (coleccion) return <VerColeccion key={coleccion.clave} x={coleccion} alMenu={setMenu} volver={() => ir(ver)} />;
    if (ver === "canciones") {
      const l = origen ? todo.canciones.filter((c) => c.origen === origen) : todo.canciones;
      return (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label={t("deDonde")}>
            {[null, ...ORIGENES].map((o) => <button key={o ?? "todas"} type="button" className="ficha-musica" aria-pressed={origen === o} onClick={() => setOrigen(o)}>{t(`origenes.${o ?? "todas"}`)}</button>)}
          </div>
          {l.length ? <Filas key={origen} canciones={l} alMenu={setMenu} /> : origen === "ia"
            ? <p className="text-sm text-tenue">{t("sinIa")} <Link href="/audio" className="text-enlace">{t("crearCancion")}</Link></p>
            : <p className="text-sm text-tenue">{t("sinPc")} <button type="button" className="text-enlace" onClick={() => setCarpetas(true)}>{t("agregarMusica")}</button></p>}
        </div>
      );
    }
    if (ver === "favoritas") {
      if (!todo.favoritas.length) return <p className="py-10 text-center text-sm text-tenue">{t("sinFavoritas")}</p>;
      return <VerColeccion x={{ clave: "favoritas", titulo: t("secciones.favoritas"), detalle: t("cuantas", { n: todo.favoritas.length }), canciones: todo.favoritas, tono: 345 }} alMenu={setMenu} volver={() => ir("inicio")} />;
    }
    if (ver === "listas") {
      return (
        <div className="space-y-6">
          <form className="flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); setFallo(null); cambiarMusica({ tipo: "crearLista", nombre: nueva, canciones: [] }).then((id) => { setNueva(""); ir("listas", `lista:${id}`); }, (x: unknown) => setFallo(textoDe(x))); }}>
            <input className="campo" aria-label={t("nombreLista")} placeholder={t("nombreLista")} maxLength={80} value={nueva} onChange={(e) => setNueva(e.target.value)} />
            <button className="boton boton-primario shrink-0" disabled={!nueva.trim()}>{t("crearLista")}</button>
          </form>
          {fallo && <Aviso tipo="error">{fallo}</Aviso>}
          {todo.listas.length ? <Estante titulo={t("secciones.listas")} cosas={todo.listas} abrir={abrir} /> : <p className="text-sm text-tenue">{t("sinListas")}</p>}
        </div>
      );
    }
    const atajos: Coleccion[] = [...(todo.favoritas.length ? [{ clave: "favoritas", titulo: t("secciones.favoritas"), detalle: "", canciones: todo.favoritas, tono: 345 }] : []), ...todo.listas].slice(0, 6);
    return (
      <div className="space-y-8">
        {!!atajos.length && (
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {atajos.map((x) => (
              <li key={x.clave} className="atajo-musica">
                <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => (x.clave === "favoritas" ? ir("favoritas") : abrir(x.clave))}><Portada c={x.portada} tono={x.tono} className="size-14" /><span className="truncate text-sm font-semibold">{x.titulo}</span></button>
                <button type="button" className="tocar-musica mr-2 size-9" disabled={!x.canciones.length} aria-label={t("reproducirEsta", { titulo: x.titulo })} onClick={() => tocarLista(x.canciones)}><IconoMusica que="tocar" className="size-4" /></button>
              </li>
            ))}
          </ul>
        )}
        <Estante titulo={t("hacePoco")} cosas={todo.recientes} />
        {!datos?.carpetas.length && (
          <section className="tarjeta flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="min-w-0 flex-1 basis-64"><h2 className="font-semibold">{t("traeTuMusica")}</h2><p className="mt-1 text-sm text-tenue">{t("traeTuMusicaTexto")}</p></div>
            <button type="button" className="boton boton-primario" onClick={() => setCarpetas(true)}>{t("elegirCarpeta")}</button>
          </section>
        )}
        <Estante titulo={t("tusDiscos")} cosas={todo.discos.slice(0, 48)} abrir={abrir} />
        <Estante titulo={t("creadasConIa")} cosas={todo.ia} />
        <Estante titulo={t("paraCadaMomento")} cosas={todo.animos} abrir={abrir} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h1 className="titulo-pagina">{t("titulo")}</h1><p>{t("texto")}</p></div>
        <button type="button" className="boton" onClick={() => setCarpetas(true)}>{t("tuMusica")}</button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <nav aria-label={t("titulo")} className="segmentado max-w-full overflow-x-auto">
          {SECCIONES.map((s) => <button key={s} type="button" aria-pressed={ver === s && !buscar} className="segmento" onClick={() => ir(s)}>{t(`secciones.${s}`)}</button>)}
        </nav>
        <input type="search" className="campo sm:ml-auto sm:max-w-xs" aria-label={t("buscar")} placeholder={t("buscar")} value={buscar} onChange={(e) => setBuscar(e.target.value)} />
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {!!datos?.leyendo && <p className="text-sm text-tenue" role="status">{t("leyendo", { n: datos.leyendo })}</p>}
      {datos ? contenido() : !error && <Cargando />}
      <Ventana abierta={!!menu} cerrar={() => setMenu(null)} titulo={menu?.titulo ?? ""} ancho="30rem">
        {menu && <MenuCancion key={menu.id} c={menu} lista={coleccion?.lista?.id} cerrar={() => setMenu(null)} />}
      </Ventana>
      <VentanaCarpetas abierta={carpetas} cerrar={() => setCarpetas(false)} />
    </div>
  );
}
