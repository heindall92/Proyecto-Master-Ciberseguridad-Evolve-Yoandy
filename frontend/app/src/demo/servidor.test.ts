import { describe, expect, it } from "vitest";
import datos from "./datos.json";
import { crearServidor, desplazar } from "./servidor";

const AHORA = Date.parse("2027-03-01T12:00:00Z");
const abrir = () => {
  const s = crearServidor(datos as unknown as Parameters<typeof crearServidor>[0], AHORA);
  return (metodo: string, url: string, cuerpo?: Record<string, unknown>) => {
    const u = new URL(url, "http://demo");
    const r = s(metodo, u.pathname, u.searchParams, cuerpo);
    return { estado: r.estado, c: r.cuerpo as any };
  };
};

describe("servidor de la demo", () => {
  it("las alertas de «24 h» son de las últimas 24 h del visitante", () => {
    const api = abrir();
    const alertas = api("GET", "/api/wazuh/recent-alerts?limit=500&hours=24").c;
    expect(alertas.length).toBeGreaterThan(50);
    for (const a of alertas) {
      expect(AHORA - Date.parse(a.timestamp)).toBeGreaterThanOrEqual(0);
      expect(AHORA - Date.parse(a.timestamp)).toBeLessThan(24.1 * 3600_000);
    }
  });

  it("no toca los informes (van firmados) ni las fechas de publicación de las CVE", () => {
    const api = abrir();
    const [informe] = api("GET", "/api/reports").c;
    expect(informe).toEqual((datos.respuestas as Record<string, any>)["/api/reports"][0]);
    expect(desplazar({ a: "2026-12-23", b: "T1110", c: 5 }, 1000)).toEqual({ a: "2026-12-23", b: "T1110", c: 5 });
  });

  it("todas las IP atacantes son de documentación (RFC 5737): no señala a nadie real", () => {
    const ips = new Set(JSON.stringify(datos.respuestas).match(/"(?:source_ip|src_ip|srcip|ip)":"(\d+\.){3}\d+"/g)!.map((x) => x.match(/[\d.]+(?="$)/)![0]));
    expect(ips.size).toBeGreaterThan(8);
    for (const ip of ips) expect(ip).toMatch(/^(192\.0\.2|198\.51\.100|203\.0\.113|10\.\d+\.\d+|172\.18\.0|127\.0\.0)\.\d+$/);
  });

  it("asignar, comentar y resolver cambia el incidente y su historial", () => {
    const api = abrir();
    const antes = api("GET", "/api/tickets/count/open").c.open;
    const id = api("GET", "/api/tickets?active_only=true&limit=1").c[0].id;
    api("POST", `/api/tickets/${id}/assign`, { assigned_to_id: 1 });
    api("POST", `/api/tickets/${id}/comments`, { text: "revisado" });
    expect(api("POST", `/api/tickets/${id}/resolve`, { resolution_notes: "ok" }).c.status).toBe("resolved");
    expect(api("GET", "/api/tickets/count/open").c.open).toBe(antes - 1);
    expect(api("GET", "/api/dashboard?hours=24").c.metrics.tickets_open).toBe(antes - 1);
    expect(api("GET", `/api/tickets/${id}/timeline`).c.slice(-3).map((e: any) => e.kind)).toEqual(["assigned", "comment", "resolved"]);
  });

  it("bloquear y desbloquear una IP se refleja en la lista, y la lista blanca lo impide", () => {
    const api = abrir();
    const lista = () => api("GET", "/api/firewall/blocked").c.map((x: any) => x.ip);
    api("POST", "/api/firewall/block", { ip: "203.0.113.120" });
    expect(lista()).toContain("203.0.113.120");
    api("POST", "/api/firewall/unblock", { ip: "203.0.113.120" });
    expect(lista()).not.toContain("203.0.113.120");
    api("POST", "/api/ioc", { value: "203.0.113.120", ioc_type: "ip", status: "whitelist" });
    expect(api("POST", "/api/firewall/block", { ip: "203.0.113.120" }).estado).toBe(409);
  });

  it("lo que necesita la instalación completa se rechaza y se explica", () => {
    const api = abrir();
    for (const [m, r] of [["GET", "/api/virustotal/ip/8.8.8.8"], ["POST", "/api/users"], ["PUT", "/api/settings"], ["POST", "/api/cve/social-post"]]) {
      const x = api(m, r, {});
      expect(x.estado, r).toBeGreaterThanOrEqual(400);
      expect(x.c.detail).toContain("demostración");
    }
  });

  it("al cerrar sesión hay que volver a entrar", () => {
    const api = abrir();
    api("POST", "/api/auth/logout");
    expect(api("GET", "/api/auth/me").estado).toBe(401);
    api("POST", "/api/auth/login", { username: "x" });
    expect(api("GET", "/api/auth/me").c.username).toBe("admin");
  });
});
