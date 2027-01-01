"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useCatalogoAnuncios, useFraseAnuncios } from "@/i18n/anuncios";
import { construirCampana, lunesDesde, MAX_PLATAFORMAS, recomendado } from "@/lib/paquetes/aplicar";
import { CALENDARIOS } from "@/lib/paquetes/calendarios";
import { PERFILES, type InfoProducto } from "@/lib/paquetes/catalogo";
import { productoPorNombre } from "@/lib/productos";
import { SECCIONES_PIEZA } from "@/lib/paquetes/secciones";
import { Aviso, Cargando, postJson, LineaFalta } from "../comun";
import { usePerfil } from "../use-perfil";
import { useNegocios } from "../use-negocios";
import { useProductos } from "../use-productos";
import { negocioActivo } from "@/lib/negocios";
import { valoresPara } from "@/lib/presets";
import { Chip, hoy, Seccion } from "./ui";
import { Secciones, useAngosta } from "../ventanas";

type Modo = "propia" | "cliente";

/** Lo que falta decidir, en el orden en que aparece en la pantalla. */
function loQueFalta(t: ReturnType<typeof useTranslations<"anuncios.plantillas">>, p: { modo: Modo; negocio?: string; destino: string; confirmo: boolean; plataformas: string[] }) {
  const faltan: string[] = [];
  if (p.modo === "cliente" && !p.negocio) faltan.push(t("faltaNombre"));
  if (!p.destino) faltan.push(t("faltaEnlace"));
  else if (!/^https?:\/\/\S+\.\S+/.test(p.destino)) faltan.push(t("faltaEnlaceCompleto"));
  if (!p.confirmo) faltan.push(t("faltaConfirmar"));
  if (!p.plataformas.length) faltan.push(t("faltaPlataforma"));
  return faltan;
}

/** La pantalla espera a tener los productos (los repos de la persona); sin ninguno, le dice dónde sumarlos. */
export function PlantillasCampana() {
  const t = useTranslations("anuncios.plantillas");
  const { productos } = useProductos();
  if (!productos) return <Cargando>{t("buscandoProductos")}</Cargando>;
  if (!productos.length) {
    return (
      <div className="space-y-3">
        <Link href="/anuncios" className="text-sm text-tenue hover:text-white">{t("volver")}</Link>
        <h1 className="titulo-pagina">{t("titulo")}</h1>
        <div className="tarjeta max-w-2xl space-y-3 p-4">
          <p className="text-sm">{t("sinProductos")}</p>
          <Link href="/shady" className="boton boton-primario inline-block px-4">{t("irAShady")}</Link>
        </div>
      </div>
    );
  }
  return <ConProductos productos={productos} />;
}

function ConProductos({ productos }: { productos: InfoProducto[] }) {
  const t = useTranslations("anuncios.plantillas");
  const cat = useCatalogoAnuncios();
  const fr = useFraseAnuncios();
  const router = useRouter();
  const angosta = useAngosta();
  const primero = productos[0]!;
  const inicial = recomendado(primero, "propia");
  const [producto, setProducto] = useState<string>(primero.id);
  const info = productos.find((p) => p.id === producto) ?? primero;
  const [modo, setModo] = useState<Modo>("propia");
  const [clienteId, setClienteId] = useState("");
  const [negocio, setNegocio] = useState("");
  const [destino, setDestino] = useState(inicial.destino);
  const [inicio, setInicio] = useState(lunesDesde(hoy()));
  const [confirmo, setConfirmo] = useState(false);
  const [plataformas, setPlataformas] = useState<string[]>(inicial.plataformas);
  const [calendarioId, setCalendarioId] = useState(inicial.calendarioId);
  const [oferta, setOferta] = useState("");
  const [creando, setCreando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // «Tu negocio» llena el nombre y el enlace; si la persona ya escribió, no se pisa.
  const { perfil } = usePerfil();
  const { lista, error: sinLista } = useNegocios();
  const [aplicadoPerfil, setAplicadoPerfil] = useState(false);
  if (perfil && (lista || sinLista) && !aplicadoPerfil) {
    setAplicadoPerfil(true);
    const v = valoresPara(perfil, "anuncios");
    // Con un producto en uso la campaña es de ese producto; con un cliente suyo, para ese cliente.
    const enUso = lista && negocioActivo(lista);
    const suyo = productoPorNombre(productos, enUso?.nombre) ?? productoPorNombre(productos, lista?.negocios.find((n) => n.id === enUso?.clienteDe)?.nombre);
    if (suyo) elegir(suyo.id, enUso?.clienteDe ? "cliente" : "propia");
    setNegocio((n) => n || v.marca);
    if (/^https?:\/\//.test(v.destino)) setDestino(v.destino);
  }

  const clientes = info.clientes;
  const cliente = clientes.find((c) => c.id === clienteId) ?? clientes[0];

  /** Al cambiar producto, para quién o tipo de negocio, todo lo demás vuelve a lo recomendado. */
  function elegir(p: string, m: Modo, c?: string) {
    const i = productos.find((x) => x.id === p) ?? primero;
    const cl = i.clientes.find((x) => x.id === c) ?? i.clientes[0];
    const r = recomendado(i, m, cl?.id);
    setProducto(p); setModo(m); setClienteId(cl?.id ?? "");
    setPlataformas(r.plataformas); setCalendarioId(r.calendarioId); setDestino(r.destino); setConfirmo(false);
  }

  const pedido = { producto, modo, clienteId: cliente?.id, negocio: negocio.trim() || undefined, plataformas, calendarioId, inicio, destino: destino.trim(), oferta: oferta.trim(), confirmo };

  const vista = useMemo(() => {
    try {
      return { plan: construirCampana(pedido, info), fallos: [] as string[] };
    } catch (e) {
      const zod = e as { issues?: { message: string }[] };
      return { plan: null, fallos: zod.issues?.map((i) => i.message) ?? [e instanceof Error ? e.message : String(e)] };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info, modo, cliente?.id, negocio, plataformas, calendarioId, inicio, destino, oferta, confirmo]);

  const faltan = loQueFalta(t, pedido);

  const alternar = (u: string) =>
    setPlataformas((p) => (p.includes(u) ? p.filter((x) => x !== u) : p.length >= MAX_PLATAFORMAS ? p : [...p, u]));

  async function crear() {
    setCreando(true);
    setError(null);
    try {
      const r = await postJson<{ campana: { id: string } }>("/api/anuncios/plantillas", pedido);
      router.push(`/anuncios/${r.campana.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setCreando(false);
    }
  }

  const porSeccion = new Map<string, number>();
  for (const c of vista.plan?.datos.conceptos ?? []) porSeccion.set(c.seccion, (porSeccion.get(c.seccion) ?? 0) + 1);
  const afirmaciones = vista.plan?.datos.brief.afirmaciones ?? [];
  const listo = faltan.length === 0 && !!vista.plan;

  function preguntasCampana() {
    return (
      <Secciones grupo="modelo" etiqueta={t("decides.titulo")} pasoAPaso items={[
        { id: "producto", titulo: t("pasos.producto"), contenido: (
          <div className="tarjeta space-y-4 p-4">
        <div>
          <p className="etiqueta">{t("q1")}</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t("producto")}>
            {productos.map((p) => (
              <Chip key={p.id} activo={producto === p.id} onClick={() => elegir(p.id, modo)}>{p.nombre}</Chip>
            ))}
          </div>
          <p className="mt-1 text-sm text-tenue">{info.que || t("sinQue")}</p>
        </div>

        <div>
          <p className="etiqueta">{t("q2")}</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t("paraQuien")}>
            <Chip activo={modo === "propia"} onClick={() => elegir(producto, "propia")}>{t("paraVender", { nombre: info.nombre })}</Chip>
            <Chip activo={modo === "cliente"} onClick={() => elegir(producto, "cliente", cliente?.id)}>{t("paraCliente", { nombre: info.nombre })}</Chip>
          </div>
          {modo === "cliente" && cliente && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="etiqueta">{t("tipoNegocio")}</span>
                <select className="campo" value={cliente.id} onChange={(e) => elegir(producto, "cliente", e.target.value)}>
                  {clientes.map((c) => <option key={c.id} value={c.id}>{fr(c.nombre)}</option>)}
                </select>
              </label>
              <label className="block text-sm">
                <span className="etiqueta">{t("nombreNegocio")}</span>
                <input className="campo" value={negocio} maxLength={80} placeholder={t("negocioEjemplo")} onChange={(e) => setNegocio(e.target.value)} />
              </label>
              <p className="text-sm text-tenue sm:col-span-2">{t("leHabla", { audiencia: fr(cliente.audiencia) })}</p>
            </div>
          )}
        </div>
          </div>
        ) },
        { id: "enlace", titulo: t("pasos.enlace"), aviso: !destino.trim(), contenido: (
          <div className="tarjeta space-y-4 p-4">
        <label className="block text-sm">
          <span className="etiqueta">{t("q3", { boton: modo === "cliente" ? cliente?.botonCta ?? "" : info.botonCta })}</span>
          <input className="campo" value={destino} inputMode="url" placeholder="https://" onChange={(e) => setDestino(e.target.value)} />
          {destino && destino === info.destino && modo === "propia" && <span className="mt-1 block text-xs text-tenue">{t("yaPuse", { nombre: info.nombre })}</span>}
        </label>

        <label className="block max-w-xs text-sm">
          <span className="etiqueta">{t("q4")}</span>
          <input type="date" className="campo" value={inicio} onChange={(e) => e.target.value && setInicio(e.target.value)} />
          {inicio !== lunesDesde(inicio) && <span className="mt-1 block text-xs text-tenue">{t("noEsLunes", { fecha: lunesDesde(inicio) })}</span>}
        </label>
          </div>
        ) },
        { id: "confirma", titulo: t("pasos.confirma"), aviso: !confirmo, contenido: (
        <div className="rounded-lg border border-borde bg-fondo p-3">
          <p className="text-sm font-medium">{t("q5")}</p>
          <p className="mt-0.5 text-xs text-tenue">{t("q5Detalle")}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {afirmaciones.map((a) => <li key={a.id}>{fr(a.texto)}</li>)}
          </ul>
          <label className="mt-3 flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 h-5 w-5" checked={confirmo} onChange={(e) => setConfirmo(e.target.checked)} />
            <span>{modo === "cliente" ? t("confirmoCliente") : t("confirmoPropia", { nombre: info.nombre })}</span>
          </label>
        </div>
        ) },
        { id: "ajustes", titulo: t("ajustes"), contenido: (
          <div className="tarjeta p-3 lg:p-4">
        <div className="space-y-3 lg:space-y-4">
          <div>
            <p className="etiqueta">{t("plataformas", { max: MAX_PLATAFORMAS })}</p>
            <div className="flex flex-wrap gap-1.5 max-sm:[&>button]:py-1 max-sm:[&>button]:text-xs" role="group" aria-label={t("plataformasLabel")}>
              {PERFILES.map((p) => (
                <Chip key={p.ubicacion} activo={plataformas.includes(p.ubicacion)} onClick={() => alternar(p.ubicacion)}>{cat.ubicacion(p.ubicacion)}</Chip>
              ))}
            </div>
            <details className="mt-2 text-sm text-tenue" open={!angosta}>
              <summary className="cursor-pointer">{t("consejos")}</summary>
              <ul className="mt-1 space-y-1">
                {plataformas.map((u) => <li key={u}><strong className="text-slate-200">{cat.ubicacion(u)}:</strong> {fr(PERFILES.find((p) => p.ubicacion === u)?.consejos[0] ?? "")}</li>)}
              </ul>
            </details>
          </div>
          <div>
            <p className="etiqueta">{t("calendario")}</p>
            <div className="grid gap-2 md:grid-cols-3">
              {CALENDARIOS.map((c) => (
                <button key={c.id} type="button" onClick={() => setCalendarioId(c.id)} aria-pressed={calendarioId === c.id}
                  className={`rounded-lg border p-3 text-left text-sm transition-colors ${calendarioId === c.id ? "border-cyan-600 bg-cyan-950/50" : "border-borde bg-fondo hover:border-cyan-800"}`}>
                  <span className="block font-semibold">{fr(c.nombre)}</span>
                  <span className={`mt-1 block text-tenue ${calendarioId === c.id ? "" : "max-sm:hidden"}`}>{fr(c.que)}</span>
                </button>
              ))}
            </div>
          </div>
          <label className="block text-sm">
            <span className="etiqueta">{t("oferta")}</span>
            <input className="campo" value={oferta} maxLength={600} placeholder={t("ofertaEjemplo")} onChange={(e) => setOferta(e.target.value)} />
          </label>
        </div>
          </div>
        ) },
        // En el teléfono el resumen y «Crear» son el último paso.
        angosta && { id: "crear", titulo: t("pasos.crear"), contenido: resumenCampana() },
      ]} />
    );
  }

  function resumenCampana() {
    return (
      <Seccion titulo={t("seCrea.titulo")}>
        {vista.plan && (
          <>
            <p className="text-sm">{t.rich("seCrea.resumen", { nombre: vista.plan.nombre, ideas: vista.plan.datos.conceptos.length, fechas: vista.plan.datos.calendario.length, strong: (c) => <strong>{c}</strong> })}</p>
            <ul className="flex flex-wrap gap-2 text-sm">
              {[...porSeccion].map(([s, n]) => {
                const sec = cat.seccion(s as keyof typeof SECCIONES_PIEZA);
                return <li key={s} className="rounded-md border border-borde bg-fondo px-2 py-1" title={sec.que}>{sec.nombre} · {n}</li>;
              })}
            </ul>
          </>
        )}
        <LineaFalta id="plantilla-falta" faltan={faltan} />
        {faltan.length === 0 && vista.fallos.length > 0 && <Aviso tipo="alerta">{fr(vista.fallos[0]!)}</Aviso>}
        {error && <Aviso tipo="error">{error}</Aviso>}
        <button className="boton boton-primario px-4" disabled={!listo || creando} aria-describedby={faltan.length ? "plantilla-falta" : undefined} onClick={() => void crear()}>
          {creando ? t("creando") : t("crearLaCampana")}
        </button>
      </Seccion>
    );
  }

  return (
    <div className="space-y-3 lg:space-y-5">
      <div>
        <Link href="/anuncios" className="text-sm text-tenue hover:text-white">{t("volver")}</Link>
        <h1 className="titulo-pagina mt-1">{t("titulo")}</h1>
        <p className="mt-1 max-w-2xl text-sm text-tenue max-sm:hidden">
          {t("intro")}
        </p>
      </div>

      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:gap-6">
        {preguntasCampana()}
        {!angosta && resumenCampana()}
      </div>
    </div>
  );
}
