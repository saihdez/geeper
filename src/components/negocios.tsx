"use client";
import { useState } from "react";
import { negocioActivo, type AccionNegocios, type Negocio } from "@/lib/negocios";
import { cambiarNegociosCliente } from "@/lib/perfil-cliente";
import { PRESETS } from "@/lib/presets";
import { ES_WEB } from "@/lib/web";
import { Aviso, Cargando, pedir, postJson } from "./comun";
import { MiNegocio } from "./mi-negocio";
import { PrimerArranque } from "./primer-arranque";
import { useNegocios } from "./use-negocios";

/** «Mis negocios»: agregar, editar, borrar y elegir con cuál se trabaja. */
export function Negocios() {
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
        titulo={previo ? `Editar ${previo.nombre}` : "Agregar un negocio"}
        accion="Guardar"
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
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Mi negocio</h1>
        <button type="button" className="boton boton-primario" onClick={() => setEditando("nuevo")}>Agregar otro negocio</button>
      </div>
      <p className="max-w-2xl text-sm text-tenue">Lo que crees (videos, anuncios, invitaciones, clips) sale con el estilo del negocio que esté en uso. Lo que ya hiciste no cambia.</p>
      {(error ?? aviso) && <Aviso tipo="error">{error ?? aviso}</Aviso>}
      {!lista && !error && <Cargando>Cargando tus negocios…</Cargando>}
      {lista && lista.negocios.length === 0 && <p className="tarjeta p-6 text-center text-tenue">Todavía no has agregado ninguno.</p>}
      {enUso && <MiNegocio key={enUso.id} negocio={enUso} alEditar={() => setEditando(enUso)} />}
      {otros.length > 0 && <h2 className="pt-2 font-semibold">Tus otros negocios</h2>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {otros.map((n) => (
          <li key={n.id} className="tarjeta space-y-2 p-4">
            <div className="flex items-center gap-2">
              {n.colores && <span className="h-4 w-4 shrink-0 rounded-full" style={{ background: n.colores.principal }} aria-hidden="true" />}
              <h2 className="min-w-0 break-words font-medium">{n.nombre}</h2>
            </div>
            <p className="break-words text-sm text-tenue">{PRESETS[n.preset].nombre}{n.enlace !== "-" ? ` · ${n.enlace}` : ""}</p>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="boton boton-primario" onClick={() => void correr({ accion: "activar", id: n.id })}>Usar este</button>
              <button type="button" className="boton" onClick={() => setEditando(n)}>Editar</button>
              <button type="button" className="boton" onClick={() => { if (confirm(`¿Borrar «${n.nombre}»?\n\nSólo se borran sus datos de negocio. Tus videos se quedan.`)) void correr({ accion: "borrar", id: n.id }); }}>Borrar</button>
            </div>
          </li>
        ))}
      </ul>
      {enUso && <button type="button" className="text-sm text-tenue underline hover:text-white" onClick={() => { if (confirm(`¿Borrar «${enUso.nombre}»?\n\nSólo se borran sus datos de negocio. Tus videos se quedan.`)) void correr({ accion: "borrar", id: enUso.id }); }}>Borrar «{enUso.nombre}»</button>}
    </section>
  );
}
