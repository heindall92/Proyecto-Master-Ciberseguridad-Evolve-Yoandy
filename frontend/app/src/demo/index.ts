/**
 * Demo pública sin servidor. Las lecturas salen de datos.json, que es lo que respondió el backend
 * real a ataques de ejemplo (scripts/demo/grabar.py). Las escrituras cambian una copia en memoria
 * y se pierden al recargar. Lo que necesita servicios externos se rechaza diciéndolo.
 */
import { crearServidor } from "./servidor";
import "./demo.css";

const REPO = "https://github.com/heindall92/Proyecto-Master-Ciberseguridad-Evolve-Yoandy";

/** El chat queda «conectado» sin abrir ninguna conexión. */
class SocketDemo extends EventTarget {
  static readonly OPEN = 1;
  readyState = 1;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor() {
    super();
    setTimeout(() => {
      this.onopen?.();
      this.onmessage?.({ data: JSON.stringify({ type: "PRESENCE", users: [{ id: 1, username: "admin", role: "admin", sessions: 1 }] }) });
    }, 0);
  }
  send() { /* sin servidor */ }
  close() { this.readyState = 3; }
}

function cartel() {
  const es = () => document.documentElement.lang !== "en";
  const barra = document.createElement("aside");
  barra.className = "demo-cartel";
  const pintar = () => {
    barra.setAttribute("aria-label", es() ? "Aviso de demostración" : "Demo notice");
    const fuerte = document.createElement("b");
    fuerte.textContent = "DEMO";
    const texto = document.createElement("span");
    texto.textContent = es() ? "Ataques de ejemplo, IP ficticias" : "Sample attacks, fictitious IPs";
    const enlace = document.createElement("a");
    enlace.href = `${REPO}#arranque-rápido`;
    enlace.target = "_blank";
    enlace.rel = "noopener noreferrer";
    enlace.textContent = es() ? "Instalar" : "Install";
    barra.replaceChildren(fuerte, texto, enlace);
  };
  pintar();
  new MutationObserver(pintar).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  document.body.append(barra);
}

export async function instalarDemo() {
  const datos = (await import("./datos.json")).default as { grabado: string; respuestas: Record<string, unknown> };
  const servidor = crearServidor(datos);
  const real = window.fetch.bind(window);
  window.fetch = async (entrada, init) => {
    const url = new URL(entrada instanceof Request ? entrada.url : String(entrada), window.location.href);
    if (!url.pathname.startsWith("/api/")) return real(entrada, init);
    const cuerpo = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    const r = servidor((init?.method ?? "GET").toUpperCase(), url.pathname, url.searchParams, cuerpo);
    if (r.estado === 404) console.warn("[demo] sin respuesta para", url.pathname + url.search);
    return new Response(JSON.stringify(r.cuerpo), { status: r.estado, headers: { "Content-Type": "application/json" } });
  };
  window.WebSocket = SocketDemo as unknown as typeof WebSocket;
  try { sessionStorage.setItem("valhalla_intro_played", "true"); } catch { /* sin almacenamiento */ }
  cartel();
}
