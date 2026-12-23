import { describe, expect, it } from "vitest";
import { ticketNews } from "./ticketNews";

const t = (id: number, severity = "high") => ({ id, severity });

describe("avisos de incidentes nuevos", () => {
  it("la primera carga se distingue para no hacer sonar lo que ya estaba", () => {
    expect(ticketNews(null, [t(1), t(2)])).toEqual({ fresh: [1, 2], critical: false, first: true });
  });

  it("si nada ha cambiado no hay novedad (la campana volvía a «sin leer» cada 15 s)", () => {
    expect(ticketNews(new Set([1, 2]), [t(2), t(1)])).toEqual({ fresh: [], critical: false, first: false });
  });

  it("detecta los nuevos y si alguno es crítico; uno crítico ya visto no cuenta", () => {
    expect(ticketNews(new Set([1]), [t(1, "critical"), t(3)])).toEqual({ fresh: [3], critical: false, first: false });
    expect(ticketNews(new Set([1]), [t(1), t(4, "critical")]).critical).toBe(true);
  });
});
