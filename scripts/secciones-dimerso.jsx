import { useLayoutEffect, useRef } from "react";
import DivePlan from "@/components/other-pages/services/DivePlan";
import OceanHero from "@/components/other-pages/ocean/OceanHero";
import es from "@/data/es/services-page.json";
import en from "@/data/en/services-page.json";
import marEs from "@/data/es/ocean.json";
import marEn from "@/data/en/ocean.json";

// El segundo capítulo comparte el lienzo de la portada. Conservar sus nodos
// editados, sus destinos locales y sus controles al montar la escena.
function Capitulo({ nodo }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    ref.current.append(nodo);
  }, [nodo]);
  return <div style={{ display: "contents" }} ref={ref} />;
}

function Plano({ contenido }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    for (const a of ref.current.querySelectorAll('a[href^="#"]')) {
      const id = "gw-" + a.hash.slice(1);
      if (document.getElementById(id)) a.hash = id;
    }
  }, []);
  return <div ref={ref} style={{ display: "contents" }}><DivePlan {...contenido} /></div>;
}

export function secciones(idioma, montar) {
  const servicios = document.getElementById("gw-services-title")?.closest("section");
  if (servicios) montar(<Plano contenido={idioma === "en" ? en : es} />, servicios);
  const inicio = document.getElementById("gw-ocean-title")?.closest("section");
  const capitulo = inicio?.nextElementSibling;
  if (globalThis.GeeperOcean && capitulo?.querySelector("#gw-ocean-why-title") && !capitulo.nextElementSibling) {
    const contenido = idioma === "en" ? marEn : marEs;
    montar(<OceanHero content={contenido.opener}><Capitulo nodo={capitulo} /></OceanHero>, inicio.parentElement);
  }
}
