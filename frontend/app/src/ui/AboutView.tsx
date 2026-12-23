import type { LucideIcon } from "lucide-react";
import { BookOpen, Code2, Database, ExternalLink, Eye, Scale, ShieldCheck, Users } from "lucide-react";
import "./premium/about.css";

/** Acerca de: qué es, quién lo ha hecho, con qué está construido y qué datos salen de la máquina. */

const REPO = "https://github.com/heindall92/Proyecto-Master-Ciberseguridad-Evolve-Yoandy";

type L = [es: string, en: string];
const TEAM: { name: string; role: L; links: [string, string][] }[] = [
  { name: "Santiago Visso", role: ["Jefe de proyecto · laboratorio de ataque (Kali)", "Project lead · attack lab (Kali)"], links: [["GitHub", "https://github.com/svisomar-SP"]] },
  { name: "Julieta Tenti", role: ["Informes ejecutivos (PDF)", "Executive reports (PDF)"], links: [["GitHub", "https://github.com/julitenti"]] },
  {
    name: "Yoandy Ramírez Delgado", role: ["Arquitectura, desarrollo e integración", "Architecture, development and integration"],
    links: [["GitHub", "https://github.com/heindall92"], ["LinkedIn", "https://www.linkedin.com/in/yoandyrd92/"], ["Portfolio", "https://yoandyramirez.com"], ["HackTheBox", "https://profile.hackthebox.com/profile/019c5812-b4ca-7315-b12f-14db6d2b42fa"]],
  },
  { name: "Rosalino Martínez", role: ["Integraciones de IA", "AI integrations"], links: [["GitHub", "https://github.com/Rosalinowastaken"]] },
  { name: "Santiago de Prada", role: ["Honeypot Cowrie", "Cowrie honeypot"], links: [["GitHub", "https://github.com/saantiidp"]] },
];

const STACK: [string, L, string][] = [
  ["Wazuh 4.9.2", ["SIEM: reglas, agentes e indexador", "SIEM: rules, agents and indexer"], "GPLv2"],
  ["Cowrie", ["Honeypot SSH y Telnet", "SSH and Telnet honeypot"], "BSD-3-Clause"],
  ["Ollama · Qwen2.5-3B", ["IA local, sin servicios externos", "Local AI, no external services"], "MIT · Qwen Research"],
  ["FastAPI · PostgreSQL 16", ["API y base de datos", "API and database"], "MIT · PostgreSQL"],
  ["React 19 · Leaflet", ["Consola y mapa", "Console and map"], "MIT · BSD-2-Clause"],
];

const PRIVACY: L[] = [
  ["Las alertas, los incidentes y el chat se quedan en tu máquina, y la IA también se ejecuta en ella.", "Alerts, incidents and chat stay on your machine, and the AI runs there too."],
  ["La ubicación de las IP atacantes sale de la base GeoLite2 del propio indexador de Wazuh: no se consulta a nadie.", "Attacker locations come from the GeoLite2 database inside the Wazuh indexer: nobody else is asked."],
  ["Solo salen las consultas que tú lanzas a VirusTotal o AbuseIPDB, la descarga de los catálogos de vulnerabilidades (CISA, NVD, GitHub) y las teselas del mapa (Esri).", "Only your own VirusTotal or AbuseIPDB lookups, vulnerability catalogue downloads (CISA, NVD, GitHub) and the map tiles (Esri) go out."],
];

const initials = (name: string) => name.split(" ").filter((w) => /^[A-ZÁÉÍÓÚÑ]/.test(w)).slice(0, 2).map((w) => w[0]).join("");

function Section({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) {
  return <section className="ab-card"><h2><Icon size={16} aria-hidden="true" />{title}</h2>{children}</section>;
}

export default function AboutView({ lang }: { lang: "es" | "en" }) {
  const i = lang === "es" ? 0 : 1;
  const tr = (es: string, en: string) => (i === 0 ? es : en);
  return (
    <div className="view ab">
      <header className="ab-hero">
        <h1>Valhalla SOC</h1>
        <p>{tr(
          "Un centro de operaciones de seguridad que cabe en un portátil. Un honeypot recibe los ataques, Wazuh los detecta y esta consola los convierte en incidentes, respuestas e informes.",
          "A security operations center that fits in a laptop. A honeypot takes the attacks, Wazuh detects them and this console turns them into incidents, responses and reports.")}</p>
        <p className="ab-muted">{tr("Grupo Proyecto Valhalla · Máster en Ciberseguridad, Evolve Academy · 2026", "Grupo Proyecto Valhalla · Cybersecurity Master's, Evolve Academy · 2026")}</p>
        <div className="ab-links">
          <a className="vp-btn vp-btn--primary" href={REPO} target="_blank" rel="noopener noreferrer"><Code2 size={14} />{tr("Código fuente", "Source code")}</a>
          <a className="vp-btn" href={`${REPO}/blob/main/MANUAL.md`} target="_blank" rel="noopener noreferrer"><BookOpen size={14} />{tr("Manual", "Manual")}</a>
          <a className="vp-btn" href={`${REPO}/blob/main/SECURITY.md`} target="_blank" rel="noopener noreferrer"><ShieldCheck size={14} />{tr("Avisar de un fallo de seguridad", "Report a security issue")}</a>
        </div>
      </header>

      <Section icon={Users} title={tr("Equipo", "Team")}>
        <ul className="ab-team">
          {TEAM.map((p) => (
            <li key={p.name}>
              <span className="ab-avatar" aria-hidden="true">{initials(p.name)}</span>
              <div>
                <strong>{p.name}</strong>
                <span>{p.role[i]}</span>
                <nav aria-label={p.name}>{p.links.map(([label, href]) => <a key={href} href={href} target="_blank" rel="noopener noreferrer">{label}<ExternalLink size={11} aria-hidden="true" /></a>)}</nav>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section icon={Eye} title={tr("Ningún dato inventado", "No made-up data")}>
        <p>{tr(
          "Cada cifra sale del SIEM, de la base de datos o de una fuente pública citada. Cuando un dato falta, la consola lo dice en lugar de poner un cero.",
          "Every figure comes from the SIEM, the database or a cited public source. When something is missing, the console says so instead of showing a zero.")}</p>
      </Section>

      <Section icon={ShieldCheck} title={tr("Qué sale de tu máquina", "What leaves your machine")}>
        <ul className="ab-list">{PRIVACY.map((p) => <li key={p[0]}>{p[i]}</li>)}</ul>
      </Section>

      <Section icon={Database} title={tr("Construido con", "Built with")}>
        <dl className="ab-stack">{STACK.map(([name, what, license]) => <div key={name}><dt>{name}</dt><dd>{what[i]}</dd><dd className="ab-muted">{license}</dd></div>)}</dl>
      </Section>

      <Section icon={Scale} title={tr("Licencia", "License")}>
        <p>{tr("Software libre bajo GPLv2. Las licencias de cada componente están en ", "Free software under GPLv2. Component licenses are listed in ")}
          <a href={`${REPO}/blob/main/THIRD_PARTY_NOTICES.md`} target="_blank" rel="noopener noreferrer">THIRD_PARTY_NOTICES.md</a>.</p>
      </Section>
    </div>
  );
}
