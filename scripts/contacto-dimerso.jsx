import { useState } from "react";
import ContactStage from "@/components/other-pages/contact/ContactStage";
import EmailLine from "@/components/other-pages/contact/EmailLine";
import SjoClock from "@/components/other-pages/contact/SjoClock";
import Icon from "@/components/common/Icon";
import estilo from "@/components/other-pages/contact/Contact.module.css";
import p from "@/components/other-pages/contact/ContactForm.module.css";
import { CONTACT_EMAIL, FAROL_URL, WHATSAPP_DISPLAY, whatsappHref } from "@/data/site";
import es from "@/data/es/contact.json";
import en from "@/data/en/contact.json";
import Link, { localizar } from "./enlaces-dimerso";

// El formulario se queda en el navegador. No se incluye la ruta de envío del original.
function Pizarra({ texto, ingles, tema, plan }) {
  const f = texto.form;
  const [estado, avisar] = useState("");
  const [copia, mostrar] = useState("");
  const opcional = <span className={p.optional}>{f.optional}</span>;
  const copiar = async e => {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    const lineas = [f.topics[datos.get("topic")]];
    for (const campo of ["name", "email", "company", "phone", "message"]) {
      const valor = datos.get(campo)?.trim();
      if (valor) lineas.push(f[campo] + ": " + valor);
    }
    const consulta = lineas.filter(Boolean).join("\n");
    try {
      await navigator.clipboard.writeText(consulta);
      avisar(ingles ? "Copied" : "Consulta copiada");
    } catch {
      mostrar(consulta);
      avisar(ingles ? "Select and copy the text below." : "Selecciona y copia el texto de abajo.");
    }
  };
  return <div className={p.slate} data-slate="">
    <span className={p.anchor} data-line-anchor="" aria-hidden="true" />
    <span className={p.eyelet} aria-hidden="true" />
    <div className={p.head}>
      <p className={p.headMeta}>{texto.slate.label}</p>
      <h2 id="gw-contact-form-title" className={p.title}>{texto.formTitle}</h2>
    </div>
    <form className={p.form} autoComplete="off" onSubmit={copiar} onChange={() => { avisar(""); mostrar(""); }}>
      <fieldset className={p.topics}>
        <legend className={p.label}>{f.topicLegend} {opcional}</legend>
        <div className={p.chips}>{Object.entries(f.topics).map(([id, label]) =>
          <label key={id} className={p.chip}><input name="topic" type="radio" value={id} defaultChecked={tema === id} /><span>{label}</span></label>
        )}</div>
      </fieldset>
      <div className={p.grid}>
        {["name","email","company","phone"].map(campo => <div key={campo} className={p.field}>
          <label className={p.label} htmlFor={"gw-" + campo}>{f[campo]} {["company","phone"].includes(campo) && opcional}</label>
          <div className={p.line}>
            <input id={"gw-" + campo} name={campo} className={p.input} type={campo === "email" ? "email" : campo === "phone" ? "tel" : "text"} />
            <span className={p.ink} aria-hidden="true" />
          </div>
        </div>)}
        <div className={p.field + " " + p.full}>
          <label className={p.label} htmlFor="gw-consulta">{f.message}</label>
          <div className={p.line}>
            <textarea className={p.input + " " + p.textarea} id="gw-consulta" name="message" defaultValue={plan} rows={3} required maxLength={5000} />
            <span className={p.ink} aria-hidden="true" />
          </div>
          <p className={p.hint}>{f.messageHint}</p>
        </div>
      </div>
      <div className={p.actions}>
        <button type="submit" className={p.submit}>{ingles ? "Copy inquiry" : "Copiar consulta"} <span className={p.submitArrow}>↗</span></button>
        <p className={p.privacy} role="status">{estado || (ingles ? "Local draft. Nothing is sent." : "Borrador local. No se envían datos.")} <Link href="privacy">{f.privacyLink}</Link></p>
      </div>
      {copia && <textarea readOnly value={copia} onFocus={e => e.target.select()} rows={5} aria-label={ingles ? "Draft" : "Borrador"} />}
    </form>
  </div>;
}

export function contacto(idioma, montar) {
  const form = document.getElementById("gw-dimerso-contact-form");
  const anterior = document.querySelector("#gw-contact-title")?.closest("section");
  if (!form || !anterior?.contains(form)) return;
  const c = idioma === "en" ? en : es;
  const { close } = c;
  localizar("privacy", form.querySelector('a[href*="pagina-"]'));
  let tema = form.dataset.gwIntent;
  let plan = "";
  try {
    if (tema === "ai") tema = sessionStorage.getItem("dimerso:ai-pick") || tema;
    if (tema === "plan") {
      plan = (sessionStorage.getItem("dimerso:plan") || "").slice(0, 5000);
      sessionStorage.removeItem("dimerso:plan");
    }
  } catch { /* En una vista aislada puede no haber almacenamiento. */ }
  montar(<ContactStage labelledBy="gw-contact-title" sky={c.sky}>
    <div className={estilo.layout}>
      <div className={estilo.intro}>
        <p className={estilo.eyebrow}><span className={estilo.node} />{c.label}</p>
        <h1 id="gw-contact-title" className={estilo.title}>{c.title}</h1>
        <p className={estilo.lead}>{c.subtitle}</p>
        <div className={estilo.whatsappLine}>
          <p className={estilo.emailLabel}>{c.whatsapp.label}</p>
          <a className={estilo.whatsapp} href={whatsappHref(idioma)} target="_blank" rel="noopener noreferrer">
            <Icon name="whatsapp" /><span>{c.whatsapp.cta}</span><span className={estilo.whatsappNumber}>{WHATSAPP_DISPLAY}</span>
          </a>
        </div>
        <EmailLine email={CONTACT_EMAIL} label={c.emailLabel} copy={c.copy} copied={c.copied} />
        <section className={estilo.next}>
          <h2 id="gw-contact-next-title" className={estilo.emailLabel}>{c.next.title}</h2>
          <ol className={estilo.steps}>{c.next.steps.map(s => <li key={s}>{s}</li>)}</ol>
          <p className={estilo.hours}>{c.next.hours}</p>
        </section>
      </div>
      <div id="gw-write" className={estilo.write}><Pizarra texto={c} ingles={idioma === "en"} tema={tema} plan={plan} /></div>
      <div className={estilo.where} role="group" aria-label={close.title}>
        <div className={estilo.whereItem}>
          <a className={estilo.place} href={close.mapUrl} target="_blank" rel="noopener noreferrer">{close.place}<span>↗</span></a>
          <p className={estilo.coords}>{close.coordinates}</p>
          <SjoClock label={close.clock} className={estilo.clock} />
        </div>
        <ul className={estilo.products} aria-label={close.productsLabel}>
          <li><span className={estilo.productName}>{close.farol.name}</span><span className={estilo.statusLive}>{close.farol.status}</span>
            <a className={estilo.link} href={FAROL_URL} target="_blank" rel="noopener noreferrer">{close.farol.label}<span>↗</span></a></li>
          <li><span className={estilo.productName}>{close.booka.name}</span><span className={estilo.statusDev}>{close.booka.status}</span></li>
        </ul>
      </div>
    </div>
  </ContactStage>, anterior);
}
