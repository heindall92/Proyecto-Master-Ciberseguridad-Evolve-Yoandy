import { afterEach, describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { store } from "../store";
import { setLang } from "../store/uiSlice";
import { EN } from "./idioma.en";
import { loc, tr } from "./idioma";

afterEach(() => { store.dispatch(setLang("es")); });

const fuentes = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? fuentes(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : []);

/** Textos escritos dentro de tr("…") o tr`…` en todo el código. */
function usados(): Map<string, string> {
  const claves = new Map<string, string>();
  for (const f of fuentes(join(import.meta.dirname, ".."))) {
    if (f.endsWith("idioma.ts")) continue;
    const visitar = (n: ts.Node) => {
      if (ts.isCallExpression(n) && n.expression.getText() === "tr" && n.arguments.length === 1 && ts.isStringLiteral(n.arguments[0])) claves.set(n.arguments[0].text, f);
      if (ts.isTaggedTemplateExpression(n) && n.tag.getText() === "tr") {
        const t = n.template;
        claves.set(ts.isTemplateExpression(t) ? t.head.text + t.templateSpans.map((s, i) => `{${i}}${s.literal.text}`).join("") : t.text, f);
      }
      ts.forEachChild(n, visitar);
    };
    visitar(ts.createSourceFile(f, readFileSync(f, "utf8"), ts.ScriptTarget.Latest, true));
  }
  return claves;
}

describe("textos en dos idiomas", () => {
  it("todo lo que pasa por tr tiene su inglés", () => {
    const claves = usados();
    expect(claves.size).toBeGreaterThan(300);
    expect([...claves].filter(([k]) => !(k in EN)).map(([k, f]) => `${f.split("/src/")[1]}: ${k}`)).toEqual([]);
  });

  it("las traducciones conservan los huecos", () => {
    const huecos = (s: string) => [...s.matchAll(/\{\d\}/g)].map((m) => m[0]).sort().join();
    expect(Object.entries(EN).filter(([es, en]) => huecos(es) !== huecos(en))).toEqual([]);
  });

  it("cambia con el idioma elegido y rellena los valores", () => {
    expect(tr`${3} lectores · ${1} reporteros`).toBe("3 lectores · 1 reporteros");
    expect(loc()).toBe("es-ES");
    store.dispatch(setLang("en"));
    expect(tr`${3} lectores · ${1} reporteros`).toBe("3 viewers · 1 reporters");
    expect(tr("Sesiones")).toBe("Sessions");
    expect(loc()).toBe("en-GB");
  });

  it("no interpreta lo que venga dentro de un valor", () => {
    expect(tr`Sesión ${"{0} $& $1"}`).toBe("Sesión {0} $& $1");
  });
});
