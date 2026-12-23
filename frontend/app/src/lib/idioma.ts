import { store } from "../store";
import { EN } from "./idioma.en";

/**
 * Textos de la consola en español e inglés.
 *
 * El español se escribe en el propio componente y el inglés vive en `idioma.en.ts`:
 *   tr("Sesiones")                      → "Sessions"
 *   tr`${n} lectores · ${m} reporteros`  → busca "{0} lectores · {1} reporteros"
 *
 * Se lee el idioma en cada pintado (nunca al cargar el módulo), así que las constantes
 * de módulo guardan el español y se traducen al mostrarlas: tr(ESTADOS[x]).
 * `idioma.test.ts` falla si un texto pasa por `tr` y no tiene traducción.
 */
export const enIngles = () => store.getState().ui.lang === "en";

/** Configuración regional para fechas y números. */
export const loc = () => (enIngles() ? "en-GB" : "es-ES");

export function tr(texto: string | TemplateStringsArray, ...valores: unknown[]): string {
  const clave = typeof texto === "string" ? texto : texto.reduce((a, s, i) => `${a}{${i - 1}}${s}`);
  const plantilla = enIngles() ? EN[clave] ?? clave : clave;
  return valores.length ? plantilla.replace(/\{(\d+)\}/g, (_, i) => String(valores[Number(i)] ?? "")) : plantilla;
}
