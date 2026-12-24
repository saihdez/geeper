import { collect, discover, readLog, LOG_EVENT } from "@/components/discover/discover";

export function interiores(textos, idioma) {
  const main = document.querySelector("main#gw-mxd-page-content");
  if (!main) return;
  const guia = main.querySelector("#gw-ocean-guide-title");
  const entrada = main.querySelector("#gw-about-title, #gw-ocean-title")?.closest("section");
  const bajar = entrada && Array.from(entrada.querySelectorAll("button")).find(b => /^(Sumérgete|Dive)/i.test(b.textContent.trim()));
  bajar?.addEventListener("click", () => entrada.nextElementSibling?.scrollIntoView());
  if (guia) {
    for (const boton of entrada?.querySelectorAll("ul button") ?? []) {
      const id = Object.keys(textos.discover.species).find(k => textos.discover.species[k].name === boton.textContent.trim());
      if (id) boton.addEventListener("click", () => {
        discover(id);
        document.getElementById("gw-plate-" + id)?.scrollIntoView({ block: "center" });
      });
    }
  }
  for (const boton of main.querySelectorAll("button[aria-label]")) {
    const id = Object.keys(textos.discover.debris).find(k => boton.ariaLabel ===
      textos.discover.pickUp.replace("{item}", textos.discover.debris[k].name.toLowerCase()));
    if (!id) continue;
    const actualizar = () => {
      if (readLog("debris").includes(id)) boton.remove();
    };
    actualizar();
    addEventListener(LOG_EVENT, actualizar);
    boton.addEventListener("click", e => { e.stopPropagation(); collect(id); });
  }
  const correo = main.querySelector('a[href^="mailto:"]');
  const copiar = Array.from(main.querySelectorAll("button")).find(b => /^(Copiar|Copy)$/.test(b.textContent.trim()));
  if (correo && copiar) copiar.addEventListener("click", async () => {
    const original = copiar.textContent;
    try {
      await navigator.clipboard.writeText(correo.getAttribute("href").slice(7).split("?")[0]);
      copiar.textContent = idioma === "es" ? "Copiado" : "Copied";
      setTimeout(() => { copiar.textContent = original; }, 2000);
    } catch {
      const rango = document.createRange();
      rango.selectNodeContents(correo);
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(rango);
    }
  });
  const contacto = main.querySelector("#gw-dimerso-contact-form");
  if (contacto) borrador(contacto, idioma);
}

// El ZIP funciona sin el servidor de Dimerso. El visitante puede revisar y
// copiar su consulta sin que la réplica la guarde ni la envíe.
function borrador(contenedor, idioma) {
  const [temas, campos, acciones] = contenedor.children;
  const etiquetas = campos?.querySelectorAll("label");
  const boton = acciones?.querySelector("button");
  if (etiquetas?.length !== 5 || !boton) return;
  const opciones = ["orders", "customers", "invoicing", "custom", "ai", "unsure"];
  let tema = contenedor.dataset.gwIntent;
  let plan = "";
  try {
    if (tema === "ai") tema = sessionStorage.getItem("dimerso:ai-pick") || tema;
    if (tema === "plan") {
      plan = sessionStorage.getItem("dimerso:plan") || "";
      sessionStorage.removeItem("dimerso:plan");
    }
  } catch { /* La vista previa puede tener el almacenamiento bloqueado. */ }
  const seleccionar = t => {
    tema = t;
    temas.querySelectorAll("label").forEach((opcion, i) => {
      opcion.setAttribute("aria-pressed", String(opciones[i] === t));
      opcion.style.outline = opciones[i] === t ? "2px solid currentColor" : "";
    });
  };
  temas.querySelectorAll("label").forEach((opcion, i) => {
    opcion.tabIndex = 0;
    opcion.setAttribute("role", "button");
    opcion.onclick = () => seleccionar(tema === opciones[i] ? "" : opciones[i]);
    opcion.onkeydown = e => {
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); opcion.click(); }
    };
  });
  seleccionar(tema);
  const mensaje = document.createElement("textarea");
  mensaje.rows = 6;
  mensaje.maxLength = 5000;
  mensaje.value = plan.slice(0, 5000);
  mensaje.id = "gw-consulta";
  mensaje.style.cssText = "display:block;width:100%;font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:8px;padding:12px";
  // En la copia estática basta el mensaje; no se solicitan datos personales.
  const ultima = etiquetas[4];
  for (const etiqueta of etiquetas) etiqueta.parentElement.style.display = "none";
  ultima.parentElement.style.display = "block";
  ultima.htmlFor = mensaje.id;
  ultima.nextElementSibling.replaceWith(mensaje);
  const es = idioma === "es";
  const nota = acciones.querySelector("p");
  if (nota) nota.textContent = es ? "Borrador local. Copia tu consulta para compartirla." : "Local draft. Copy your inquiry to share it.";
  boton.textContent = es ? "Copiar consulta" : "Copy inquiry";
  boton.onclick = async () => {
    const opcion = temas.querySelector('[aria-pressed="true"]')?.textContent;
    try {
      await navigator.clipboard.writeText([opcion, mensaje.value].filter(Boolean).join("\n"));
      boton.textContent = es ? "Copiado" : "Copied";
    } catch { mensaje.select(); }
  };
}
