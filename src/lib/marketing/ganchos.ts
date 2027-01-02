/**
 * Formas de empezar un video o una publicación, y qué las arruina. Elegidas y reescritas en español de las 21 de
 * Jakeschincariol/linkedin-agent-skill (MIT): quedan las que se pueden cumplir con lo que el video dice.
 */
export const FORMAS_GANCHO = [
  ["contra lo que se cree", "«Todos dicen X. Yo hice Y.»; la creencia tiene que ser común de verdad"],
  ["el número", "la cifra va en las primeras palabras, y sólo si está en los datos"],
  ["el error", "qué salió mal y qué costó; nada de falsa modestia"],
  ["antes y después", "un solo cambio, creíble"],
  ["la escena", "empieza en medio de lo que pasa («Cuando…»)"],
  ["la advertencia", "una costumbre que cuesta algo; el video tiene que dar la salida"],
  ["la causa verdadera", "«No es por X»; hay que decir por qué es"],
  ["comparación", "dos opciones y un resultado que sorprende, sin hacer trampa"],
  ["pregunta con dilema", "una situación concreta sin respuesta obvia; nunca «¿qué opinas?»"],
  ["lo útil ya", "«Así se hace X»; se entrega en el video, sin pedir nada a cambio"],
] as const;

export const lineaGanchos = `Usa una forma distinta en cada gancho, sólo si lo que se dice la respalda: ${FORMAS_GANCHO.map(([n, c]) => `${n} (${c})`).join("; ")}.`;
