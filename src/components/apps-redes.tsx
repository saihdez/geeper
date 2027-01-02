"use client";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { useState } from "react";
import { Aviso, pedir, useSondeo } from "./comun";

interface Campo { clave: string; etiqueta: string; secreto: boolean; tipo?: "texto" | "si-no"; ayuda?: string }
interface App {
  red: string;
  nombre: string;
  configurada: boolean;
  id: string | null;
  redirect: string;
  consola: string;
  campos: Campo[];
  pasos: string[];
  opciones: Record<string, boolean>;
}

const enviarJson = (url: string, metodo: string, cuerpo: unknown) =>
  pedir<{ apps: App[]; importadas?: string[] }>(url, { method: metodo, headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });

function Copiar({ texto }: { texto: string }) {
  const t = useTranslations("ajustes.appsRedes");
  const [hecho, setHecho] = useState(false);
  return (
    <button type="button" className="boton py-0.5 text-xs" onClick={() => void navigator.clipboard.writeText(texto).then(() => { setHecho(true); setTimeout(() => setHecho(false), 1500); })}>
      {hecho ? t("copiado") : t("copiar")}
    </button>
  );
}

function FormApp({ app, alGuardar, alCancelar }: { app: App; alGuardar: (apps: App[]) => void; alCancelar: () => void }) {
  const t = useTranslations("ajustes.appsRedes");
  const fr = useFraseServidor();
  const [datos, setDatos] = useState<Record<string, string | boolean>>(() => ({ ...app.opciones }));
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setGuardando(true);
    try {
      alGuardar((await enviarJson("/api/cuentas/credenciales", "PUT", { red: app.red, datos })).apps);
    } catch (x) {
      setError(x instanceof Error ? x.message : String(x));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form className="mt-3 space-y-3 border-t border-borde pt-3" onSubmit={(e) => void guardar(e)}>
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        {app.pasos.map((p) => <li key={p}>{fr(p)}</li>)}
      </ol>
      <p className="text-sm">
        <a className="underline" href={app.consola} target="_blank" rel="noreferrer">{t("abrirConsola", { nombre: app.nombre })}</a>
      </p>
      <div className="space-y-1">
        <p className="text-xs text-tenue">{t("redirect", { nombre: app.nombre })}</p>
        <div className="flex flex-wrap items-center gap-2">
          <code className="rounded bg-black/30 px-2 py-1 text-xs [overflow-wrap:anywhere]">{app.redirect}</code>
          <Copiar texto={app.redirect} />
        </div>
      </div>
      {app.campos.map((c) =>
        c.tipo === "si-no" ? (
          <label key={c.clave} className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={datos[c.clave] === true} onChange={(e) => setDatos({ ...datos, [c.clave]: e.target.checked })} />
            <span>{fr(c.etiqueta)}{c.ayuda && <span className="block text-xs text-tenue">{fr(c.ayuda)}</span>}</span>
          </label>
        ) : (
          <label key={c.clave} className="block text-sm">
            <span className="mb-1 block">{fr(c.etiqueta)}{app.configurada && c.secreto && <span className="text-xs text-tenue">{t("vuelvePegar")}</span>}</span>
            <input
              className="campo w-full font-mono text-xs"
              type={c.secreto ? "password" : "text"}
              autoComplete="off"
              spellCheck={false}
              required
              maxLength={500}
              value={typeof datos[c.clave] === "string" ? (datos[c.clave] as string) : ""}
              onChange={(e) => setDatos({ ...datos, [c.clave]: e.target.value })}
            />
          </label>
        ),
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className="flex gap-2">
        <button type="submit" className="boton boton-primario" disabled={guardando}>{guardando ? t("guardando") : t("guardar")}</button>
        <button type="button" className="boton" onClick={alCancelar}>{t("cancelar")}</button>
      </div>
    </form>
  );
}

function Equipo({ hayAlguna, alImportar }: { hayAlguna: boolean; alImportar: (apps: App[], importadas: string[]) => void }) {
  const t = useTranslations("ajustes.appsRedes");
  const [modo, setModo] = useState<"exportar" | "importar" | null>(null);
  const [clave, setClave] = useState("");
  const [clave2, setClave2] = useState("");
  const [archivo, setArchivo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const cerrar = () => { setModo(null); setClave(""); setClave2(""); setArchivo(null); setError(null); };

  async function exportar(e: React.FormEvent) {
    e.preventDefault();
    if (clave !== clave2) return setError(t("noCoinciden"));
    setError(null);
    setOcupado(true);
    try {
      const r = await fetch("/api/cuentas/credenciales/exportar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ contrasena: clave }) });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? t("errorHttp", { estado: r.status }));
      const nombre = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? "geeper-redes.geeper-redes";
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await r.blob());
      a.download = nombre;
      a.click();
      URL.revokeObjectURL(a.href);
      cerrar();
    } catch (x) {
      setError(x instanceof Error ? x.message : String(x));
    } finally {
      setOcupado(false);
    }
  }

  async function importar(e: React.FormEvent) {
    e.preventDefault();
    if (!archivo) return setError(t("elegirArchivo"));
    setError(null);
    setOcupado(true);
    try {
      const r = await enviarJson("/api/cuentas/credenciales/importar", "POST", { archivo, contrasena: clave });
      alImportar(r.apps, r.importadas ?? []);
      cerrar();
    } catch (x) {
      setError(x instanceof Error ? x.message : String(x));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <details className="space-y-2">
      <summary className="cursor-pointer text-sm text-tenue">{t("equipo.titulo")}</summary>
      <p className="text-xs text-tenue">
        {t("equipo.ayuda")}
      </p>
      {!modo && (
        <div className="flex flex-wrap gap-2">
          {hayAlguna && <button type="button" className="boton" onClick={() => setModo("exportar")}>{t("equipo.exportar")}</button>}
          <button type="button" className="boton" onClick={() => setModo("importar")}>{t("equipo.importar")}</button>
        </div>
      )}
      {modo === "exportar" && (
        <form className="space-y-2" onSubmit={(e) => void exportar(e)}>
          <label className="block text-sm">{t("equipo.contrasenaMin")}
            <input className="campo mt-1 w-full" type="password" autoComplete="new-password" minLength={10} required value={clave} onChange={(e) => setClave(e.target.value)} />
          </label>
          <label className="block text-sm">{t("equipo.repitela")}
            <input className="campo mt-1 w-full" type="password" autoComplete="new-password" minLength={10} required value={clave2} onChange={(e) => setClave2(e.target.value)} />
          </label>
          {error && <Aviso tipo="error">{error}</Aviso>}
          <div className="flex gap-2">
            <button type="submit" className="boton boton-primario" disabled={ocupado}>{ocupado ? t("equipo.cifrando") : t("equipo.descargar")}</button>
            <button type="button" className="boton" onClick={cerrar}>{t("cancelar")}</button>
          </div>
        </form>
      )}
      {modo === "importar" && (
        <form className="space-y-2" onSubmit={(e) => void importar(e)}>
          <label className="block text-sm">{t("equipo.archivo")}
            <input className="mt-1 block text-sm" type="file" accept=".geeper-redes,application/json" required onChange={(e) => void e.target.files?.[0]?.text().then(setArchivo)} />
          </label>
          <label className="block text-sm">{t("equipo.contrasena")}
            <input className="campo mt-1 w-full" type="password" autoComplete="off" required value={clave} onChange={(e) => setClave(e.target.value)} />
          </label>
          {error && <Aviso tipo="error">{error}</Aviso>}
          <div className="flex gap-2">
            <button type="submit" className="boton boton-primario" disabled={ocupado}>{ocupado ? t("equipo.importando") : t("equipo.importarBoton")}</button>
            <button type="button" className="boton" onClick={cerrar}>{t("cancelar")}</button>
          </div>
        </form>
      )}
    </details>
  );
}

/**
 * «Apps de las redes»: las credenciales de OAuth de YouTube, TikTok y Meta, cargadas desde la UI (se
 * guardan en redes.json, privado). Se hace una vez; después, cada persona sólo pulsa «Conectar».
 */
export function AppsRedes({ alCambiar, abrir = null, incluidas = [] }: { alCambiar: () => void; abrir?: string | null; /** Las redes que ya se conectan con la app de Geeper: no les falta nada. */ incluidas?: string[] }) {
  const t = useTranslations("ajustes.appsRedes");
  const { datos, error, recargar } = useSondeo<{ apps: App[] }>("/api/cuentas/credenciales", 60_000);
  const [abierta, setAbierta] = useState<string | null>(abrir);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; t: string } | null>(null);
  const [apps, setApps] = useState<App[] | null>(null);
  const lista = apps ?? datos?.apps ?? null;

  const listo = (nuevas: App[], texto: string) => {
    setApps(nuevas);
    setAbierta(null);
    setMsg({ tipo: "ok", t: texto });
    void recargar();
    alCambiar();
  };

  async function quitar(a: App) {
    if (!confirm(t("confirmarQuitar", { nombre: a.nombre }))) return;
    try {
      listo((await pedir<{ apps: App[] }>(`/api/cuentas/credenciales?red=${a.red}`, { method: "DELETE" })).apps, t("quitadas", { nombre: a.nombre }));
    } catch (x) {
      setMsg({ tipo: "error", t: x instanceof Error ? x.message : String(x) });
    }
  }

  if (!lista) return error ? <Aviso tipo="error">{error}</Aviso> : null;
  const faltan = lista.filter((a) => !a.configurada && !incluidas.includes(a.red)).length;
  return (
    <section className="tarjeta space-y-3 p-4" aria-labelledby="apps-redes">
      <div>
        <h2 id="apps-redes" className="font-medium">{t("titulo")}</h2>
        <p className="text-sm text-tenue">
          {t("intro")}
          {faltan > 0 && t("faltan", { n: faltan })}
        </p>
      </div>
      {msg && <Aviso tipo={msg.tipo}>{msg.t}</Aviso>}
      <ul className="divide-y divide-borde border-y border-borde">
        {lista.map((a) => (
          <li key={a.red} className="py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{a.nombre}</span>
              <span className="text-xs text-tenue">{a.configurada ? t("cargada", { id: a.id ?? "" }) : incluidas.includes(a.red) ? t("usaGeeper") : t("faltaApp")}</span>
              <div className="ml-auto flex gap-2">
                {a.configurada && <button type="button" className="boton py-0.5 text-xs" onClick={() => void quitar(a)}>{t("quitar")}</button>}
                <button type="button" className={`boton py-0.5 text-xs ${a.configurada || incluidas.includes(a.red) ? "" : "boton-primario"}`} aria-expanded={abierta === a.red} onClick={() => setAbierta(abierta === a.red ? null : a.red)}>
                  {abierta === a.red ? t("cerrar") : a.configurada ? t("cambiar") : incluidas.includes(a.red) ? t("usarPropia") : t("configurar")}
                </button>
              </div>
            </div>
            {abierta === a.red && <FormApp app={a} alGuardar={(n) => listo(n, t("seGuardo", { nombre: a.nombre }))} alCancelar={() => setAbierta(null)} />}
          </li>
        ))}
      </ul>
      <Equipo hayAlguna={lista.some((a) => a.configurada)} alImportar={(n, redes) => listo(n, redes.length ? t("seImportaron", { lista: redes.join(", ") }) : t("sinCredenciales"))} />
    </section>
  );
}
