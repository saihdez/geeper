import PageGuide from "@/components/common/guide/PageGuide";
import Submersible from "@/components/other-pages/services/Submersible";
import Reveal from "@/components/other-pages/services/Reveal";
import Descent from "@/components/other-pages/services/Descent";
import Kit from "@/components/other-pages/services/Kit";
import Ascent from "@/components/other-pages/services/Ascent";
import SafetyStop from "@/components/other-pages/services/SafetyStop";
import Debrief from "@/components/other-pages/services/Debrief";
import { Points } from "@/components/other-pages/applied/Sections";
import DivePlan from "@/components/other-pages/services/DivePlan";
import OceanHero from "@/components/other-pages/ocean/OceanHero";
import es from "@/data/es/services-page.json";
import en from "@/data/en/services-page.json";
import marEs from "@/data/es/ocean.json";
import marEn from "@/data/en/ocean.json";

import Why from "@/components/other-pages/ocean/Why";
import OceanMotion from "@/components/other-pages/ocean/OceanMotion";
import FieldGuide from "@/components/other-pages/ocean/FieldGuide";
import SeaMap from "@/components/other-pages/ocean/SeaMap";
import { People, Help, Close } from "@/components/other-pages/ocean/OceanChapters";
import AboutOpener from "@/components/other-pages/about/AboutOpener";
import AboutMotion from "@/components/other-pages/about/AboutMotion";
import { Founder, Immersion, Together, Principles, Stay, Place } from "@/components/other-pages/about/AboutChapters";
import nosotrosEs from "@/data/es/about.json";
import nosotrosEn from "@/data/en/about.json";
import { localizar } from "./enlaces-dimerso";
import { asociar } from "./fotos-dimerso";

function servicios(idioma, montar) {
  const grupo = document.getElementById("gw-services-title")?.closest("section")?.parentElement;
  const cierre = grupo?.querySelector("#gw-talk");
  if (!cierre || !grupo.querySelector("#gw-debrief")) return;
  const c = idioma === "en" ? en : es;
  const prefix = "/" + idioma;
  const enlaces = grupo.querySelectorAll('a[href^="pagina-"],a[href^="?pagina=pagina-"]');
  for (const link of c.start.links) {
    localizar(link.href.slice(1), Array.from(enlaces).find(a => a.textContent.includes(link.label)));
  }
  localizar("cases", grupo.querySelector("#gw-both-sides a[href*='pagina-']"));
  localizar(c.closing.ctaHref.slice(1), cierre.querySelector("a[href*='pagina-']"));
  asociar("/img/evidence/hortiluma/panorama-tienda.webp", cierre.querySelector("figure img"));
  // La captura anterior dejó un vídeo de todo el lienzo fijo encima de la página.
  // Retirarlo sólo si tenemos la escena verificada que lo sustituye.
  const captura = grupo.nextElementSibling;
  if (globalThis.GeeperSub && captura?.matches("video[data-gw-fondo]")) {
    captura.pause();
    captura.remove();
  }
  montar(<><Reveal>
    <DivePlan intro={c.intro} plan={c.plan} situations={c.situations} />
    <Descent content={c.situations} materials={c.materials.materials} localePrefix={prefix} />
    <Kit content={c.materials} situations={c.situations.items} />
    <Ascent content={c.after} />
    <Points id="start" content={c.start} localePrefix={prefix} />
    <SafetyStop content={c.closing} localePrefix={prefix} />
    <Debrief content={c.faq} />
  </Reveal>{globalThis.GeeperSub && <Submersible />}</>, grupo);
}

export function secciones(idioma, montar) {
  servicios(idioma, montar);
  const fundador = document.querySelector("#gw-about-founder")?.closest("section")?.parentElement;
  const portada = fundador?.previousElementSibling;
  if (portada?.querySelector("#gw-about-title") && fundador.querySelector("#gw-about-place")) {
    const a = idioma === "en" ? nosotrosEn : nosotrosEs;
    asociar(a.stay.photo.src, fundador.querySelector("#gw-about-stay").closest("section").querySelector("figure img"));
    const anterior = portada.previousElementSibling;
    if (globalThis.GeeperFauna && anterior?.querySelector("model-viewer,video,canvas,img")) anterior.remove();
    portada.remove();
    montar(<>
      {globalThis.GeeperFauna && <PageGuide creature="turtle" />}
      <AboutOpener content={a.opener} />
      <AboutMotion>
        <Founder content={a.founder} />
        <Immersion content={a.immersion} />
        <Together content={a.together} />
        <Principles content={a.principles} />
        <Stay content={a.stay} />
        <Place content={a.place} />
      </AboutMotion>
    </>, fundador);
  }
  const mar = document.getElementById("gw-ocean-title")?.closest("section")?.parentElement?.parentElement;
  const fin = mar?.querySelector("#gw-ocean-close-title")?.closest("section");
  if (globalThis.GeeperOcean && fin && mar.lastElementChild === fin && mar.querySelector("#gw-ocean-why-title")) {
    const o = idioma === "en" ? marEn : marEs;
    const fotos = mar.querySelector("#gw-ocean-sea-title").closest("section").querySelectorAll("img");
    ["region", "sea", "land"].forEach((parte, i) => asociar("/img/ocean/cr-" + parte + ".webp", fotos[i]));
    const [inicio, contacto] = fin.querySelectorAll("a");
    localizar("/" + idioma, inicio);
    localizar("contact", contacto);
    montar(<OceanMotion>
      <OceanHero content={o.opener}><Why content={o.why} /></OceanHero>
      <FieldGuide content={o.guide} />
      <SeaMap content={o.sea} />
      <People content={o.people} />
      <Help content={o.help} />
      <Close content={o.close} localePrefix={"/" + idioma} />
    </OceanMotion>, mar);
  }
}
