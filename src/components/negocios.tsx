"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useTextoNegocio } from "@/i18n/ajustes";
import { negocioActivo, type AccionNegocios, type Negocio } from "@/lib/negocios";
import { cambiarNegociosCliente } from "@/lib/perfil-cliente";
import { ES_WEB } from "@/lib/web";
import { Aviso, Cargando, pedir, postJson } from "./comun";
import { MiNegocio } from "./mi-negocio";
import { PrimerArranque } from "./primer-arranque";
import { useNegocios } from "./use-negocios";

/** «Mis negocios»: agregar, editar, borrar y elegir con cuál se trabaja. */
export function Negocios() {
  const t = useTranslations("ajustes.negocios");
  const texto = useTextoNegocio();
  const { lista, error } = useNegocios();
  /** null: la lista; "nuevo": agregando; otro: editando ese. */
  const [editando, setEditando] = useState<Negocio | "nuevo" | null>(null);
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
    const previo = editando === "nuevo" ? undefined : editando;
    return (
      <PrimerArranque
        key={previo?.id ?? "nuevo"}
        titulo={previo ? t("editar", { nombre: previo.nombre }) : t("agregarUno")}
        accion={t("guardar")}
        inicial={previo}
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
  const activo = enUso?.id;
  const otros = lista?.negocios.filter((n) => n.id !== activo) ?? [];

  function avisoNegocio() {
    return (
      (error ?? aviso) && <Aviso tipo="error">{error ?? aviso}</Aviso>
    );
  }

  function accionesNegocio() {
    return (
      <ul className="rejilla-tarjetas gap-3">
        {otros.map((n) => (
          <li key={n.id} className="tarjeta space-y-2 p-4">
            <div className="flex items-center gap-2">
              {n.colores && <span className="h-4 w-4 shrink-0 rounded-full" style={{ background: n.colores.principal }} aria-hidden="true" />}
              <h2 className="min-w-0 break-words font-medium">{n.nombre}</h2>
            </div>
            <p className="break-words text-sm text-tenue">{texto.preset(n.preset)}{n.enlace !== "-" ? ` · ${n.enlace}` : ""}</p>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="boton boton-primario" onClick={() => void correr({ accion: "activar", id: n.id })}>{t("usarEste")}</button>
              <Link className="boton" href={`/negocios/marketing?negocio=${n.id}`}>{t("marketing")}</Link>
              <button type="button" className="boton" onClick={() => setEditando(n)}>{t("editarBoton")}</button>
              <button type="button" className="boton" onClick={() => { if (confirm(t("confirmarBorrar", { nombre: n.nombre }))) void correr({ accion: "borrar", id: n.id }); }}>{t("borrar")}</button>
            </div>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="titulo-pagina">{t("titulo")}</h1>
        <button type="button" className="boton boton-primario" onClick={() => setEditando("nuevo")}>{t("agregarOtro")}</button>
      </div>
      <p className="max-w-2xl text-sm text-tenue">{t("intro")}</p>
      {avisoNegocio()}
      {!lista && !error && <Cargando>{t("cargando")}</Cargando>}
      {lista && lista.negocios.length === 0 && <p className="tarjeta p-6 text-center text-tenue">{t("ninguno")}</p>}
      {enUso && (
        <div className="tarjeta flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="min-w-0 text-sm text-tenue">{t("marketingIntro", { nombre: enUso.nombre })}</p>
          <Link className="boton boton-primario" href={`/negocios/marketing?negocio=${enUso.id}`}>{t("marketing")}</Link>
        </div>
      )}
      {enUso && <MiNegocio key={enUso.id} negocio={enUso} alEditar={() => setEditando(enUso)} />}
      {otros.length > 0 && <h2 className="pt-2 font-semibold">{t("otros")}</h2>}
      {accionesNegocio()}
      {enUso && <button type="button" className="text-sm text-tenue underline hover:text-white" onClick={() => { if (confirm(t("confirmarBorrar", { nombre: enUso.nombre }))) void correr({ accion: "borrar", id: enUso.id }); }}>{t("borrarNombre", { nombre: enUso.nombre })}</button>}
    </section>
  );
}
