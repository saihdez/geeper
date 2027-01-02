"use client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useTextoNegocio } from "@/i18n/ajustes";
import { clientesDe, conClientesPosibles, empresasPosibles, familias, negocioActivo, type AccionNegocios, type ListaNegocios, type Negocio } from "@/lib/negocios";
import { cambiarNegociosCliente } from "@/lib/perfil-cliente";
import { ES_WEB } from "@/lib/web";
import { Aviso, Cargando, pedir, postJson } from "./comun";
import { FilaMarca, Insignia, MuestraMarca } from "./fila-marca";
import { MenuOpciones } from "./menu-opciones";
import { useIdentidades } from "./identidad-marca";
import { descargarNegocios, LlevarNegocios } from "./llevar-negocios";
import { MiNegocio } from "./mi-negocio";
import { sinProtocolo, usePaginas } from "./pagina-marca";
import { Plantillas } from "./plantillas";
import { PrimerArranque } from "./primer-arranque";
import { useNegocios } from "./use-negocios";
import { Secciones } from "./ventanas";

/** "nuevo", o un producto o un cliente de otro: agregando; un negocio: editando ese. */
type Editando = Negocio | "nuevo" | { productoDe: Negocio } | { clienteDe: Negocio };

/** «Mis perfiles»: cada uno con su imagen y sus productos, con cuál se trabaja, y los estilos aparte. */
export function Negocios({ nuevoEstilo, abrirEstilo }: { nuevoEstilo?: boolean; abrirEstilo?: string }) {
  const t = useTranslations("ajustes.negocios");
  const texto = useTextoNegocio();
  const { lista, error } = useNegocios();
  const paginas = usePaginas();
  const identidades = useIdentidades();
  /** null: la lista. */
  const [editando, setEditando] = useState<Editando | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  async function correr(a: AccionNegocios) {
    setAviso(null);
    try {
      await cambiarNegociosCliente(a);
    } catch (e) {
      setAviso(e instanceof Error ? e.message : String(e));
    }
  }

  async function exportar(id?: string) {
    setAviso(null);
    try {
      const sinLogo = await descargarNegocios(id);
      if (sinLogo.length) setAviso(t("sinLogo", { nombres: sinLogo.join(", ") }));
    } catch (e) {
      setAviso(e instanceof Error ? e.message : String(e));
    }
  }

  if (editando) return <EditorNegocio editando={editando} lista={lista} alCerrar={() => setEditando(null)} />;

  const enUso = lista ? negocioActivo(lista) : null;

  /** Qué es, dónde está su página y qué identidad usa. */
  const detalle = (n: Negocio, productos?: number) => {
    const p = paginas[n.id];
    const identidad = identidades.nombre(n.identidad);
    return [
      n.clienteDe ? t("esClienteDe", { nombre: lista?.negocios.find((x) => x.id === n.clienteDe)?.nombre ?? "" }) : "",
      productos ? t("conProductos", { n: productos }) : "",
      lista && clientesDe(lista, n.id).length ? t("conClientes", { n: clientesDe(lista, n.id).length }) : "",
      texto.preset(n.preset),
      p?.situacion === "no_tiene" ? t("sinPagina") : p?.url ? sinProtocolo(p.url) : n.enlace !== "-" ? sinProtocolo(n.enlace) : "",
      identidad ? t("identidadDe", { nombre: identidad }) : "",
    ].filter(Boolean).join(" · ");
  };

  const marca = (n: Negocio, productos?: number) => (
    <TarjetaMarca
      negocio={n} detalle={detalle(n, productos)} usando={n.id === enUso?.id} correr={(a) => void correr(a)}
      alEditar={() => setEditando(n)} alAgregarProducto={() => setEditando({ productoDe: n })} alAgregarCliente={() => setEditando({ clienteDe: n })}
      alExportar={ES_WEB ? undefined : () => void exportar(n.id)}
    />
  );
  const debajo = (etiqueta: string, suyos: Negocio[], pintar: (x: Negocio) => React.ReactNode) => suyos.length > 0 && (
    <ul className="ml-3 space-y-2 border-l border-borde pl-3 sm:ml-6 sm:pl-4" aria-label={etiqueta}>
      {suyos.map((x) => <li key={x.id} className="space-y-2">{pintar(x)}</li>)}
    </ul>
  );
  const clientes = (n: Negocio) => lista && debajo(t("clientesDe", { nombre: n.nombre }), clientesDe(lista, n.id), (c) => marca(c));

  return (
    <section className="space-y-4 lg:space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="titulo-pagina">{t("titulo")}</h1>
          <p className="max-sm:hidden">{t("intro")}</p>
        </div>
        <button type="button" className="boton boton-primario" onClick={() => setEditando("nuevo")}>{t("agregarOtro")}</button>
      </header>
      {(error ?? aviso) && <Aviso tipo="error">{error ?? aviso}</Aviso>}
      {!lista && !error && <Cargando>{t("cargando")}</Cargando>}
      <Secciones grupo="negocio" etiqueta={t("titulo")} porDefecto={nuevoEstilo || abrirEstilo ? "identidad" : "marcas"} listo={!!lista} items={[
        { id: "marcas", titulo: t("tusMarcas"), contenido: lista && (
          <div className="space-y-4">
            {lista.negocios.length === 0 ? <p className="text-sm text-tenue">{t("ninguno")}</p> : (
            <ul className="space-y-2" aria-label={t("tusMarcas")}>
              {familias(lista).map(({ negocio, productos }) => (
                <li key={negocio.id} className="space-y-2">
                  {marca(negocio, productos.length)}
                  {debajo(t("productosDe", { nombre: negocio.nombre }), productos, (p) => <>{marca(p)}{clientes(p)}</>)}
                  {clientes(negocio)}
                </li>
              ))}
            </ul>
            )}
            {!ES_WEB && <LlevarNegocios hay={lista.negocios.length > 0} exportar={() => void exportar()} />}
          </div>
        ) },
        enUso && { id: "enuso", titulo: enUso.nombre, contenido: <MiNegocio key={enUso.id} negocio={enUso} alEditar={() => setEditando(enUso)} /> },
        { id: "identidad", titulo: t("estilos"), contenido: <Plantillas abrirNueva={nuevoEstilo} abrirEstilo={abrirEstilo} /> },
      ]} />
    </section>
  );
}

/** Un perfil personal no tiene productos, clientes ni marketing. */
const conMarca = (n: Negocio) => n.preset !== "personal";

type AlGuardar = Parameters<typeof PrimerArranque>[0]["alGuardar"];

/** Guarda el negocio y, si Geeper la trae, la letra de su página. */
async function guardar(id: string | undefined, datos: Parameters<AlGuardar>[0], letras: Parameters<AlGuardar>[1]) {
  const l = await cambiarNegociosCliente({ accion: "guardar", id, datos });
  const negocio = id ?? l.activo;
  if (letras && negocio && !ES_WEB) await guardarLetra(negocio, letras);
}

/** Que falle no impide guardar el negocio. */
async function guardarLetra(negocio: string, letras: NonNullable<Parameters<AlGuardar>[1]>) {
  const familias = await pedir<{ familias: string[] }>("/api/memoria").then((d) => d.familias, (): string[] => []);
  const local = (f: string) => (familias.includes(f) ? f : undefined);
  const imagen = { titulos: local(letras.titulos), texto: local(letras.texto) };
  if (imagen.titulos || imagen.texto) await postJson("/api/memoria", { negocio, cambio: { accion: "imagen", imagen } }).catch(() => undefined);
}

function EditorNegocio({ editando, lista, alCerrar }: { editando: Editando; lista: ListaNegocios | null; alCerrar: () => void }) {
  const t = useTranslations("ajustes.negocios");
  const productoDe = editando !== "nuevo" && "productoDe" in editando ? editando.productoDe : undefined;
  const clienteDe = editando !== "nuevo" && !("id" in editando) && "clienteDe" in editando ? editando.clienteDe : undefined;
  const previo = editando !== "nuevo" && "id" in editando ? editando : undefined;
  return (
    <PrimerArranque
      key={previo?.id ?? "nuevo"}
      titulo={previo ? t("editar", { nombre: previo.nombre }) : productoDe ? t("agregarProductoDe", { nombre: productoDe.nombre }) : clienteDe ? t("agregarClienteDe", { nombre: clienteDe.nombre }) : t("agregarUno")}
      accion={t("guardar")}
      inicial={previo ?? (productoDe ? { empresa: productoDe.id } : clienteDe && { clienteDe: clienteDe.id })}
      empresas={lista ? empresasPosibles(lista, previo?.id).filter(conMarca) : []}
      anfitriones={lista ? conClientesPosibles(lista, previo?.id).filter(conMarca) : []}
      alCancelar={alCerrar}
      alGuardar={async (datos, letras) => {
        await guardar(previo?.id, datos, letras);
        alCerrar();
      }}
    />
  );
}

function TarjetaMarca({ negocio: n, detalle, usando, correr, alEditar, alAgregarProducto, alAgregarCliente, alExportar }: {
  negocio: Negocio; detalle: string; usando: boolean; correr: (a: AccionNegocios) => void; alEditar: () => void; alAgregarProducto: () => void; alAgregarCliente: () => void;
  /** Sin él (en la web), no se ofrece: los perfiles viven en la PC. */
  alExportar?: () => void;
}) {
  const t = useTranslations("ajustes.negocios");
  const router = useRouter();
  return (
    <div className="tarjeta p-3">
      <FilaMarca muestra={<MuestraMarca key={n.logo} negocio={n} />} nombre={n.nombre} insignia={usando && <Insignia tono="acento">{t("enUso")}</Insignia>}
        detalle={detalle}>
        {!usando && <button type="button" className="boton" onClick={() => correr({ accion: "activar", id: n.id })}>{t("usarEste")}</button>}
        <button type="button" className="boton" onClick={alEditar}>{t("editarBoton")}</button>
        <MenuOpciones etiqueta={t("masOpciones", { nombre: n.nombre })} opciones={[
          ...(conMarca(n) ? [
            { texto: t("marketing"), alPulsar: () => router.push(`/negocios/marketing?negocio=${n.id}`) },
            { texto: t("catalogo"), alPulsar: () => router.push(`/negocios/marketing?negocio=${n.id}&traer=1`) },
          ] : []),
          ...(!conMarca(n) || n.empresa || n.clienteDe ? [] : [{ texto: t("agregarProducto"), alPulsar: alAgregarProducto }]),
          ...(!conMarca(n) || n.clienteDe ? [] : [{ texto: t("agregarCliente"), alPulsar: alAgregarCliente }]),
          ...(alExportar ? [{ texto: t("exportar"), alPulsar: alExportar }] : []),
          { texto: t("borrar"), peligro: true, alPulsar: () => { if (confirm(t("confirmarBorrar", { nombre: n.nombre }))) correr({ accion: "borrar", id: n.id }); } },
        ]} />
      </FilaMarca>
    </div>
  );
}
