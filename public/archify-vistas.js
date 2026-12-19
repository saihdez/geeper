// Se ejecuta dentro del HTML aislado de Archify. Solo lee el Atlas ya publicado.
(() => {
  const source = document.getElementById("bauify-atlas-data");
  const header = document.querySelector("header.header");
  const original = document.querySelector("main.container");
  const embedded = window.parent !== window && new URLSearchParams(location.search).get("geeper") === "1";
  let active;
  const notify = () => window.parent.postMessage({ tipo: "archify:vista", vista: active }, "*");
  if (embedded) conectarConGeeper();
  if (!source || !header || !original) return;
  const { files, modules, edges } = JSON.parse(source.textContent);
  if (!files?.length || !modules?.length || !Array.isArray(edges)) return;
  const en = new URLSearchParams(location.search).get("lang") === "en";
  const t = (es, english) => en ? english : es;
  const names = { completo: t("Mapa completo", "Full map"), arquitectura: t("Arquitectura", "Architecture"), network: "Network", runtime: "Runtime Architecture", modelo3d: t("Modelo 3D","3D model") };
  const repo = header.querySelector("h1")?.textContent.split(" · ")[0] || "Repo";
  const { groups, nodes } = buildGraph(files, modules, edges);
  const degree = i => nodes[i].imports.length + nodes[i].used.length;
  const byDegree = (a,b) => degree(b) - degree(a) || nodes[a].path.localeCompare(nodes[b].path);
  const ranked = nodes.map(n => n.id).sort(byDegree);
  // Comenzar en un archivo con conexiones en ambas direcciones y pocos vecinos
  // permite leer la primera vista sin tener que pasar de página.
  let current = ranked.find(id => {
    const { used, imports } = nodes[id];
    return used.length && imports.length && Math.max(used.length, imports.length) <= 7;
  }) ?? ranked[0];
  const el = (tag, cls, text) => {
    const item = document.createElement(tag);
    if (cls) item.className = cls;
    if (text !== undefined) item.textContent = text;
    return item;
  };
  const button = (text, action, cls) => {
    const b = el("button", cls, text);
    b.type = "button";
    b.onclick = action;
    return b;
  };
  // Los estilos de cada versión del visor quedan fuera de estos dos componentes.
  const tabs = el("nav");
  const host = el("section");
  const controls = tabs.attachShadow({mode:"open"});
  const panel = host.attachShadow({mode:"open"});
  const common = `
    :host{--line:var(--panel-border,#243047);--muted:var(--text-muted,#98a8be);--blue:var(--geeper-blue,#78b7ff);--green:var(--geeper-green,#51d4b5);
      color:var(--text);font:14px/1.45 system-ui,sans-serif}
    :host-context([data-theme=light]){--blue:var(--geeper-blue,#145fad);--green:var(--geeper-green,#04765e)}
    *{box-sizing:border-box}
    button,input,select{color:inherit;font:inherit;background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:8px 12px;min-width:0}
    button,select{cursor:pointer;background:var(--geeper-control,var(--bg))}button:hover,button[aria-pressed=true]{background:color-mix(in srgb,var(--blue) 12%,var(--bg));border-color:var(--blue);color:var(--blue)}
    :focus-visible{outline:2px solid var(--blue);outline-offset:2px}
    small{display:block;color:var(--muted);font-size:12px;font-weight:400}
  `;
  controls.append(el("style","",common+`
    :host{display:flex;gap:4px;font-size:13px;flex-wrap:wrap}
    button{padding:6px 11px;font-weight:550;border-color:transparent}
    @media(max-width:740px){:host{order:3;flex-basis:100%}button{flex:auto;padding:6px}}
  `));
  panel.append(el("style","",common+`
    :host{display:block;padding:${embedded ? "0" : "0 16px 20px"}}
    .surface{border-radius:14px;border:1px solid var(--line);background:var(--panel);overflow:hidden}
    .top,.bar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:14px 20px;border-bottom:1px solid var(--line)}
    .top strong{font-size:16px}.top small{margin-right:auto}
    .bar input{width: min(320px,100%)}.bar select{flex:1;max-width:100%;min-width:min(260px,100%)}
    .canvas{position:relative;padding:26px;background:radial-gradient(circle,var(--line) .8px,transparent 1px) 0 0/18px 18px;min-height:58vh}
    .runtime{display:flex;gap:32px;overflow:auto;align-items:flex-start;padding:18px 0}
    .lane{flex:1 0 180px;min-width:0;display:grid;gap:10px;max-width:250px}
    .step{position:relative;text-align:left;overflow-wrap:anywhere;border-color:var(--blue);background:var(--bg);font-weight:600}
    .step small{margin-top:5px}
    .lane:not(:last-child) .branch{border-color:var(--green);color:var(--green)}
    .lane:not(:last-child) .branch:after{content:"⟶";position:absolute;left:calc(100% + 5px);top:18px;font-size:21px}
    .root,.focus{background:var(--bg);border:1px solid var(--blue);border-radius:12px;padding:16px;text-align:center;overflow-wrap:anywhere}
    .root{width:fit-content;min-width:210px;margin:auto;position:relative}
    .tree{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(330px,100%),1fr));gap:38px 22px;position:relative;margin:36px auto 0;max-width:1580px}
    .root:after,.module:before{content:"";position:absolute;background:var(--blue)}
    .root:after{height:18px;top:100%;left:50%;width:1px}
    .tree svg{overflow:visible;display:block}
    .module{position:relative;border:1px solid var(--line);border-radius:12px;align-self:start;background:var(--bg);min-width:0}
    .module:before{top:-20px;height:20px;left:50%;width:1px}
    .module summary{padding:16px;cursor:pointer;overflow-wrap:anywhere;color:var(--blue);font-weight:650}
    .module small{margin-top:5px}.detail{padding:0 14px 14px}
    .links{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:10px}
    .links button{font-size:12px;padding:4px 8px;overflow-wrap:anywhere}
    .files{max-height:44vh;overflow:auto;border-top:1px solid var(--line);padding:8px 3px}
    .files button{display:flex;justify-content:space-between;gap:8px;width:100%;border-color:transparent}
    .files span{white-space:nowrap;color:var(--muted)}
    .flow{display:grid;grid-template-columns:32% 22% 32%;justify-content:space-between;align-items:center;min-height:57vh;position:relative}
    .side,.focus{z-index:1;min-width:0}.side{display:grid;gap:8px}
    .side strong,.links small{color:var(--green)}.side:last-child strong{color:var(--blue)}
    .node{text-align:left;font:13px/1.45 ui-monospace,monospace;overflow-wrap:anywhere}
    .node small{font:12px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
    .focus b{font-size:16px}.focus small{margin-top:6px}
    svg{position:absolute;inset:0;pointer-events:none;width:100%;height:100%}
    @media(max-width:740px){.canvas{padding:16px 10px}.flow{grid-template-columns:100%;gap:20px}.focus{grid-row:1}.side{gap:5px}svg{display:none}.bar,.top{padding:12px}.bar input{width:100%}}
  `));
  const surface = el("div","surface");
  panel.append(surface);
  const fileName = id => nodes[id].path.split("/").pop();
  const totalFiles = n => n + t(" archivos"," files");
  function architecture(canvas) {
    const root = el("div","root");
    root.append(el("strong","",repo), el("small","",totalFiles(files.length)+" · "+edges.length+t(" dependencias"," dependencies")));
    const tree = el("div","tree");
    const branches = document.createElementNS("http://www.w3.org/2000/svg","svg");
    branches.setAttribute("aria-hidden","true");
    tree.append(branches);
    const cards = new Map();
    function reveal(group) {
      const card = cards.get(group);
      card.open = true;
      card.querySelector("summary").focus();
      card.scrollIntoView({block:"center"});
    }
    for (const group of [...groups].sort((a,b) => b.files.length-a.files.length)) {
      const card = el("details","module");
      cards.set(group,card);
      card.dataset.module = group.name;
      const title = el("summary","",group.name);
      title.append(el("small","",totalFiles(group.files.length)+" · "+group.loc.toLocaleString()+t(" líneas"," lines")),
        el("small","",group.internal+t(" enlaces internos"," internal links")+" · "+group.used.size+t(" entrantes"," incoming")+" · "+group.imports.size+t(" salientes"," outgoing")));
      card.append(title);
      const fill = () => {
        if (!card.open || card.childElementCount>1) return;
        const detail = el("div","detail");
        for (const [label, related] of [[t("Lo usan","Used by"),group.used],[t("Importa","Imports"),group.imports]]) {
          if (!related.size) continue;
          const line = el("div","links");
          line.append(el("small","",label));
          for (const other of related) line.append(button(other.name,()=>reveal(other)));
          detail.append(line);
        }
        const list = el("div","files");
        for (const id of group.files.sort(byDegree)) {
          const item = button(nodes[id].path,()=>openFile(id),"node");
          item.append(el("span","",degree(id)+" →"));
          list.append(item);
        }
        detail.append(list);
        card.append(detail);
      };
      card.ontoggle = fill;
      card.open = groups.length<=4;
      fill();
      tree.append(card);
    }
    canvas.append(root,tree);
    // Cada fila nace del repositorio. Ninguna línea une dos módulos vecinos.
    observer = new ResizeObserver(() => {
      const rows = new Map();
      for (const card of cards.values()) {
        const x = card.offsetLeft + card.offsetWidth/2;
        const y = card.offsetTop-18;
        rows.set(y,Math.max(rows.get(y) || tree.clientWidth/2,x));
      }
      const last = Math.max(...rows.keys());
      const path = document.createElementNS("http://www.w3.org/2000/svg","path");
      path.setAttribute("d", "M-6 -18 V"+last+" "+Array.from(rows, ([y,x]) => "M-6 "+y+" H"+x).join(" "));
      path.setAttribute("stroke","var(--blue)");
      path.setAttribute("fill","none");
      branches.replaceChildren(path);
    });
    observer.observe(tree);
    for (const card of cards.values()) observer.observe(card);
  }

  // Las flechas siguen el sentido del import. Se recalculan al cambiar el ancho o paginar.
  function connect(flow, svg, center) {
    const box = flow.getBoundingClientRect();
    if (!box.width || getComputedStyle(svg).display==="none") return;
    svg.replaceChildren();
    const pos = (item,right) => {
      const r=item.getBoundingClientRect();
      return [r[right?"right":"left"]-box.left,r.top+r.height/2-box.top];
    };
    for (const item of flow.querySelectorAll(".node")) {
      const incoming = item.parentElement===flow.querySelector(".side");
      const [x,y] = pos(incoming?item:center,true);
      const [end,last] = pos(incoming?center:item,false);
      const middle=(end+x)/2;
      const path=document.createElementNS("http://www.w3.org/2000/svg","path");
      path.setAttribute("d",`M${x} ${y} C${middle} ${y},${middle} ${last},${end} ${last} m-6 -3 l6 3 -6 3`);
      path.setAttribute("fill","none");
      path.setAttribute("stroke",incoming?"var(--green)":"var(--blue)");
      path.setAttribute("stroke-width","1.5");
      path.setAttribute("opacity",".75");
      svg.append(path);
    }
  }
  let observer;
  function network(canvas) {
    const bar=el("div","bar");
    const search=el("input");
    search.type="search";
    search.placeholder=t("Buscar archivo o carpeta","Search files or folders");
    search.setAttribute("aria-label",search.placeholder);
    const select=el("select");
    select.setAttribute("aria-label",t("Archivo central","Selected file"));
    const count=el("small");
    count.setAttribute("aria-live","polite");
    function options() {
      const q=search.value.trim().toLowerCase();
      const ids=ranked.filter(id=>nodes[id].path.toLowerCase().includes(q));
      count.textContent=totalFiles(ids.length);
      select.disabled=!ids.length;
      select.replaceChildren(...ids.map(id=>new Option(nodes[id].path,String(id))));
      if(ids.includes(current)) select.value=String(current);
      else if(ids.length) select.selectedIndex=-1;
    }
    options();
    search.oninput=options;
    search.onkeydown=e=>{
      if(e.key==="Enter" && select.options.length) openFile(Number(select.options[0].value));
    };
    select.onchange=()=>openFile(Number(select.value));
    bar.append(search,select,count);
    surface.insertBefore(bar,canvas);

    const flow=el("div","flow");
    const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
    svg.setAttribute("aria-hidden","true");
    const center=el("div","focus");
    const node=nodes[current];
    center.append(el("b","",fileName(current)),el("small","",node.path),el("small","",files[current][2]+t(" líneas"," lines")));
    function side(title,ids) {
      const column=el("div","side");
      const sorted=[...ids].sort(byDegree);
      function show(start) {
        column.replaceChildren(el("strong","",title+" · "+ids.length));
        if (!ids.length) column.append(el("small","",t("Sin conexiones internas","No internal connections")));
        for (const id of sorted.slice(start,start+9)) {
          const item=button(fileName(id),()=>openFile(id),"node");
          item.append(el("small","",nodes[id].path));
          column.append(item);
        }
        if (ids.length>9) {
          const pages=el("div","links");
          if (start) pages.append(button(t("Anterior","Previous"),()=>show(start-9)));
          pages.append(el("small","",`${start+1}–${Math.min(start+9,ids.length)} / ${ids.length}`));
          if(start+9<ids.length) pages.append(button(t("Siguiente","Next"),()=>show(start+9)));
          column.append(pages);
          if(flow.isConnected) connect(flow,svg,center);
        }
      }
      show(0);
      return column;
    }
    flow.append(svg,side(t("Lo importan","Imported by"),node.used),center,side(t("Importa","Imports"),node.imports));
    canvas.append(flow);
    observer=new ResizeObserver(()=>connect(flow,svg,center));
    observer.observe(flow);
    for(const child of flow.querySelectorAll(".side,.focus")) observer.observe(child);
  }
  function openFile(id) {
    current=id;
    change("network");
    if (embedded) window.scrollTo(0,0);
    else header.scrollIntoView({block:"start"});
  }
  // El análisis independiente de Archify trae los datos, pero omite el visor 3D.
  const scriptUrl = document.currentScript?.src;
  let model;
  let loading;
  function asset(file) {
    return new Promise((resolve, reject) => {
      const assets = new URL("archify/", scriptUrl ?? location.href);
      const css = file.endsWith(".css");
      const item = document.createElement(css ? "link" : "script");
      if (css) { item.rel = "stylesheet"; item.href = new URL(file, assets); }
      else item.src = new URL(file, assets);
      item.onload = resolve;
      item.onerror = reject;
      document.head.append(item);
    });
  }
  async function showModel() {
    if (!model) {
      model = el("section");
      model.id = "geeper-atlas3d";
      model.style.height = embedded ? "100dvh" : "82dvh";
      model.style.minHeight = "440px";
      host.after(model);
      // El Atlas independiente no tiene el selector nativo de vistas.
      model.addEventListener("click", event => {
        if (event.target.closest("[data-go-atlas],[data-go-finding],.a3d-evidence")) change("completo");
      }, true);
    }
    model.hidden = false;
    if (window.__archifyAtlas3d?.view) {
      window.__archifyAtlas3d.view.refresh?.();
      return;
    }
    model.textContent = t("Preparando el modelo 3D…","Preparing 3D model…");
    try {
      loading ??= Promise.all([
        asset("atlas3d.css"),
        window.THREE || asset("three.min.js"),
        window.__archifyAtlas3d || asset("atlas3d.js"),
      ]);
      await loading;
      if (active !== "modelo3d") return;
      const view = window.__archifyAtlas3d.mount(model);
      if (view?.failed) {
        model.replaceChildren(el("p","",t("Activa WebGL para ver el modelo 3D.","Enable WebGL to see the 3D model.")),
          button(names.completo,()=>change("completo")));
      }
    } catch {
      loading = null;
      model.replaceChildren(el("p","",t("No se pudo abrir el modelo 3D.","Could not open the 3D model.")),
        button(t("Reintentar","Retry"),showModel),button(names.completo,()=>change("completo")));
    }
  }

  // Vista previa de las rutas de importación. El diagrama verificado se genera aparte.
  function runtime(canvas) {
    const entradas = nodes.filter(n=>!n.used.length && n.imports.length);
    const preferida = /(?:^|\/)(?:main|server|servidor|app|index|__main__|worker)\.[^.]+$/i;
    entradas.sort((a,b)=>Number(preferida.test(b.path))-Number(preferida.test(a.path)) || byDegree(a.id,b.id));
    const opciones = entradas.length ? entradas : ranked.map(i=>nodes[i]);
    const select = el("select");
    select.setAttribute("aria-label",t("Archivo inicial","Starting file"));
    for (const n of opciones) select.add(new Option(n.path,String(n.id)));
    const bar = el("div","bar");
    bar.append(el("strong","",t("Punto de partida","Start from")),select);
    surface.insertBefore(bar,canvas);
    const trail = el("div","links");
    const flow = el("div","runtime");
    canvas.append(trail,flow);
    let path = [];
    function draw(id) {
      path.push(id);
      trail.replaceChildren();
      flow.replaceChildren();
      path.forEach((i,k)=>trail.append(button(fileName(i),()=>{
        path.length=k;
        draw(i);
      })));
      const seen = new Set([id]);
      let layer = [id];
      for (let depth=0; depth<5 && layer.length; depth++) {
        const col = el("div","lane");
        col.append(el("small","",depth===0?t("Origen","Source"):t("Importa","Imports")));
        for (const i of layer) {
          const n = nodes[i];
          const card = button(fileName(i),()=>depth ? draw(i) : openFile(i),"step");
          card.append(el("small","",n.path));
          col.append(card);
        }
        flow.append(col);
        // Cada columna sale únicamente del primer archivo resaltado de la anterior.
        const next = [...new Set(nodes[layer[0]].imports)].filter(i=>!seen.has(i)).sort(byDegree);
        if(next.length) col.children[1].classList.add("branch");
        layer=next;
        if(layer.length) seen.add(layer[0]);
      }
    }
    select.onchange=()=>{path=[];draw(Number(select.value));};
    draw(Number(select.value));
  }
  function change(view, report = true) {
    active = view;
    if (embedded && report) notify();
    observer?.disconnect();
    surface.replaceChildren();
    for(const tab of controls.querySelectorAll("button")) tab.setAttribute("aria-pressed",String(tab.dataset.view===view));
    if(model) model.hidden = true;
    const full=view==="completo";
    original.style.display=full?"":"none";
    host.style.display=full || view==="modelo3d"?"none":"block";
    if(view==="modelo3d") { void showModel(); return; }
    if(full) { window.dispatchEvent(new Event("resize")); return; }
    const top=el("div","top");
    const canvas=el("div","canvas");
    top.append(el("strong","",names[view]),el("small","",view==="runtime"
      ? t("Vista previa de importaciones, sin ejecutar el código. Sigue la ruta verde o elige otra rama.","Import preview without running code. Follow the green path or choose another branch.")
      : view==="arquitectura"
      ? t("Abre un módulo y selecciona un archivo para ver su red.","Expand a module and select a file to explore its network.")
      : t("Las flechas apuntan al archivo importado. Selecciona un archivo para centrarlo.","Arrows point to the imported file. Select a file to center it.")));
    if(view==="network") top.append(button(t("Ver módulo","View module"),()=>{
      change("arquitectura");
      const card=[...surface.querySelectorAll("details")].find(c=>c.dataset.module===nodes[current].group.name);
      if(card){card.open=true;card.scrollIntoView({block:"center"});}
    }));
    surface.append(top,canvas);
    if(view==="arquitectura") architecture(canvas);
    else if(view==="runtime") runtime(canvas);
    else network(canvas);
  }
  for(const [key,name] of Object.entries(names)) {
    const tab=button(name,()=>change(key));
    tab.dataset.view=key;
    controls.append(tab);
  }
  tabs.setAttribute("aria-label",t("Vistas del mapa","Map views"));
  header.insertBefore(tabs,header.lastElementChild);
  original.after(host);
  const initial=location.hash.slice(1);
  change(Object.hasOwn(names,initial)?initial:"completo");
  // Dentro de Geeper: estilos del visor, y el tema, los colores y la pestaña que manda la página.
  function conectarConGeeper() {
    // No se concede allow-same-origin al documento de Archify. El padre solo
    // envía el tema y la pestaña, sin credenciales ni contenido del proyecto.
    const root = document.documentElement;
    const style = document.createElement("style");
    style.textContent = `
      #btn-theme, html[data-analysis-mode=standalone] header.header {display:none!important}
      body, button, input, select, #bauify-atlas, .analysis-reader-shell {
        font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text",system-ui,"Segoe UI",sans-serif!important;
      }
      html[data-analysis-mode=standalone] main.container {padding:0;gap:12px;height:100dvh;min-height:0}
      html[data-analysis-mode=standalone] #bauify-atlas, .analysis-reader-shell {border-radius:14px;box-shadow:none}
      button, html[data-analysis-mode=standalone] #bauify-atlas .atlas-controls button {
        border-radius:10px;background:var(--geeper-control,var(--panel));color:var(--text);border-color:transparent
      }
      html[data-analysis-mode=standalone] #bauify-atlas .atlas-tabs {
        background:rgb(118 118 128 / .24);border-radius:10px;padding:2px;margin:8px 16px;
        align-self:flex-start;border:none;gap:2px
      }
      html[data-analysis-mode=standalone] #bauify-atlas .atlas-tab {
        border:0;border-radius:8px;padding:6px 14px;color:var(--text);font:500 13px/1.45 system-ui,sans-serif
      }
      html[data-analysis-mode=standalone] #bauify-atlas .atlas-tab[aria-selected=true] {
        background:var(--geeper-segment);box-shadow:0 1px 3px rgb(0 0 0 / .3)
      }
      button:focus-visible {outline:2px solid var(--backend-stroke)}
      @media(max-width:1000px){
        html[data-analysis-mode=standalone] main.container{height:auto;display:flex;flex-direction:column}
        .analysis-stage{order:-1;height:100dvh;min-height:440px}
        .analysis-reader-shell{margin:0}
      }
    `;
    document.head.append(style);
    const palette = { fondo:"bg", panel:"panel", borde:"panel-border", texto:"text", tenue:"text-muted",
      acento:"backend-stroke", enlace:"geeper-blue", verde:"geeper-green", elevado:"geeper-control", segmento:"geeper-segment" };
    window.addEventListener("message", event => alMensaje(event, root, palette));
  }
  function alMensaje(event, root, palette) {
    if (event.source !== window.parent) return;
    const msg = event.data;
    if (msg?.tipo === "geeper:iniciar") return notify();
    if (msg?.tipo !== "geeper:visor") return;
    for (const [key, css] of Object.entries(palette)) {
      const value = msg.colores?.[key];
      if (typeof value === "string" && CSS.supports("color",value)) root.style.setProperty("--"+css,value);
    }
    const theme = msg.tema === "light" ? "light" : "dark";
    if (root.dataset.theme !== theme) {
      document.getElementById("btn-theme")?.click();
      root.dataset.theme = theme;
    }
    if (source && active && active !== msg.vista && Object.hasOwn(names,msg.vista)) change(msg.vista, false);
    window.dispatchEvent(new Event("resize"));
  }
  // Módulos y archivos con sus imports en ambos sentidos; los imports dentro del mismo módulo sólo se cuentan.
  function buildGraph(files, modules, edges) {
    const groups = modules.map(m => ({ name: m.path || m.label || m.id, files: [], imports: new Set(), used: new Set(), internal: 0, loc: 0 }));
    const nodes = files.map(([path, module, loc], id) => {
      const group = groups[module];
      group.loc += loc;
      group.files.push(id);
      return { id, path, group, imports: [], used: [] };
    });
    for (const [from, to] of edges) {
      const a = nodes[from], b = nodes[to];
      if (!a || !b) continue;
      a.imports.push(to);
      b.used.push(from);
      if (a.group === b.group) a.group.internal++;
      else {
        a.group.imports.add(b.group);
        b.group.used.add(a.group);
      }
    }
    return { groups, nodes };
  }
})();
