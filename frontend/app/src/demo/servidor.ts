/** Servidor en memoria de la demo: mismas rutas y formas que el backend. */

export interface Respuesta { estado: number; cuerpo: unknown }
type Fila = Record<string, any>;

const FECHA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
/** Mueve las fechas para que «las últimas 24 h» sean las del visitante y no las de la grabación. */
export function desplazar<T>(v: T, ms: number): T {
  if (typeof v === "string") return (FECHA.test(v) && !Number.isNaN(Date.parse(v)) ? new Date(Date.parse(v) + ms).toISOString() : v) as T;
  if (Array.isArray(v)) return v.map((x) => desplazar(x, ms)) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, desplazar(x, ms)])) as T;
  return v;
}

// Fechas que no son de la demo (publicación de CVE) o que van firmadas con SHA-256 (informes)
const FIJAS = /^\/api\/(cve|reports)\b/;
const NO_DISPONIBLE = "No disponible en la demostración: necesita la instalación completa.";

export function crearServidor(datos: { grabado: string; respuestas: Record<string, unknown> }, ahora = Date.now()) {
  const ms = ahora - Date.parse(datos.grabado);
  const R = new Map(Object.entries(datos.respuestas).map(([k, v]) => [k, FIJAS.test(k) ? structuredClone(v) : desplazar(v, ms)]));
  const lista = (k: string) => R.get(k) as Fila[];
  const tickets = lista("/api/tickets"), iocs = lista("/api/ioc"), chat = lista("/api/chat/global"), yo = R.get("/api/auth/me") as Fila, equipo = lista("/api/team");
  let dentro = true;
  let siguiente = 1000;

  const bien = (cuerpo: unknown): Respuesta => ({ estado: 200, cuerpo: structuredClone(cuerpo) });
  const mal = (estado: number, detail: string): Respuesta => ({ estado, cuerpo: { detail } });
  const hoy = () => new Date().toISOString();
  const abiertos = () => tickets.filter((t) => !["resolved", "closed"].includes(t.status));
  const linea = (id: number) => { const k = `/api/tickets/${id}/timeline`; if (!R.has(k)) R.set(k, []); return lista(k); };
  const anotar = (id: number, kind: string, message: string) => {
    const e = { id: ++siguiente, kind, message, username: yo.username, created_at: hoy() };
    linea(id).push(e);
    return e;
  };
  const bloqueadas = () => iocs.filter((i) => i.ioc_type === "ip" && i.status === "blocked").map((i) => ({ ip: i.value, country: i.country ?? null, as_owner: i.as_owner ?? null, tags: i.tags, since: i.updated_at }));
  const ioc = (value: string, ioc_type: string, campos: Fila) => {
    let i = iocs.find((x) => x.value === value);
    if (!i) iocs.unshift(i = { id: ++siguiente, value, ioc_type, malicious_score: 0, total_engines: 0, tags: [], created_at: hoy() });
    return Object.assign(i, campos, { updated_at: hoy() });
  };

  function leer(ruta: string, q: URLSearchParams): Respuesta {
    if (ruta === "/api/tickets/count/open") return bien({ open: abiertos().length });
    if (ruta === "/api/firewall/blocked") return bien(bloqueadas());
    if (ruta === "/api/tickets") {
      const de = Number(q.get("offset") ?? 0);
      let filas = q.get("active_only") === "true" ? abiertos() : tickets;
      if (q.get("status")) filas = filas.filter((t) => t.status === q.get("status"));
      if (q.get("severity")) filas = filas.filter((t) => t.severity === q.get("severity"));
      return bien(filas.slice(de, de + Number(q.get("limit") ?? 100)));
    }
    const horas = q.get("hours"), intervalo = q.get("interval");
    const clave = [`${ruta}?hours=${horas}&interval=${intervalo}`, `${ruta}?hours=${horas}`, ruta].find((k) => R.has(k));
    if (!clave) return mal(404, NO_DISPONIBLE);
    let v = structuredClone(R.get(clave));
    if (ruta === "/api/dashboard") Object.assign((v as Fila).metrics, { tickets_open: abiertos().length, tickets_total: tickets.length });
    if (Array.isArray(v) && q.get("limit")) v = v.slice(0, Number(q.get("limit")));
    return { estado: 200, cuerpo: v };
  }

  return function atender(metodo: string, ruta: string, q: URLSearchParams, b: Fila = {}): Respuesta {
    if (ruta === "/api/auth/login") { dentro = true; return bien({ access_token: "demo" }); }
    if (ruta === "/api/auth/logout") { dentro = false; return bien({ ok: true }); }
    if (!dentro) return mal(401, "Sesión cerrada");
    if (metodo === "GET") {
      return ruta === "/api/wazuh/sync-alerts" ? bien({ created: 0, linked: 0 }) : leer(ruta, q);
    }

    const [, recurso, id, accion] = ruta.match(/^\/api\/([\w/-]+?)(?:\/(\d+))?(?:\/([a-z-]+))?$/) ?? [];
    if (ruta === "/api/firewall/block") {
      const previa = iocs.find((i) => i.value === b.ip);
      if (previa?.status === "whitelist") return mal(409, "La IP está en lista blanca; retírala antes de bloquear");
      ioc(b.ip, "ip", { status: "blocked" });
      return bien({ ok: true, ip: b.ip, cdb_applied: true, active_response: true });
    }
    if (ruta === "/api/firewall/unblock") { ioc(b.ip, "ip", { status: "cleared" }); return bien({ ok: true, ip: b.ip, cdb_applied: true }); }
    if (ruta === "/api/tickets/from-alert") {
      const mismo = tickets.find((t) => t.wazuh_alert_id === b.alert_id) ?? abiertos().find((t) => b.source_ip && t.source_ip === b.source_ip);
      if (mismo) return bien({ outcome: mismo.wazuh_alert_id === b.alert_id ? "duplicate" : "linked", ticket_id: mismo.id, title: mismo.title });
      return bien({ outcome: "created", ticket_id: nuevo({ ...b, title: `Wazuh: ${b.description}`, wazuh_alert_id: b.alert_id, affected_asset: b.agent_name }).id, title: b.description });
    }
    if (ruta === "/api/chat") { const m = { ...b, id: b.id ?? String(++siguiente), timestamp: hoy() }; if (b.chatId === "global") chat.push(m); return bien(m); }
    if (/^\/api\/chat\/.+\/clear$/.test(ruta)) { chat.length = 0; return bien({ ok: true }); }
    if (ruta === "/api/reports/generate") {
      const ultimo = lista("/api/reports")[0];
      return leer(`/api/reports/${ultimo.report_id ?? ultimo.id}`, q);
    }
    if (recurso === "tickets") {
      if (!id) return metodo === "POST" ? bien(nuevo(b)) : mal(403, NO_DISPONIBLE);
      const t = tickets.find((x) => x.id === Number(id));
      if (!t) return mal(404, "Incidente no encontrado");
      if (metodo === "DELETE") { tickets.splice(tickets.indexOf(t), 1); return bien({ ok: true }); }
      if (accion === "comments") return bien(anotar(t.id, "comment", b.text));
      if (accion === "assign") {
        const quien = equipo.find((u) => u.id === b.assigned_to_id);
        Object.assign(t, { assigned_to_id: b.assigned_to_id, assignee: quien ?? null });
        anotar(t.id, "assigned", `Asignado a ${quien?.username ?? "—"}`);
      } else if (accion === "resolve") {
        Object.assign(t, { status: "resolved", resolution_notes: b.resolution_notes, classification: b.classification ?? null, resolved_at: hoy() });
        anotar(t.id, "resolved", b.resolution_notes);
      } else if (accion) return mal(403, NO_DISPONIBLE);
      else {
        if (b.status && b.status !== t.status) anotar(t.id, "status", `${t.status} → ${b.status}`);
        Object.assign(t, b);
      }
      t.updated_at = hoy();
      return bien(t);
    }
    if (recurso === "ioc") {
      if (!id) return bien(ioc(b.value, b.ioc_type, b));
      const i = iocs.find((x) => x.id === Number(id));
      if (!i) return mal(404, "IOC no encontrado");
      if (metodo === "DELETE") {
        if (i.ioc_type === "ip" && i.status === "blocked") return mal(409, "Desbloquea la IP antes de borrarla");
        iocs.splice(iocs.indexOf(i), 1);
        return bien({ ok: true });
      }
      return bien(Object.assign(i, b, { updated_at: hoy() }));
    }
    if (recurso === "monitors" && id) { const m = lista("/api/monitors").find((x) => x.id === Number(id)); return m ? bien(Object.assign(m, b)) : mal(404, "Monitor no encontrado"); }
    return mal(403, NO_DISPONIBLE);
  };

  function nuevo(b: Fila): Fila {
    const id = Math.max(0, ...tickets.map((t) => t.id)) + 1;
    const base = Object.fromEntries(Object.keys(tickets[0] ?? {}).map((k) => [k, null]));
    const t = { ...base, severity: "medium", evidence: [], ...b, id, status: "open", reporter_id: yo.id, created_at: hoy(), updated_at: hoy() };
    tickets.unshift(t);
    anotar(id, "created", b.wazuh_alert_id ? "Incidente creado a partir de una alerta de Wazuh" : "Incidente creado manualmente");
    return t;
  }
}
