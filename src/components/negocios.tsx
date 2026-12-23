"use client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useTextoNegocio } from "@/i18n/ajustes";
import { empresasPosibles, familias, negocioActivo, type AccionNegocios, type Negocio } from "@/lib/negocios";
import { cambiarNegociosCliente } from "@/lib/perfil-cliente";
import { ES_WEB } from "@/lib/web";
import { Aviso, Cargando, pedir, postJson } from "./comun";
import { EncabezadoSeccion, FilaMarca, Insignia, MuestraMarca } from "./fila-marca";
import { MenuOpciones } from "./menu-opciones";
import { MiNegocio } from "./mi-negocio";
import { Plantillas } from "./plantillas";
import { PrimerArranque } from "./primer-arranque";
import { useNegocios } from "./use-negocios";

/** «Mi negocio»: cada marca con su imagen y sus productos, con cuál se trabaja, y los estilos aparte. */
export function Negocios({ nuevoEstilo, abrirEstilo }: { nuevoEstilo?: boolean; abrirEstilo?: string }) {
  const t = useTranslations("ajustes.negocios");
  const texto = useTextoNegocio();
  const router = useRouter();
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
    return (
      <div className="tarjeta p-3">
        <FilaMarca muestra={<MuestraMarca key={n.logo} negocio={n} />} nombre={n.nombre} insignia={usando && <Insignia tono="acento">{t("enUso")}</Insignia>}
          detalle={`${productos ? `${t("conProductos", { n: productos })} · ` : ""}${texto.preset(n.preset)}${n.enlace !== "-" ? ` · ${n.enlace.replace(/^https?:\/\/|\/$/g, "")}` : ""}`}>
          {!usando && <button type="button" className="boton" onClick={() => void correr({ accion: "activar", id: n.id })}>{t("usarEste")}</button>}
          <button type="button" className="boton" onClick={() => setEditando(n)}>{t("editarBoton")}</button>
          <MenuOpciones etiqueta={t("masOpciones", { nombre: n.nombre })} opciones={[
            { texto: t("marketing"), alPulsar: () => router.push(`/negocios/marketing?negocio=${n.id}`) },
            ...(n.empresa ? [] : [{ texto: t("agregarProducto"), alPulsar: () => setEditando({ productoDe: n }) }]),
            { texto: t("borrar"), peligro: true, alPulsar: () => { if (confirm(t("confirmarBorrar", { nombre: n.nombre }))) void correr({ accion: "borrar", id: n.id }); } },
          ]} />
        </FilaMarca>
      </div>
    );
  }

  return (
    <section className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="titulo-pagina">{t("titulo")}</h1>
          <p>{t("intro")}</p>
        </div>
        <button type="button" className="boton boton-primario" onClick={() => setEditando("nuevo")}>{t("agregarOtro")}</button>
      </header>
      {(error ?? aviso) && <Aviso tipo="error">{error ?? aviso}</Aviso>}
      {!lista && !error && <Cargando>{t("cargando")}</Cargando>}
      {lista && (
        <div className="space-y-3">
          <EncabezadoSeccion titulo={t("tusMarcas")} />
          {lista.negocios.length === 0 ? <p className="text-sm text-tenue">{t("ninguno")}</p> : (
            <ul className="space-y-2" aria-label={t("tusMarcas")}>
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
        </div>
      )}
      {enUso && <MiNegocio key={enUso.id} negocio={enUso} alEditar={() => setEditando(enUso)} />}
      <Plantillas abrirNueva={nuevoEstilo} abrirEstilo={abrirEstilo} />
    </section>
  );
}
