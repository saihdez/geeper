/**
 * Fija la salida completa de `compilar` (HTML, cajas, archivos) para varios proyectos de ejemplo,
 * para poder partir la función en etapas sin cambiar nada de lo que produce.
 */
import { describe, expect, it } from "vitest";
import { compilar } from "@/lib/compilador";
import { validarProyecto, type Proyecto } from "@/lib/esquema";
import { PLANTILLAS_INICIALES } from "@/lib/plantillas";
import { proyectoDePrueba } from "./fixtures";

const plantilla = PLANTILLAS_INICIALES[0]!.datos;
const h = "c".repeat(64);

type Receta = (p: Proyecto) => void;
const visual = (p: Proyecto) => p.pistas.find((x) => x.id === "visual")!.clips;

const casos: Record<string, { receta: Receta; sustitutos?: Record<string, string>; fondos?: Record<string, string>; pulsos?: number[]; volumen?: number[] }> = {
  base: { receta: () => {} },
  "sin marca ni cta": { receta: (p) => { p.marca = false; p.cta = "Suscríbete <ya>"; } },
  "transiciones": {
    receta: (p) => {
      visual(p)[1]!.transicion = { tipo: "fundido", duracion: 0.5 };
      visual(p)[2]!.transicion = { tipo: "luz", duracion: 0.6 };
    },
  },
  "transiciones de máscara con movimiento": {
    receta: (p) => {
      visual(p)[0]!.movimiento = { desde: { escala: 1, x: 0, y: 0 }, hasta: { escala: 1.3, x: 0.1, y: 0 }, curva: "suave" };
      visual(p)[1]!.transicion = { tipo: "iris", duracion: 0.6 };
      visual(p)[1]!.movimiento = { desde: { escala: 1.2, x: 0, y: 0 }, hasta: { escala: 1, x: 0, y: 0.1 } };
      visual(p)[2]!.transicion = { tipo: "barrido", duracion: 0.5 };
    },
  },
  "corte y deslizar y zoom": {
    receta: (p) => {
      visual(p)[0]!.transicion = { tipo: "deslizar", duracion: 0.4 };
      visual(p)[1]!.transicion = { tipo: "corte", duracion: 0.4 };
      visual(p)[2]!.transicion = { tipo: "zoom", duracion: 0.4 };
    },
  },
  "velocidad, color, ancla y efectos": {
    receta: (p) => {
      const v = visual(p);
      v[0]!.velocidad = 2;
      v[0]!.ancla = "arriba";
      v[1]!.color = { brillo: 1.1, contraste: 1.2, saturacion: 0.8 };
      v[1]!.ancla = "abajo";
      v[2]!.efectos = [{ tipo: "tinte", negro: "#1a1000", blanco: "#fff0d0", cantidad: 0.8 }, { tipo: "grano", cantidad: 0.1, color: false, semilla: 1 }];
    },
  },
  "imagen y sincro": {
    receta: (p) => {
      p.assets["clip-02"] = { ...p.assets["clip-02"]!, tipo: "imagen", ruta: "assets/clip-02.png" };
      visual(p)[2]!.sincro = "voz";
    },
  },
  "contener con fondo horneado": {
    receta: (p) => {
      p.assets["clip-01"] = { ...p.assets["clip-01"]!, ancho: 1920, alto: 1080 };
      p.assets["clip-02"] = { ...p.assets["clip-02"]!, ancho: 1920, alto: 1080 };
      visual(p)[1]!.transicion = { tipo: "fundido", duracion: 0.5 };
      visual(p)[1]!.efectos = [{ tipo: "vineta", cantidad: 0.5, angulo: 60 }];
      visual(p)[2]!.transicion = { tipo: "radial", duracion: 0.5 };
    },
    fondos: { "clip-01": "/tmp/p/assets/fondo/clip-01-x.mp4" },
    sustitutos: { "clip-03": "/tmp/otro/clip-03.mov" },
  },
  "superposiciones": {
    receta: (p) => {
      p.assets["im"] = { id: "im", tipo: "imagen", ruta: "assets/im.png", hash: h, source: "archivo", licencia: "x", ancho: 800, alto: 800, regenerar: {} };
      p.pistas.push({
        id: "broll", tipo: "video",
        clips: [
          { id: "b1", asset: "clip-01", inicio: 1, rango: { inicio: 0, duracion: 2 }, fusion: "trama", opacidad: 0.6, velocidad: 1.5, color: { brillo: 1.2, contraste: 1, saturacion: 1 } },
          { id: "b2", asset: "im", inicio: 3, rango: { inicio: 0, duracion: 2 }, transicion: { tipo: "luz", duracion: 0.5 }, movimiento: { desde: { escala: 1, x: 0, y: 0 }, hasta: { escala: 1.4, x: 0, y: 0 }, curva: "frena" }, efectos: [{ tipo: "desenfoque", radio: 4 }] },
          { id: "b3", asset: "clip-02", inicio: 5, rango: { inicio: 0, duracion: 2 }, transicion: { tipo: "persianas", duracion: 0.5 }, ajuste: "contener" },
          { id: "b4", asset: "clip-03", inicio: 500, rango: { inicio: 0, duracion: 2 } },
        ],
      } as Proyecto["pistas"][number]);
      p.pistas.push({
        id: "avatar", tipo: "video",
        clips: [
          { id: "a1", asset: "clip-01", inicio: 0, rango: { inicio: 0, duracion: 4 }, marco: { forma: "circulo", esquina: "auto", tamano: 0.34 } },
          { id: "a2", asset: "clip-02", inicio: 4, rango: { inicio: 0, duracion: 4 }, marco: { forma: "recorte", esquina: "abajo-izquierda", tamano: 0.4 } },
          { id: "a3", asset: "clip-03", inicio: 6, rango: { inicio: 0, duracion: 2 }, marco: { forma: "redondeado", esquina: "arriba-derecha", tamano: 0.3 } },
        ],
      } as Proyecto["pistas"][number]);
    },
  },
  "textos": {
    receta: (p) => {
      p.textos = [
        { id: "t1", texto: "Hola <mundo> & «amigos»", inicio: 0.5, duracion: 2, estilo: "titulo", posicion: "arriba" },
        { id: "t2", texto: "Una cita bastante más larga que veinticuatro caracteres", inicio: 2, duracion: 3, estilo: "cita", posicion: "centro" },
        { id: "t3", texto: "Rótulo", inicio: 7, duracion: 5, estilo: "rotulo", posicion: "abajo" },
        { id: "t4", texto: "Fuera", inicio: 99, duracion: 1, estilo: "rotulo", posicion: "abajo" },
      ];
    },
  },
  "ritmo marcado con textos": {
    receta: (p) => {
      p.ritmo = { intensidad: "marcada" };
      p.textos = [{ id: "t1", texto: "Al pulso", inicio: 1.1, duracion: 2, estilo: "rotulo", posicion: "arriba" }];
    },
    pulsos: [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4],
  },
  "ritmo suave": { receta: (p) => { p.ritmo = { intensidad: "suave" }; }, pulsos: [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4] },
  "onda de la voz": {
    receta: (p) => { p.onda = { posicion: "abajo" }; },
    volumen: Array.from({ length: 90 }, (_, i) => Math.abs(Math.sin(i / 7))),
  },
  "onda sin volumen": { receta: (p) => { p.onda = { posicion: "centro" }; } },
  "efectos animados": {
    receta: (p) => {
      p.animados = [
        { id: "anim-1", efecto: "campfire", inicio: 1, duracion: 4, x: 0.5, y: 0.5, tamano: "medio" },
        { id: "anim-2", efecto: "campfire", inicio: 2, duracion: 1, x: 0.2, y: 0.8, tamano: "cubrir" },
        { id: "anim-3", efecto: "no-existe", inicio: 0, duracion: 1, x: 0.5, y: 0.5, tamano: "medio" },
        { id: "anim-4", efecto: "campfire", inicio: 99, duracion: 1, x: 0.5, y: 0.5, tamano: "medio" },
      ];
    },
  },
  "planos": {
    receta: (p) => {
      p.planos = [
        { id: "pl1", tipo: "titulo", inicio: 0, duracion: 3, titulo: "Mi producto", puntos: [] },
        { id: "pl2", tipo: "tarjeta", inicio: 3, duracion: 3, titulo: "Cómo funciona", puntos: ["Uno", "Dos", "Tres"] },
        { id: "pl3", tipo: "barras", inicio: 6, duracion: 3, titulo: "Crecimiento", puntos: [], datos: [{ nombre: "A", valor: 10 }, { nombre: "B", valor: 30 }] },
        { id: "pl4", tipo: "rejilla", inicio: 7, duracion: 3, titulo: "Galería", puntos: [], imagenes: ["clip-01", "nada"] },
        { id: "pl5", tipo: "cierre", inicio: 99, duracion: 3, titulo: "Fuera", puntos: [] },
      ];
    },
  },
  "formato horizontal y plataformas": { receta: (p) => { p.formato = "16:9"; p.plataformas = ["youtube", "tiktok"]; } },
  "formato cuadrado": { receta: (p) => { p.formato = "1:1"; p.fps = 60; } },
  "todo junto": {
    receta: (p) => {
      p.ritmo = { intensidad: "marcada" };
      p.onda = { posicion: "arriba" };
      p.textos = [{ id: "t1", texto: "Todo", inicio: 1, duracion: 2, estilo: "titulo", posicion: "arriba" }];
      p.animados = [{ id: "anim-1", efecto: "campfire", inicio: 1, duracion: 2, x: 0.5, y: 0.5, tamano: "grande" }];
      p.planos = [{ id: "pl1", tipo: "titulo", inicio: 0, duracion: 3, titulo: "Mi producto", puntos: [] }];
      visual(p)[1]!.transicion = { tipo: "luz", duracion: 0.5 };
      visual(p)[2]!.transicion = { tipo: "persianas", duracion: 0.5 };
    },
    pulsos: [0.5, 1, 1.5, 2, 2.5],
    volumen: Array.from({ length: 60 }, (_, i) => Math.abs(Math.cos(i / 5))),
  },
};

describe("compilar: salida completa fijada (caracterización)", () => {
  for (const [nombre, c] of Object.entries(casos)) {
    it(nombre, () => {
      const p = proyectoDePrueba();
      c.receta(p);
      const r = compilar(validarProyecto(JSON.parse(JSON.stringify(p))), plantilla, "/tmp/mezcla.wav", "/tmp/p", c.sustitutos ?? {}, c.fondos ?? {}, c.pulsos ?? [], c.volumen ?? []);
      // Las rutas del repo dependen de dónde esté la copia: se dejan relativas.
      const archivos = Object.fromEntries(Object.entries(r.archivos).map(([k, v]) => [k, v.replace(/^.*?\/(node_modules|public|efectos-animados)\//, "<repo>/$1/")]));
      expect({ ...r, archivos }).toMatchSnapshot();
    });
  }
});
