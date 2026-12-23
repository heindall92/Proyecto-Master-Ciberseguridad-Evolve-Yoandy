import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { translateAlertDescription } from "./alertTranslations";

const RULES = "../../../../wazuh_config/rules/cowrie_rules.xml";

describe("traducción de alertas de Wazuh", () => {
  it("traduce descripciones conocidas sin importar mayúsculas ni espacios", () => {
    expect(translateAlertDescription("  sshd: Authentication Failed ", "es")).toBe("SSH: autenticación fallida");
  });

  it("traduce el fragmento conocido y conserva el resto", () => {
    expect(translateAlertDescription("Agent disconnected: web-01", "es")).toBe("Agente desconectado: web-01");
  });

  it("los caracteres especiales de la descripción se tratan como texto, no como regex", () => {
    expect(translateAlertDescription("Host-based anomaly detection (rootcheck) en srv-db", "es"))
      .toBe("Detección de anomalías en host (rootcheck) en srv-db");
  });

  it("en inglés devuelve el original y lo desconocido no se altera", () => {
    expect(translateAlertDescription("Agent started", "en")).toBe("Agent started");
    expect(translateAlertDescription("Regla personalizada 100200", "es")).toBe("Regla personalizada 100200");
  });

  it("tolera descripciones vacías", () => {
    expect(translateAlertDescription(null, "es")).toBe("");
    expect(translateAlertDescription(undefined, "en")).toBe("");
  });

  it("todas las reglas propias del honeypot se leen en español", () => {
    const xml = readFileSync(new URL(RULES, import.meta.url), "utf8");
    const reglas = [...xml.matchAll(/<description>([^<]+)<\/description>/g)].map((m) => m[1]).filter((d) => /cowrie/i.test(d));
    expect(reglas.length).toBeGreaterThan(15);
    for (const d of reglas) {
      const es = translateAlertDescription(d, "es");
      expect(es, d).not.toBe(d);
      expect(es, d).not.toMatch(/\b(from|attempt|detected|failed|successful|login|connection|logins|active)\b/i);
    }
  });

  it("conserva la IP y el usuario del atacante", () => {
    expect(translateAlertDescription("Cowrie: Failed login attempt — user: root from 203.0.113.9", "es"))
      .toBe("Cowrie: acceso fallido, usuario: root desde 203.0.113.9");
  });
});
