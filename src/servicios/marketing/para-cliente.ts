/**
 * «Para el cliente»: una página HTML de un solo archivo con la campaña, para mandarla a quien la aprueba
 * (un cliente de Farol, un socio) sin que entre a Geeper. Lleva las ideas con su mensaje y el calendario
 * con el texto que se publicaría, nada interno: ni notas de revisión, ni cuentas, ni ids de proyectos. Pura.
 */
import { ubicacion } from "@/lib/anuncios/catalogo";
import type { DatosCampana } from "@/lib/anuncios/esquema";
import { textoDePublicacion } from "./piloto";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const parrafos = (s: string) => esc(s.trim()).replace(/\n{2,}/g, "</p><p>").replace(/\n/g, "<br>");

const RED: Record<string, string> = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn" };

export function htmlParaCliente(op: { id: string; nombre: string; datos: DatosCampana; generado: Date }): string {
  const { datos: d } = op;
  const b = d.brief;
  const fecha = (dia: string) => new Date(`${dia}T12:00:00Z`).toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const ideas = d.conceptos
    .map((c) => `<article><h3>${esc(c.nombre)}</h3>${c.gancho ? `<p class="gancho">«${esc(c.gancho)}»</p>` : ""}${c.promesa ? `<p>${parrafos(c.promesa)}</p>` : ""}${c.cta ? `<p class="cta">${esc(c.cta)}</p>` : ""}</article>`)
    .join("");
  const filas = [...d.calendario]
    .sort((a, b) => `${a.fecha} ${a.hora}`.localeCompare(`${b.fecha} ${b.hora}`))
    .map((e) => {
      const red = ubicacion(e.ubicacion)?.red ?? "";
      const c = d.conceptos.find((x) => x.id === e.conceptoId);
      const t = textoDePublicacion(d, e, op.id, red);
      return `<tr><td>${esc(fecha(e.fecha))}<br><span class="tenue">${esc(e.hora)}</span></td><td>${esc(RED[red] ?? red)}</td><td><strong>${esc(c?.nombre ?? "")}</strong><p>${parrafos(t.descripcion)}</p></td></tr>`;
    })
    .join("");
  const datosMarca = [b.marca && `<dt>Marca</dt><dd>${esc(b.marca)}</dd>`, b.producto && `<dt>Qué se promociona</dt><dd>${esc(b.producto)}</dd>`, b.audiencia && `<dt>Para quién</dt><dd>${esc(b.audiencia)}</dd>`, b.oferta && `<dt>Oferta</dt><dd>${esc(b.oferta)}</dd>`, b.destino && `<dt>A dónde lleva</dt><dd>${esc(b.destino)}</dd>`]
    .filter(Boolean)
    .join("");
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(op.nombre)} · campaña para revisar</title>
<style>
body{font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1f2933;background:#f7f7f5;margin:0}
main{max-width:860px;margin:0 auto;padding:32px 20px 64px}
h1{font-size:1.8rem;margin:0 0 4px}h2{margin-top:40px;font-size:1.25rem}h3{margin:0 0 6px;font-size:1.05rem}
.tenue{color:#6b7280;font-size:.9rem}dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 16px}dt{color:#6b7280}dd{margin:0}
article{background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:16px;margin:12px 0}.gancho{font-weight:600}.cta{color:#2563eb}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden}
td{vertical-align:top;padding:12px;border-top:1px solid #eef0f2}td:first-child{white-space:nowrap;text-transform:capitalize}td p{margin:6px 0 0;color:#374151;font-size:.95rem}
.aviso{background:#fff7e6;border:1px solid #f5d38a;border-radius:10px;padding:12px 16px}
@media (max-width:640px){td:first-child{white-space:normal}}
</style></head><body><main>
<p class="tenue">Campaña para revisar</p>
<h1>${esc(op.nombre)}</h1>
<p class="tenue">Preparada el ${esc(op.generado.toLocaleDateString("es", { day: "numeric", month: "long", year: "numeric" }))}.</p>
<p class="aviso">Revisa las ideas y el calendario. Si algo no va (un dato, una fecha, una frase), dilo y se cambia antes de publicar. Nada se publica sin tu visto bueno.</p>
${datosMarca ? `<h2>De qué trata</h2><dl>${datosMarca}</dl>` : ""}
<h2>Las ideas (${d.conceptos.length})</h2>${ideas || '<p class="tenue">Todavía no hay ideas.</p>'}
<h2>Qué se publica y cuándo (${d.calendario.length})</h2>${filas ? `<table><tbody>${filas}</tbody></table>` : '<p class="tenue">Todavía no hay fechas.</p>'}
</main></body></html>
`;
}
