import { collect, discover, readLog, LOG_EVENT } from "@/components/discover/discover";

export function interiores(textos) {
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
}
