import WhaleStage from "@/components/other-pages/ai/WhaleStage";
import Surfacing from "@/components/common/Surfacing";
import { asociar } from "./fotos-dimerso";
import { localizar } from "./enlaces-dimerso";
import { useLayoutEffect, useRef } from "react";

import Reading from "@/components/other-pages/ai/Reading";
import DayPicker from "@/components/other-pages/ai/DayPicker";
import { Hero, Story, Models, Fears } from "@/components/other-pages/ai/AiStory";
import { Opening, Gap, Check, Does, Capabilities, Start, Name } from "@/components/other-pages/delfin/DelfinStory";
import ai from "@/components/other-pages/ai/AiPage.module.css";
import iaEs from "@/data/es/ai.json";
import iaEn from "@/data/en/ai.json";
import delfinEs from "@/data/es/delfin.json";
import delfinEn from "@/data/en/delfin.json";
import Logbook from "@/components/other-pages/cases/Logbook";
import casosEs from "@/data/es/cases.json";
import casosEn from "@/data/en/cases.json";

function internos(nodo) {
  return nodo.querySelectorAll('a[href^="pagina-"],a[href^="?pagina=pagina-"]');
}

export function lectura(idioma, montar) {
  const prefix = "/" + idioma;
  const ia = document.querySelector("#gw-ai-how")?.parentElement;
  if (ia?.querySelector("#gw-ai-day") && ia.querySelector("#gw-ai-fears")) {
    const a = idioma === "en" ? iaEn : iaEs;
    const fotos = ia.querySelectorAll("#gw-ai-how figure img");
    [a.whale, a.business, a.delfin].forEach((capitulo, i) => asociar(capitulo.photo.src, fotos[i]));
    const logos = ia.querySelector("#gw-ai-models")?.closest("section").querySelectorAll("li img");
    const providers = a.models.providers.map((p, i) => ({ ...p, logo: logos?.[i]?.getAttribute("src") || null }));
    localizar("delfin", internos(ia)[0]);
    const anterior = ia.previousElementSibling;
    if (globalThis.GeeperFauna && anterior?.querySelector("model-viewer,video,canvas,img")) anterior.remove();
    montar(<>
      {globalThis.GeeperFauna && <WhaleStage storyId="gw-ai-how" caption={a.hero.caption} />}
      <Reading className={ai.page}>
        <Hero content={a.hero} />
        <Story id="gw-ai-how" content={a} localePrefix={prefix} />
        <Models content={{...a.models, providers}} />
        <DayPicker content={a.day} localePrefix={prefix} />
        <Fears id="gw-ai-fears" content={a.fears} />
      </Reading>
    </>, ia);
  }

  const delfin = document.querySelector("#gw-delfin-chat")?.closest("section")?.parentElement;
  if (delfin?.querySelector("#gw-delfin-faq")) {
    const d = idioma === "en" ? delfinEn : delfinEs;
    const links = internos(delfin);
    d.data.links.forEach((link, i) => localizar(link.href.slice(1), links[i]));
    asociar(d.name.photo.src, delfin.querySelector("#gw-delfin-name")?.closest("section").querySelector("img"));
    montar(<Reading className={ai.page}>
      <Opening hero={d.hero} chat={d.chat} credit={d.name.photo.credit} />
      <Gap /><Check content={d.check} lang={idioma} />
      <Gap /><Does content={d.does} chat={d.chat} />
      <Gap /><Capabilities content={d.map} />
      <Gap /><Start setup={d.setup} data={d.data} localePrefix={prefix} />
      <Gap /><Name content={d.name} />
      <Fears id="gw-delfin-faq" content={d.faq} />
    </Reading>, delfin);
  }

  const libro = document.querySelector("#gw-logbook-title")?.closest("section")?.parentElement;
  const fin = libro?.querySelector("#gw-next-entry");
  if (fin) {
    const c = idioma === "en" ? casosEn : casosEs;
    const fotos = new Map(Array.from(libro.querySelectorAll("img[alt]"), img => [img.alt, img]));
    const tomas = c.cases.flatMap(caso => [...caso.window.items, ...(caso.prints || [])]);
    if (!tomas.every(t => fotos.has(t.alt))) return;
    for (const t of tomas) asociar(t.src, fotos.get(t.alt));
    asociar("/img/evidence/hortiluma/hero-campo.webp", fin.querySelector("figure img"));
    localizar(c.close.href.slice(1), internos(fin)[0]);
    montar(<Logbook content={c} email={fin.querySelector('a[href^="mailto:"]')?.textContent} localePrefix={prefix} />, libro);
  }
}

// Conserva el contenido adicional de los avisos legales y sus destinos locales.
function Anexo({ nodo }) {
  const ref = useRef(null);
  useLayoutEffect(() => { ref.current.append(nodo); }, [nodo]);
  return <div ref={ref} style={{ display: "contents" }} />;
}

export function cierres(textos, montar) {
  for (const seccion of document.querySelectorAll("main section[id]")) {
    const correo = seccion.querySelector('a[href^="mailto:"]');
    const interior = seccion.children[1];
    if (!correo || !interior) continue;
    const [copia, encuentro, acciones, extra] = interior.children;
    const ficha = encuentro?.lastElementChild;
    const boton = acciones?.querySelector("a");
    if (!ficha?.contains(correo) || !boton || !copia.querySelector("h2") || !acciones.querySelector('a[href^="https://wa.me/"]')) continue;
    const [etiqueta, nota, firma] = ficha.querySelectorAll("p");
    const [ceja, titulo, cuerpo] = copia.children;
    if (!etiqueta || !nota || !cuerpo) continue;
    const foto = encuentro.querySelector("figure img");
    const pie = encuentro.querySelector("figcaption span")?.textContent;
    const tipo = Object.keys(textos.photos).find(k => textos.photos[k].caption === pie);
    if (foto && !tipo) continue;
    const archivo = { counter: "tienda-interior", floor: "panorama-tienda", fields: "hero-campo" };
    if (tipo) asociar("/img/evidence/hortiluma/" + archivo[tipo] + ".webp", foto);
    const href = "cierre-" + seccion.id;
    localizar(href, boton);
    const contenido = {
      eyebrow: ceja.textContent, title: titulo.textContent,
      body: Array.from(cuerpo.childNodes, n => n.nodeName === "STRONG" ? "**" + n.textContent + "**" : n.textContent).join(""),
      cta: { href, label: boton.textContent }, emailLabel: correo.previousElementSibling?.textContent,
      slate: { label: etiqueta.textContent, note: nota.textContent, sign: firma?.textContent },
    };
    const depth = seccion.dataset.rail ? { rail: seccion.dataset.rail, m: Number(seccion.dataset.m || 0) } : undefined;
    montar(<Surfacing content={contenido} id={seccion.id} photo={tipo} depth={depth} email={correo.textContent}>
      {extra && <Anexo nodo={extra} />}
    </Surfacing>, seccion);
  }
}
