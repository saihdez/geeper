"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useTextoNegocio } from "@/i18n/ajustes";
import { empresasPosibles, familias, negocioActivo, type AccionNegocios, type Negocio } from "@/lib/negocios";
import { cambiarNegociosCliente } from "@/lib/perfil-cliente";
import { PRESETS } from "@/lib/presets";
import { ES_WEB } from "@/lib/web";
import { archivo, Aviso, Cargando, pedir, postJson } from "./comun";
import { MiNegocio } from "./mi-negocio";
import { Plantillas } from "./plantillas";
import { PrimerArranque } from "./primer-arranque";
import { useNegocios } from "./use-negocios";

/** «Mi negocio»: cada marca con su imagen y sus productos, con cuál se trabaja, y los estilos aparte. */
export function Negocios({ nuevoEstilo, abrirEstilo }: { nuevoEstilo?: boolean; abrirEstilo?: string }) {
  const t = useTranslations("ajustes.negocios");
  const texto = useTextoNegocio();
  const { lista, error } = useNegocios();
  /** null: la lista; "nuevo" o un producto de otro: agregando; un negocio: editando ese. */
  const [editando, setEditando] = useState<Negocio | "nuevo" | { productoDe: Negocio } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  async function correr(a: AccionNegocios) {
    setAviso(null);
    try {
      await cambiarNegociosCliente(a);
    } catch (e) {
      setAviso(e instanceof Error ? e.message : String(e));
    }
  }

  if (editando) {
    const productoDe = editando !== "nuevo" && "productoDe" in editando ? editando.productoDe : undefined;
    const previo = editando === "nuevo" || "productoDe" in editando ? undefined : editando;
    return (
      <PrimerArranque
        key={previo?.id ?? "nuevo"}
        titulo={previo ? t("editar", { nombre: previo.nombre }) : productoDe ? t("agregarProductoDe", { nombre: productoDe.nombre }) : t("agregarUno")}
        accion={t("guardar")}
        inicial={previo ?? (productoDe && { empresa: productoDe.id })}
        empresas={lista ? empresasPosibles(lista, previo?.id) : []}
        alCancelar={() => setEditando(null)}
        alGuardar={async (datos, letras) => {
          const l = await cambiarNegociosCliente({ accion: "guardar", id: previo?.id, datos });
          // La letra de su página, si Geeper la trae. Que falle no impide guardar el negocio.
          const negocio = previo?.id ?? l.activo;
          if (letras && negocio && !ES_WEB) {
            const familias = await pedir<{ familias: string[] }>("/api/memoria").then((d) => d.familias, (): string[] => []);
            const local = (f: string) => (familias.includes(f) ? f : undefined);
            const imagen = { titulos: local(letras.titulos), texto: local(letras.texto) };
            if (imagen.titulos || imagen.texto) await postJson("/api/memoria", { negocio, cambio: { accion: "imagen", imagen } }).catch(() => undefined);
          }
          setEditando(null);
        }}
      />
    );
  }

  const enUso = lista ? negocioActivo(lista) : null;

  function marca(n: Negocio, productos?: number) {
    const usando = n.id === enUso?.id;
    const color = n.colores?.principal ?? PRESETS[n.preset].color;
    return (
      <div className={`tarjeta flex flex-wrap items-center gap-3 p-3 ${usando ? "border-sky-700" : ""}`}>
        {n.logo && !ES_WEB ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={archivo(n.logo)} alt="" className="h-9 w-9 shrink-0 rounded-lg bg-white/5 object-contain" />
        ) : (
          <span className="h-9 w-9 shrink-0 rounded-lg" style={{ background: color }} aria-hidden="true" />
        )}
        <div className="min-w-0 flex-1 basis-40">
          <h3 className="break-words font-medium">
            {n.nombre}
            {usando && <span className="ml-2 rounded bg-cyan-900/60 px-1.5 py-0.5 text-xs font-normal text-cyan-200">{t("enUso")}</span>}
          </h3>
          <p className="break-words text-xs text-tenue">
            {productos ? `${t("conProductos", { n: productos })} · ` : ""}{texto.preset(n.preset)}{n.enlace !== "-" ? ` · ${n.enlace}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!usando && <button type="button" className="boton boton-primario" onClick={() => void correr({ accion: "activar", id: n.id })}>{t("usarEste")}</button>}
          {!usando && <Link className="boton" href={`/negocios/marketing?negocio=${n.id}`}>{t("marketing")}</Link>}
          {!n.empresa && <button type="button" className="boton" onClick={() => setEditando({ productoDe: n })}>{t("agregarProducto")}</button>}
          <button type="button" className="boton" onClick={() => setEditando(n)}>{t("editarBoton")}</button>
          <button type="button" className="boton" onClick={() => { if (confirm(t("confirmarBorrar", { nombre: n.nombre }))) void correr({ accion: "borrar", id: n.id }); }}>{t("borrar")}</button>
        </div>
      </div>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="titulo-pagina">{t("titulo")}</h1>
        <button type="button" className="boton boton-primario" onClick={() => setEditando("nuevo")}>{t("agregarOtro")}</button>
      </div>
      <p className="max-w-2xl text-sm text-tenue">{t("intro")}</p>
      {(error ?? aviso) && <Aviso tipo="error">{error ?? aviso}</Aviso>}
      {!lista && !error && <Cargando>{t("cargando")}</Cargando>}
      {lista && lista.negocios.length === 0 && <p className="tarjeta p-6 text-center text-tenue">{t("ninguno")}</p>}
      {lista && lista.negocios.length > 0 && (
        <ul className="space-y-3" aria-label={t("tusMarcas")}>
          {familias(lista).map(({ negocio, productos }) => (
            <li key={negocio.id} className="space-y-2">
              {marca(negocio, productos.length)}
              {productos.length > 0 && (
                <ul className="ml-3 space-y-2 border-l border-borde pl-3 sm:ml-6 sm:pl-4" aria-label={t("productosDe", { nombre: negocio.nombre })}>
                  {productos.map((p) => <li key={p.id}>{marca(p)}</li>)}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      {enUso && <MiNegocio key={enUso.id} negocio={enUso} alEditar={() => setEditando(enUso)} />}
      {enUso && (
        <div className="tarjeta flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="min-w-0 text-sm text-tenue">{t("marketingIntro", { nombre: enUso.nombre })}</p>
          <Link className="boton boton-primario" href={`/negocios/marketing?negocio=${enUso.id}`}>{t("marketing")}</Link>
        </div>
      )}
      <Plantillas abrirNueva={nuevoEstilo} abrirEstilo={abrirEstilo} />
    </section>
  );
}
