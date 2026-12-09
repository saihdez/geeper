"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { PRODUCTOS_DIMERSO, type ProductoDimerso } from "@/lib/anuncios/esquema";
import { ubicacion } from "@/lib/anuncios/catalogo";
import { construirCampana, lunesDesde, MAX_PLATAFORMAS } from "@/lib/paquetes/aplicar";
import { CALENDARIOS } from "@/lib/paquetes/calendarios";
import { PERFILES, PRODUCTOS } from "@/lib/paquetes/catalogo";
import { CLIENTES } from "@/lib/paquetes/clientes";
import { SECCIONES_PIEZA } from "@/lib/paquetes/secciones";
import { Aviso, postJson } from "../comun";
import { Chip, hoy, Seccion } from "./ui";

export function PlantillasCampana() {
  const router = useRouter();
  const [producto, setProducto] = useState<ProductoDimerso>("booka");
  const [modo, setModo] = useState<"propia" | "cliente">("propia");
  const clientes = CLIENTES.filter((c) => c.producto === producto);
  const [clienteId, setClienteId] = useState<string>("");
  const [negocio, setNegocio] = useState("");
  const [plataformas, setPlataformas] = useState<string[]>(["tiktok-infeed", "instagram-reels"]);
  const [calendarioId, setCalendarioId] = useState(CALENDARIOS[0]?.id ?? "");
  const [inicio, setInicio] = useState(lunesDesde(hoy()));
  const [destino, setDestino] = useState("");
  const [creando, setCreando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cliente = clientes.find((c) => c.id === clienteId) ?? clientes[0];
  const pedido = { producto, modo, clienteId: cliente?.id, negocio: negocio.trim() || undefined, plataformas, calendarioId, inicio, destino: destino.trim() };

  const vista = useMemo(() => {
    try {
      return { plan: construirCampana(pedido), fallo: null as string | null };
    } catch (e) {
      const zod = e as { issues?: { message: string }[] };
      return { plan: null, fallo: zod.issues?.[0]?.message ?? (e instanceof Error ? e.message : String(e)) };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [producto, modo, cliente?.id, negocio, plataformas, calendarioId, inicio, destino]);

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

  return (
    <div className="space-y-5">
      <div>
        <Link href="/anuncios" className="text-sm text-tenue hover:text-white">← Anuncios</Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Campaña desde una plantilla</h1>
        <p className="mt-1 max-w-2xl text-sm text-tenue">
          Elige el producto y dónde publicar: Geeper arma las ideas con su guion, las piezas de cada sección y el calendario con el orden de publicación.
          No genera ni sube nada: tú revisas y empiezas cuando quieras.
        </p>
      </div>

      <Seccion titulo="1. ¿De qué producto?">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Producto">
          {(Object.keys(PRODUCTOS_DIMERSO) as ProductoDimerso[]).map((p) => (
            <Chip key={p} activo={producto === p} onClick={() => { setProducto(p); setClienteId(""); }}>{PRODUCTOS_DIMERSO[p]}</Chip>
          ))}
        </div>
        <p className="text-sm text-tenue">{PRODUCTOS[producto].que}</p>
      </Seccion>

      <Seccion titulo="2. ¿Para quién es?">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Para quién">
          <Chip activo={modo === "propia"} onClick={() => setModo("propia")}>Para vender {PRODUCTOS[producto].nombre}</Chip>
          <Chip activo={modo === "cliente"} onClick={() => setModo("cliente")}>Para un cliente que usa {PRODUCTOS[producto].nombre}</Chip>
        </div>
        {modo === "cliente" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="etiqueta">Tipo de negocio</span>
              <select className="campo" value={cliente?.id ?? ""} onChange={(e) => setClienteId(e.target.value)}>
                {clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </label>
            <label className="block text-sm">
              <span className="etiqueta">Nombre del negocio</span>
              <input className="campo" value={negocio} maxLength={80} placeholder="Salón Luna" onChange={(e) => setNegocio(e.target.value)} />
            </label>
            <label className="block text-sm sm:col-span-2">
              <span className="etiqueta">Enlace donde la gente reserva o escribe (opcional)</span>
              <input className="campo" value={destino} inputMode="url" placeholder="https://" onChange={(e) => setDestino(e.target.value)} />
            </label>
          </div>
        )}
        {modo === "cliente" && cliente && <p className="text-sm text-tenue">{cliente.que} Le habla a: {cliente.audiencia}</p>}
      </Seccion>

      <Seccion titulo="3. ¿Dónde se publica?" descripcion={`Hasta ${MAX_PLATAFORMAS}. Cada plataforma recibe el mensaje adaptado a su estilo.`}>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Plataformas">
          {PERFILES.map((p) => (
            <Chip key={p.ubicacion} activo={plataformas.includes(p.ubicacion)} onClick={() => alternar(p.ubicacion)}>
              {ubicacion(p.ubicacion)?.nombre}
            </Chip>
          ))}
        </div>
        <ul className="space-y-1 text-sm text-tenue">
          {plataformas.map((u) => {
            const pf = PERFILES.find((p) => p.ubicacion === u);
            return pf ? <li key={u}><strong className="text-slate-200">{ubicacion(u)?.nombre}:</strong> {pf.consejos[0]}</li> : null;
          })}
        </ul>
      </Seccion>

      <Seccion titulo="4. ¿En qué orden y desde cuándo?">
        <div className="grid gap-2 md:grid-cols-3">
          {CALENDARIOS.map((c) => (
            <button
              key={c.id} type="button" onClick={() => setCalendarioId(c.id)} aria-pressed={calendarioId === c.id}
              className={`rounded-lg border p-3 text-left text-sm transition-colors ${calendarioId === c.id ? "border-cyan-600 bg-cyan-950/50" : "border-borde bg-[#0f131a] hover:border-cyan-800"}`}
            >
              <span className="block font-semibold">{c.nombre}</span>
              <span className="mt-1 block text-tenue">{c.que}</span>
              <span className="mt-1 block text-xs text-tenue">{c.casillas.length} casillas en {c.semanas} semanas</span>
            </button>
          ))}
        </div>
        <label className="block max-w-xs text-sm">
          <span className="etiqueta">Empieza el lunes</span>
          <input type="date" className="campo" value={inicio} onChange={(e) => e.target.value && setInicio(e.target.value)} />
          {inicio !== lunesDesde(inicio) && <span className="mt-1 block text-xs text-tenue">Ese día no es lunes: empezará el {lunesDesde(inicio)}.</span>}
        </label>
      </Seccion>

      <Seccion titulo="Qué se va a crear">
        {vista.fallo && <Aviso tipo="alerta">{vista.fallo}</Aviso>}
        {vista.plan && (
          <>
            <p className="text-sm">
              <strong>{vista.plan.nombre}</strong>: {vista.plan.datos.conceptos.length} ideas y {vista.plan.datos.calendario.length} fechas de publicación.
            </p>
            <ul className="flex flex-wrap gap-2 text-sm">
              {[...porSeccion].map(([s, n]) => {
                const sec = SECCIONES_PIEZA[s as keyof typeof SECCIONES_PIEZA];
                return <li key={s} className="rounded-md border border-borde bg-[#0f131a] px-2 py-1" title={sec.que}>{sec.nombre} · {n}</li>;
              })}
            </ul>
            <p className="text-xs text-tenue">Las afirmaciones del producto quedan sin aprobar: la revisión te pedirá la prueba de cada una antes de publicar.</p>
          </>
        )}
        {error && <Aviso tipo="error">{error}</Aviso>}
        <button className="boton boton-primario px-4" disabled={!vista.plan || creando} onClick={() => void crear()}>
          {creando ? "Creando…" : "Crear la campaña"}
        </button>
      </Seccion>
    </div>
  );
}
