"use client";
/**
 * «Clientes posibles»: se elige qué negocios y dónde, y sale una lista con el motivo para escribirles y el mensaje
 * hecho. El mensaje lo manda la persona desde su WhatsApp: Geeper sólo lo abre.
 */
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { ESTADOS, IDS_GIRO, mensajeInicial, numeroCompleto, pareceFijo, type ClientePosible, type EstadoCliente, type Giro } from "@/lib/clientes";
import { Campo } from "./anuncios/ui";
import { Aviso, Cargando, pedir, postJson, useSondeo } from "./comun";
import { usePaginado } from "./ventanas";

interface Datos { clientes: ClientePosible[]; yo: { nombre: string; ofrece: string; ciudad: string } }
const mensajeDe = (e: unknown) => (e instanceof Error ? e.message : String(e));

function Ficha({ c, yo, cambiar, revisarWeb }: { c: ClientePosible; yo: Datos["yo"]; cambiar: (x: Partial<ClientePosible>) => Promise<void>; revisarWeb: (enlace: string) => void }) {
  const t = useTranslations("clientes");
  const [abierta, setAbierta] = useState(false);
  const [texto, setTexto] = useState(c.mensaje ?? mensajeInicial(c, yo));
  const [copiado, setCopiado] = useState(false);
  const id = useId();
  const numero = c.telefono ? numeroCompleto(c.telefono, c.pais) : null;
  const fijo = !!numero && pareceFijo(numero);
  const escrito = () => void cambiar({ mensaje: texto, ...(c.estado === "nuevo" && { estado: "escrito" }) });
  return (
    <li className="space-y-3 p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1 text-sm">
          <h3 className="break-words text-base font-medium">{c.nombre}</h3>
          {c.motivos.length > 0 && <p>{c.motivos.map((m) => t(`motivos.${m}`)).join(" · ")}</p>}
          <p className="break-words text-xs text-tenue">{[c.telefono ?? t("sinTelefono"), c.direccion ?? c.zona].join(" · ")}</p>
        </div>
        <button type="button" className="boton shrink-0 self-start" aria-expanded={abierta} aria-controls={id} onClick={() => setAbierta(!abierta)}>{abierta ? t("cerrar") : t("escribirle")}</button>
      </div>
      {abierta && (
        <div id={id} className="max-w-2xl space-y-3">
          <Campo etiqueta={t("mensaje")} ayuda={t("mensajeAyuda")}><textarea className="campo" rows={5} maxLength={2000} value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={() => { if (texto !== (c.mensaje ?? mensajeInicial(c, yo))) void cambiar({ mensaje: texto }); }} /></Campo>
          <div className="flex flex-wrap gap-2">
            {numero && <a className={`boton ${fijo ? "" : "boton-primario"}`} href={`https://wa.me/${numero}?text=${encodeURIComponent(texto)}`} target="_blank" rel="noreferrer" onClick={escrito}>{t("whatsapp")}</a>}
            <button type="button" className={`boton ${numero ? "" : "boton-primario"}`} onClick={() => void navigator.clipboard.writeText(texto).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1500); }, () => {})}><span aria-live="polite">{copiado ? t("copiado") : t("copiar")}</span></button>
            {numero && <a className={`boton ${fijo ? "boton-primario" : ""}`} href={`tel:+${numero}`}>{t("llamar")}</a>}
            {c.web && !c.motivos.includes("webNoAbre") && <button type="button" className="boton" onClick={() => revisarWeb(c.web!)}>{t("revisarWeb")}</button>}
            <a className="boton" href={`https://www.openstreetmap.org/${c.id}`} target="_blank" rel="noreferrer">{t("mapa")}</a>
          </div>
          <label className="flex items-center gap-2 text-xs text-tenue">
            {t("enQueQuedo")}
            <select className="h-10 rounded-[10px] border border-borde bg-panel px-2 text-base text-texto sm:text-sm" value={c.estado} onChange={(e) => void cambiar({ estado: e.target.value as EstadoCliente })}>
              {ESTADOS.map((x) => <option key={x} value={x}>{t(`estados.${x}`)}</option>)}
            </select>
          </label>
        </div>
      )}
    </li>
  );
}

export function ClientesPosibles({ revisarWeb }: { revisarWeb: (enlace: string) => void }) {
  const t = useTranslations("clientes");
  const { datos, error, recargar } = useSondeo<Datos>("/api/clientes", 60_000);
  const [giro, setGiro] = useState<Giro>("belleza");
  const [escrita, setEscrita] = useState<string | null>(null);
  const [ver, setVer] = useState<EstadoCliente>("nuevo");
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const zona = escrita ?? datos?.yo.ciudad ?? "";
  const clientes = datos?.clientes ?? [];
  const visibles = clientes.filter((c) => c.estado === ver);
  const { pagina, botones } = usePaginado(visibles, [6, 4], ver);

  async function buscar() {
    setBuscando(true);
    setAviso(null);
    try {
      const r = await postJson<{ encontrados: number; sumados: number }>("/api/clientes", { giro, zona });
      setAviso({ tipo: "ok", texto: r.sumados ? t("sumados", { n: r.sumados }) : r.encontrados ? t("yaEstaban") : t("ninguno") });
      setVer("nuevo");
      await recargar();
    } catch (e) {
      setAviso({ tipo: "error", texto: mensajeDe(e) });
    }
    setBuscando(false);
  }

  async function cambiar(id: string, x: Partial<ClientePosible>) {
    try {
      await pedir("/api/clientes", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, ...x }) });
      await recargar();
    } catch (e) {
      setAviso({ tipo: "error", texto: mensajeDe(e) });
    }
  }

  return (
    <div className="space-y-6">
      <form className="tarjeta space-y-4 p-4" onSubmit={(e) => { e.preventDefault(); if (zona.trim().length >= 3 && !buscando) void buscar(); }}>
        <p className="text-sm">{t("texto")}</p>
        <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <Campo etiqueta={t("giro")}><select className="campo" value={giro} onChange={(e) => setGiro(e.target.value as Giro)}>{IDS_GIRO.map((g) => <option key={g} value={g}>{t(`giros.${g}`)}</option>)}</select></Campo>
          <Campo etiqueta={t("zona")}><input className="campo" maxLength={120} placeholder={t("zonaEjemplo")} value={zona} onChange={(e) => setEscrita(e.target.value)} /></Campo>
          <button type="submit" className="boton boton-primario" disabled={buscando || zona.trim().length < 3}>{buscando ? t("buscando") : t("buscar")}</button>
        </div>
        <p className="text-xs text-tenue" role="status">{buscando ? t("tarda") : t("nadaSeEnvia")}</p>
        {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
      </form>

      {!datos && (error ? <Aviso tipo="error">{error}</Aviso> : <Cargando />)}
      {clientes.length > 0 && (
        <section className="space-y-3">
          <div className="max-w-full overflow-x-auto [scrollbar-width:none]">
            <div className="segmentado w-max" role="group" aria-label={t("enQueQuedo")}>
              {ESTADOS.map((x) => <button key={x} type="button" className="segmento" aria-pressed={ver === x} onClick={() => setVer(x)}>{t(`estados.${x}`)} <span className="tabular-nums text-tenue">{clientes.filter((c) => c.estado === x).length}</span></button>)}
            </div>
          </div>
          {!visibles.length && <p className="text-sm text-tenue">{t("vacio")}</p>}
          {!!pagina.length && <ul className="tarjeta divide-y divide-borde">{pagina.map((c) => <Ficha key={c.id} c={c} yo={datos!.yo} cambiar={(x) => cambiar(c.id, x)} revisarWeb={revisarWeb} />)}</ul>}
          {botones}
          <p className="text-xs text-tenue">{t("fuente")} <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a></p>
        </section>
      )}
    </div>
  );
}
