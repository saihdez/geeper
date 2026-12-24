// La réplica conserva el destino local de cada enlace. Recuperamos los estados
// interactivos que se pierden al medir una página con el puntero fuera.
export function accionesDimerso(idioma) {
  cabecera();
  const portada = document.querySelector('[data-gw-dive="hero"]');
  for (const enlace of document.querySelectorAll('a[href^="https://wa.me/"]')) {
    const diagnostico = enlace.previousElementSibling;
    if (!diagnostico?.matches("a[href]") ||
        !diagnostico.querySelector(":scope > span:first-child > img") ||
        !diagnostico.matches(":has(> span:nth-child(2):last-child)")) continue;
    diagnostico.dataset.gwBoya = "";
    enlace.dataset.gwChat = portada?.contains(enlace) ? "portada" : "cierre";
  }
  if (!portada) return;
  for (const flecha of portada.querySelectorAll("nav a > span:last-child")) {
    if (flecha.textContent === "↗" || flecha.textContent === "→") flecha.dataset.gwFlecha = flecha.textContent;
  }

  // Las copias anteriores ya incluyen el aro y el punto después del botón.
  const boton = portada.querySelector('[data-gw-dive="diveButton"]');
  const aro = boton?.nextElementSibling;
  const punto = aro?.nextElementSibling;
  const etiqueta = aro?.querySelector(":scope > span:only-child");
  if (!etiqueta || !punto?.matches("div:empty")) return;
  const activo = matchMedia("(pointer:fine) and (prefers-reduced-motion:no-preference)");
  let x = -100, y = -100, rx = x, ry = y, frame = 0;
  function seguir() {
    rx += (x - rx) * .2;
    ry += (y - ry) * .2;
    aro.style.transform = `translate3d(${rx}px,${ry}px,0)`;
    frame = Math.abs(x - rx) + Math.abs(y - ry) > .3 ? requestAnimationFrame(seguir) : 0;
  }
  function mover(e) {
    if (!activo.matches || e.pointerType !== "mouse") return;
    x = e.clientX;
    y = e.clientY;
    punto.style.transform = `translate3d(${x}px,${y}px,0)`;
    if (!frame) frame = requestAnimationFrame(seguir);
    const modo = e.target.closest("a,button");
    portada.dataset.gwPuntero = modo?.querySelector('[data-gw-flecha="↗"]') ? "visita" : modo ? "enlace" : "normal";
  }
  function salir() {
    delete portada.dataset.gwPuntero;
    cancelAnimationFrame(frame);
    frame = 0;
  }
  aro.dataset.gwAro = "";
  punto.dataset.gwPunto = "";
  const visita = idioma === "en" ? "Visit" : "Visitar";
  etiqueta.textContent = visita;
  portada.addEventListener("gw-marca", e => {
    portada.toggleAttribute("data-gw-sumergir", e.detail);
    etiqueta.textContent = e.detail ? boton.textContent : visita;
  });
  aro.setAttribute("aria-hidden", "true");
  portada.addEventListener("pointermove", mover, { passive: true });
  portada.addEventListener("pointerleave", salir);
  activo.addEventListener("change", salir);
}

export const estilosAcciones = `
  #gw-header[data-gw-flota] > div:first-child {
    width:calc(100% - 2 * var(--page-gutter) + 32px);padding-inline:16px 8px;
    margin-top:8px;height:calc(100% - 16px);border-color:rgba(214,226,255,.12);
    background:rgba(5,11,28,.78);box-shadow:0 10px 30px rgba(5,11,28,.08);
    backdrop-filter:blur(16px) saturate(1.2)
  }
  /* El estilo de respaldo de la captura fija transform:none!important. */
  @media(prefers-reduced-motion:no-preference) {
    #gw-header {transition:transform .35s cubic-bezier(.2,.8,.2,1)}
  }
  #gw-header[data-gw-oculta]:not(:focus-within,:has([aria-expanded=true])) {transform:translateY(-100%)!important}
  #gw-header nav a:is(:hover,:focus-visible) {color:#edf0f6}
  a[data-gw-boya] > span:last-child, a[data-gw-chat] {
    text-decoration:underline 1px rgba(255,138,61,.7);text-underline-offset:.4em;
  }
  a[data-gw-boya]:is(:hover,:focus-visible) > span:last-child {text-decoration-color:#ff8a3d}
  a[data-gw-boya]:is(:hover,:focus-visible) > span:first-child > img {transform:translateY(-3px)}
  a[data-gw-chat="portada"] {text-decoration-color:color-mix(in srgb,currentColor 35%,transparent)}
  a[data-gw-chat="cierre"] {text-decoration-color:rgba(160,205,255,.35)}
  a[data-gw-chat]:is(:hover,:focus-visible) {color:#edf0f6;text-decoration-color:currentColor}
  [data-gw-dive="hero"] nav > :is(a,button):is(:hover,:focus-visible) {
    background:rgba(238,242,250,.17);color:#edf0f6
  }
  a:hover > [data-gw-flecha="↗"] {transform:translate(2px,-2px)}
  a:hover > [data-gw-flecha="→"] {transform:translateX(3px)}
  @media(prefers-reduced-motion:reduce){
    a[data-gw-boya] :is(span,img),a[data-gw-chat],[data-gw-flecha]{transition:none}
  }
  @media(pointer:fine) and (prefers-reduced-motion:no-preference){
    [data-gw-puntero], [data-gw-puntero] * {cursor:none!important}
    [data-gw-puntero] [data-gw-aro],[data-gw-puntero] [data-gw-punto]{opacity:1}
    [data-gw-puntero="enlace"] [data-gw-aro] {
      width:64px;height:64px;margin:-32px 0 0 -32px;background:rgba(238,242,250,.1);border-color:rgba(238,242,250,.3)
    }
    :is([data-gw-puntero="visita"],[data-gw-puntero][data-gw-sumergir]) [data-gw-aro] {
      width:78px;height:78px;margin:-39px 0 0 -39px;background:#edf0f6;border-color:#edf0f6
    }
    :is([data-gw-puntero="visita"],[data-gw-puntero][data-gw-sumergir]) [data-gw-aro] span {opacity:1}
    :is([data-gw-puntero="visita"],[data-gw-puntero][data-gw-sumergir]) [data-gw-punto] {opacity:0}
  }
`;

function cabecera() {
  const header = document.querySelector("header#gw-header");
  if (!header) return;
  // La captura puede coincidir con la salida de la cabecera tras medir el pie.
  // Su visibilidad pasa a depender del desplazamiento de esta página.
  header.style.transform = "none";
  header.style.translate = "none";
  header.style.opacity = "1";
  const nav = header.querySelector("nav ul");
  const indicador = nav?.querySelector(":scope > li:first-child:empty");
  const enlaces = Array.from(nav?.querySelectorAll("a") ?? []);
  const actual = enlaces.find(a => a.getAttribute("href") === (new URLSearchParams(location.search).get("pagina") || location.pathname.split("/").pop())) ??
    enlaces.find(a => a.querySelector("span:empty")) ??
    (document.querySelector("#gw-arma") ? enlaces.find(a => /^(precios|pricing)$/i.test(a.textContent.trim())) : null);
  function indicar(a) {
    if (!indicador) return;
    indicador.style.opacity = a ? "1" : "0";
    if (a) {
      indicador.style.width = a.offsetWidth + "px";
      indicador.style.left = a.offsetLeft + "px";
    }
  }
  for (const a of enlaces) {
    a.addEventListener("pointerenter", () => indicar(a));
    a.addEventListener("focus", () => indicar(a));
  }
  nav?.addEventListener("pointerleave", () => indicar(actual));
  nav?.addEventListener("focusout", () => indicar(actual));
  if (nav) new ResizeObserver(() => indicar(actual)).observe(nav);
  let anterior = scrollY;
  function cambiar() {
    header.toggleAttribute("data-gw-flota", scrollY > 8);
    if (Math.abs(scrollY - anterior) < 6) return;
    header.toggleAttribute("data-gw-oculta", scrollY > 320 && scrollY > anterior);
    anterior = scrollY;
  }
  cambiar();
  addEventListener("scroll", cambiar, { passive: true });
}
