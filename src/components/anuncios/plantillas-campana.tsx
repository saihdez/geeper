"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { PRODUCTOS_DIMERSO, type ProductoDimerso } from "@/lib/anuncios/esquema";
import { ubicacion } from "@/lib/anuncios/catalogo";
import { construirCampana, lunesDesde, MAX_PLATAFORMAS, recomendado } from "@/lib/paquetes/aplicar";
import { CALENDARIOS } from "@/lib/paquetes/calendarios";
import { PERFILES, PRODUCTOS } from "@/lib/paquetes/catalogo";
import { CLIENTES } from "@/lib/paquetes/clientes";
import { SECCIONES_PIEZA } from "@/lib/paquetes/secciones";
import { Aviso, postJson, LineaFalta } from "../comun";
import { usePerfil } from "../use-perfil";
import { valoresPara } from "@/lib/presets";
import { Chip, hoy, Seccion } from "./ui";

type Modo = "propia" | "cliente";

export function PlantillasCampana() {
  const router = useRouter();
  const inicial = recomendado("booka", "propia");
  const [producto, setProducto] = useState<ProductoDimerso>("booka");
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
  const [aplicadoPerfil, setAplicadoPerfil] = useState(false);
  if (perfil && !aplicadoPerfil) {
    setAplicadoPerfil(true);
    const v = valoresPara(perfil, "anuncios");
    setNegocio((n) => n || v.marca);
    if (/^https?:\/\//.test(v.destino)) setDestino(v.destino);
  }

  const clientes = CLIENTES.filter((c) => c.producto === producto);
  const cliente = clientes.find((c) => c.id === clienteId) ?? clientes[0];

  /** Al cambiar producto, para quién o tipo de negocio, todo lo demás vuelve a lo recomendado. */
  function elegir(p: ProductoDimerso, m: Modo, c?: string) {
    const cl = CLIENTES.find((x) => x.id === c) ?? CLIENTES.find((x) => x.producto === p);
    const r = recomendado(p, m, cl?.id);
    setProducto(p); setModo(m); setClienteId(cl?.id ?? "");
    setPlataformas(r.plataformas); setCalendarioId(r.calendarioId); setDestino(r.destino); setConfirmo(false);
  }

  const pedido = { producto, modo, clienteId: cliente?.id, negocio: negocio.trim() || undefined, plataformas, calendarioId, inicio, destino: destino.trim(), oferta: oferta.trim(), confirmo };

  const vista = useMemo(() => {
    try {
      return { plan: construirCampana(pedido), fallos: [] as string[] };
    } catch (e) {
      const zod = e as { issues?: { message: string }[] };
      return { plan: null, fallos: zod.issues?.map((i) => i.message) ?? [e instanceof Error ? e.message : String(e)] };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [producto, modo, cliente?.id, negocio, plataformas, calendarioId, inicio, destino, oferta, confirmo]);

  // Lo que falta decidir, en el orden en que aparece arriba.
  const faltan: string[] = [];
  if (modo === "cliente" && !negocio.trim()) faltan.push("el nombre del negocio");
  if (!destino.trim()) faltan.push("el enlace a donde llevas a la gente");
  else if (!/^https?:\/\/\S+\.\S+/.test(destino.trim())) faltan.push("un enlace completo (con https://)");
  if (!confirmo) faltan.push("confirmar que lo que dice la campaña es cierto");
  if (!plataformas.length) faltan.push("al menos una plataforma");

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

  return (
    <div className="space-y-5">
      <div>
        <Link href="/anuncios" className="text-sm text-tenue hover:text-white">← Anuncios</Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Campaña desde un modelo</h1>
        <p className="mt-1 max-w-2xl text-sm text-tenue">
          Contesta lo de abajo, que es lo único que sólo tú puedes decidir. Todo lo demás (ideas, guiones, plataformas, calendario, comparación y textos para publicar) ya viene listo.
          No genera ni sube nada.
        </p>
      </div>

      <Seccion titulo="Lo que sólo tú decides" descripcion="Cuatro cosas. Sin ellas no se puede crear la campaña.">
        <div>
          <p className="etiqueta">1. ¿De qué producto?</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Producto">
            {(Object.keys(PRODUCTOS_DIMERSO) as ProductoDimerso[]).map((p) => (
              <Chip key={p} activo={producto === p} onClick={() => elegir(p, modo)}>{PRODUCTOS_DIMERSO[p]}</Chip>
            ))}
          </div>
          <p className="mt-1 text-sm text-tenue">{PRODUCTOS[producto].que}</p>
        </div>

        <div>
          <p className="etiqueta">2. ¿Para quién es?</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Para quién">
            <Chip activo={modo === "propia"} onClick={() => elegir(producto, "propia")}>Para vender {PRODUCTOS[producto].nombre}</Chip>
            <Chip activo={modo === "cliente"} onClick={() => elegir(producto, "cliente", cliente?.id)}>Para un cliente que usa {PRODUCTOS[producto].nombre}</Chip>
          </div>
          {modo === "cliente" && cliente && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="etiqueta">Tipo de negocio</span>
                <select className="campo" value={cliente.id} onChange={(e) => elegir(producto, "cliente", e.target.value)}>
                  {clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                </select>
              </label>
              <label className="block text-sm">
                <span className="etiqueta">Nombre del negocio</span>
                <input className="campo" value={negocio} maxLength={80} placeholder="Salón Luna" onChange={(e) => setNegocio(e.target.value)} />
              </label>
              <p className="text-sm text-tenue sm:col-span-2">Le habla a: {cliente.audiencia}</p>
            </div>
          )}
        </div>

        <label className="block text-sm">
          <span className="etiqueta">3. ¿A dónde llevas a la gente? (el enlace del botón «{modo === "cliente" ? cliente?.botonCta : PRODUCTOS[producto].botonCta}»)</span>
          <input className="campo" value={destino} inputMode="url" placeholder="https://" onChange={(e) => setDestino(e.target.value)} />
          {destino && destino === PRODUCTOS[producto].destino && modo === "propia" && <span className="mt-1 block text-xs text-tenue">Ya puse el sitio de {PRODUCTOS[producto].nombre}; cámbialo si es otro.</span>}
        </label>

        <label className="block max-w-xs text-sm">
          <span className="etiqueta">4. ¿Desde qué lunes empieza?</span>
          <input type="date" className="campo" value={inicio} onChange={(e) => e.target.value && setInicio(e.target.value)} />
          {inicio !== lunesDesde(inicio) && <span className="mt-1 block text-xs text-tenue">Ese día no es lunes: empezará el {lunesDesde(inicio)}.</span>}
        </label>

        <div className="rounded-lg border border-borde bg-[#0f131a] p-3">
          <p className="text-sm font-medium">5. Confirma que esto es cierto hoy</p>
          <p className="mt-0.5 text-xs text-tenue">Es lo que dirán los videos. Si algo no es cierto, no lo confirmes y corrígelo en «Tu negocio» después.</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {afirmaciones.map((a) => <li key={a.id}>{a.texto}</li>)}
          </ul>
          <label className="mt-3 flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 h-5 w-5" checked={confirmo} onChange={(e) => setConfirmo(e.target.checked)} />
            <span>Confirmo que {modo === "cliente" ? "el negocio ofrece" : `${PRODUCTOS[producto].nombre} hace`} todo lo anterior hoy.</span>
          </label>
        </div>
      </Seccion>

      <Seccion titulo="Lo que se va a crear">
        {vista.plan && (
          <>
            <p className="text-sm"><strong>{vista.plan.nombre}</strong>: {vista.plan.datos.conceptos.length} ideas con guion, {vista.plan.datos.calendario.length} fechas con su texto para publicar y una comparación de mensajes ya armada.</p>
            <ul className="flex flex-wrap gap-2 text-sm">
              {[...porSeccion].map(([s, n]) => {
                const sec = SECCIONES_PIEZA[s as keyof typeof SECCIONES_PIEZA];
                return <li key={s} className="rounded-md border border-borde bg-[#0f131a] px-2 py-1" title={sec.que}>{sec.nombre} · {n}</li>;
              })}
            </ul>
          </>
        )}
        <LineaFalta id="plantilla-falta" faltan={faltan} />
        {faltan.length === 0 && vista.fallos.length > 0 && <Aviso tipo="alerta">{vista.fallos[0]}</Aviso>}
        {error && <Aviso tipo="error">{error}</Aviso>}
        <button className="boton boton-primario px-4" disabled={!listo || creando} aria-describedby={faltan.length ? "plantilla-falta" : undefined} onClick={() => void crear()}>
          {creando ? "Creando…" : "Crear la campaña"}
        </button>
      </Seccion>

      <details className="tarjeta p-4">
        <summary className="cursor-pointer font-semibold">Ajustes (ya vienen listos)</summary>
        <div className="mt-4 space-y-4">
          <div>
            <p className="etiqueta">Plataformas (hasta {MAX_PLATAFORMAS}; ya van las que mejor encajan con su público)</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Plataformas">
              {PERFILES.map((p) => (
                <Chip key={p.ubicacion} activo={plataformas.includes(p.ubicacion)} onClick={() => alternar(p.ubicacion)}>{ubicacion(p.ubicacion)?.nombre}</Chip>
              ))}
            </div>
            <ul className="mt-2 space-y-1 text-sm text-tenue">
              {plataformas.map((u) => <li key={u}><strong className="text-slate-200">{ubicacion(u)?.nombre}:</strong> {PERFILES.find((p) => p.ubicacion === u)?.consejos[0]}</li>)}
            </ul>
          </div>
          <div>
            <p className="etiqueta">Calendario</p>
            <div className="grid gap-2 md:grid-cols-3">
              {CALENDARIOS.map((c) => (
                <button key={c.id} type="button" onClick={() => setCalendarioId(c.id)} aria-pressed={calendarioId === c.id}
                  className={`rounded-lg border p-3 text-left text-sm transition-colors ${calendarioId === c.id ? "border-cyan-600 bg-cyan-950/50" : "border-borde bg-[#0f131a] hover:border-cyan-800"}`}>
                  <span className="block font-semibold">{c.nombre}</span>
                  <span className="mt-1 block text-tenue">{c.que}</span>
                </button>
              ))}
            </div>
          </div>
          <label className="block text-sm">
            <span className="etiqueta">Oferta (opcional)</span>
            <input className="campo" value={oferta} maxLength={600} placeholder="Algo que sea cierto: una demostración sin costo, una prueba…" onChange={(e) => setOferta(e.target.value)} />
          </label>
        </div>
      </details>
    </div>
  );
}
