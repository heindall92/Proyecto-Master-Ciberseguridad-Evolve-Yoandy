/** Traducciones de descripciones Wazuh frecuentes (inglés → español). */
const ALERT_ES: Record<string, string> = {
  "wazuh server started": "Servidor Wazuh iniciado",
  "wazuh server stopped": "Servidor Wazuh detenido",
  "wazuh server restarted": "Servidor Wazuh reiniciado",
  "host-based anomaly detection (rootcheck)": "Detección de anomalías en host (rootcheck)",
  "agent started": "Agente iniciado",
  "agent stopped": "Agente detenido",
  "agent disconnected": "Agente desconectado",
  "agent connected": "Agente conectado",
  "sshd: authentication failed": "SSH: autenticación fallida",
  "sshd: brute force trying to get access to the system": "SSH: fuerza bruta intentando acceder al sistema",
  "sshd: insecure connection attempt (scan)": "SSH: intento de conexión insegura (escaneo)",
  // Reglas propias (wazuh_config/rules): una prueba comprueba que todas tengan traducción
  "cowrie honeypot event.": "Cowrie: evento del honeypot.",
  "cowrie: new ssh connection from": "Cowrie: nueva conexión SSH desde",
  "cowrie: new telnet connection from": "Cowrie: nueva conexión Telnet desde",
  "cowrie: ssh client version identified": "Cowrie: versión del cliente SSH identificada",
  "cowrie: failed login attempt — user:": "Cowrie: acceso fallido, usuario:",
  "cowrie: brute force attack detected from": "Cowrie: fuerza bruta detectada desde",
  "cowrie: successful login after brute force from": "Cowrie: acceso conseguido TRAS fuerza bruta desde",
  "cowrie: successful login — user:": "Cowrie: acceso conseguido, usuario:",
  "cowrie: command executed in honeypot — cmd:": "Cowrie: comando ejecutado en el honeypot:",
  "cowrie: reconnaissance commands detected": "Cowrie: comandos de reconocimiento",
  "cowrie: malware download attempt": "Cowrie: intento de descarga de malware",
  "cowrie: file downloaded by attacker from": "Cowrie: fichero descargado por el atacante desde",
  "cowrie: reverse shell attempt detected": "Cowrie: intento de REVERSE SHELL",
  "cowrie: attempt to disable firewall/security": "Cowrie: intento de desactivar el cortafuegos",
  "cowrie: persistence mechanism detected": "Cowrie: mecanismo de persistencia",
  "cowrie: anti-forensics / log tampering detected": "Cowrie: borrado de huellas o registros",
  "cowrie: privilege escalation attempt": "Cowrie: intento de escalada de privilegios",
  "cowrie: tcp tunnel/port forwarding request from": "Cowrie: túnel TCP o redirección de puertos desde",
  "cowrie: session closed": "Cowrie: sesión cerrada",
  "web server 400 error code": "Servidor web: error 400",
  "web server 500 error code": "Servidor web: error 500",
  "sql injection attempt": "Intento de inyección SQL",
  "multiple authentication failures": "Múltiples fallos de autenticación",
  "privilege escalation attempt": "Intento de escalada de privilegios",
  "file added to the system": "Archivo añadido al sistema",
  "file deleted": "Archivo eliminado",
  "file modified": "Archivo modificado",
};

/** Coletillas de las reglas propias: se traducen además del fragmento principal. */
const TAIL_ES: [string, string][] = [
  [" — multiple failed logins", ": varios accesos fallidos"],
  [" — HONEYPOT COMPROMISED", " (honeypot comprometido)"],
  [" — Active intrusion!", " (intrusión en curso)"],
  [" from ", " desde "],
];

export function translateAlertDescription(description: string | null | undefined, lang: "es" | "en"): string {
  if (!description || lang === "en") return description || "";
  const key = description.trim().toLowerCase();
  if (ALERT_ES[key]) return ALERT_ES[key];
  // Sustitución por posición, no con RegExp: las claves llevan caracteres como "(" que
  // en una expresión regular son sintaxis y hacían fallar la traducción parcial.
  const lower = description.toLowerCase();
  for (const [en, es] of Object.entries(ALERT_ES)) {
    const at = lower.indexOf(en);
    if (at === -1) continue;
    let rest = description.slice(at + en.length);
    if (en.startsWith("cowrie")) for (const [from, to] of TAIL_ES) rest = rest.replace(from, to);
    return description.slice(0, at) + es + rest;
  }
  return description;
}
