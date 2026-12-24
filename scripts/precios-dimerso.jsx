import Configurator from "@/components/other-pages/pricing/Configurator";
import Offers from "@/components/other-pages/pricing/Offers";
import agua from "@/components/common/PageDive.module.css";
import es from "@/data/es/precios.json";
import en from "@/data/en/precios.json";

import { localizar } from "./enlaces-dimerso";
import DayPicker from "@/components/other-pages/ai/DayPicker";
import iaEs from "@/data/es/ai.json";
import iaEn from "@/data/en/ai.json";

export function dia(idioma, montar) {
  const anterior = document.querySelector("#gw-ai-day")?.closest("section");
  if (!anterior) return;
  localizar("delfin", Array.from(document.querySelectorAll("main a")).find(a => /delf[ií]n/i.test(a.textContent)));
  montar(<DayPicker content={(idioma === "en" ? iaEn : iaEs).day} localePrefix={"/" + idioma} />, anterior);
}

export function precios(idioma, montar) {
  const anterior = document.querySelector("section#gw-arma");
  const catalogo = document.querySelector("#gw-offers-title")?.closest("section");
  if (!anterior || !catalogo) return;
  const interno = seccion => seccion.querySelector('a[href^="pagina-"],a[href^="?pagina=pagina-"],a[href="index.html"],a[href="?pagina=index.html"]');
  localizar("contact?intent=plan", interno(anterior));
  localizar("contact", interno(catalogo));
  const content = idioma === "en" ? en : es;
  montar(<Configurator content={content} locale={idioma} />, anterior);
  montar(<Offers content={content} locale={idioma} localePrefix={"/" + idioma} />, catalogo);
  // El componente original usa #arma y #tu-plan. Mantener también los enlaces
  // de las réplicas anteriores que apuntaban a #gw-arma y #gw-tu-plan.
  for (const a of document.querySelectorAll('a[href="#gw-arma"],a[href="#gw-tu-plan"]')) {
    a.setAttribute("href", a.hash.replace("#gw-", "#"));
  }
  if (location.hash === "#gw-arma" || location.hash === "#arma") {
    requestAnimationFrame(() => document.getElementById("arma")?.scrollIntoView());
  }
}

export function fondoInterior() {
  const fondo = document.querySelector("main#gw-mxd-page-content > div:first-child > div:first-child");
  if (!fondo || !fondo.matches(":has(> span:nth-child(5):last-child)") ||
      !fondo.querySelector(":scope > span:nth-child(3) > i + i") ||
      !fondo.querySelector(":scope > span:last-child > i + i")) return;
  fondo.parentElement.style.isolation = "isolate";
  fondo.className = agua.water;
  for (const [i, clase] of ["deep", "shallow", "caustics", "rays", "snow"].entries()) {
    fondo.children[i].className = agua[clase];
    for (const hijo of fondo.children[i].children) hijo.removeAttribute("class");
  }
  let max, frame;
  const mover = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const progreso = Math.max(0, Math.min(1, scrollY / max));
      fondo.style.setProperty("--dive", progreso.toFixed(3));
      fondo.toggleAttribute("data-deep", progreso > .56);
    });
  };
  const medir = () => {
    max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    mover();
  };
  new ResizeObserver(medir).observe(document.body);
  addEventListener("resize", medir);
  addEventListener("scroll", mover, { passive: true });
  medir();
}
