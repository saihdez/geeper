import { describe, expect, it } from "vitest";
import { adivinarPreset, nombreDeRepo, paginasUtiles, pistasDeHtml, repoDeGithub } from "@/lib/negocio-desde-link";

describe("negocio desde un link", () => {
  it("reconoce un repositorio de GitHub y nada más", () => {
    expect(repoDeGithub("https://github.com/ana/mi-app.git")).toEqual({ dueno: "ana", nombre: "mi-app" });
    expect(repoDeGithub("https://www.github.com/ana/mi-app/tree/main")).toEqual({ dueno: "ana", nombre: "mi-app" });
    expect(repoDeGithub("https://github.com/ana")).toBeNull();
    expect(repoDeGithub("https://mitienda.com/ana/mi-app")).toBeNull();
    expect(nombreDeRepo("mi-super_app")).toBe("Mi Super App");
  });

  it("adivina el tipo sólo con señales claras", () => {
    expect(adivinarPreset("Barbería Luna: barbería y peluquería en Heredia")).toBe("belleza");
    expect(adivinarPreset("Bienvenidos, tenemos de todo")).toBeUndefined();
    expect(adivinarPreset("una tienda")).toBeUndefined();
    expect(adivinarPreset("", "WebSite Restaurant")).toBe("restaurante");
  });

  it("busca Contacto y Nosotros dentro del mismo sitio", () => {
    const html = `<a href="/contacto#mapa">Escríbenos</a> <a class="x" href="https://www.soda.cr/p/7"><b>Quiénes somos</b></a>
      <a href="/menu">Menú</a> <a href="https://otra.com/contact">Contact</a> <a href="mailto:a@soda.cr">Contacto</a> <a href="/">Contacto</a>
      <a href="/contacto">Otra vez</a> <a href="/about">About</a> <a href="/sucursales">Locales</a>`;
    expect(paginasUtiles(html, "https://soda.cr/")).toEqual(["https://soda.cr/contacto", "https://www.soda.cr/p/7", "https://soda.cr/about"]);
  });

  it("saca de la página lo que declara y no los botones de compartir", () => {
    const p = pistasDeHtml(`<html lang="es-CR"><head>
      <script type="application/ld+json">{"@graph":[{"@type":"Restaurant","name":"Soda Tica","address":{"addressLocality":"Cartago"}}]}</script>
      </head><body><a href="https://wa.me/50688888888?text=hola">Pide</a>
      <a href="https://www.instagram.com/sodatica">IG</a><a href="https://www.facebook.com/sharer/sharer.php?u=x">Compartir</a></body></html>`);
    expect(p).toMatchObject({ nombre: "Soda Tica", ciudad: "Cartago", idioma: "es", whatsapp: "+50688888888", redes: ["instagram-reels"] });
  });
});
