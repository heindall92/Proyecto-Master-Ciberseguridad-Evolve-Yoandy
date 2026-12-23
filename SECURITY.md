# Política de seguridad

## Reportar una vulnerabilidad

Si encuentras un fallo de seguridad en Valhalla SOC, **no abras una *issue* pública**. Escribe a
[yoandyramirezdelgado@gmail.com](mailto:yoandyramirezdelgado@gmail.com) con:

- descripción del fallo y componente afectado (consola, API, integración con Wazuh, instalador…);
- pasos para reproducirlo y su impacto;
- si es posible, una propuesta de corrección.

Recibirás acuse en un máximo de 72 horas. Una vez corregido, el fallo se documenta en el
historial de commits con su causa y su corrección.

**Versión soportada:** la rama principal y la última etiqueta publicada (`v1.0-practica3`).
Es un proyecto académico de laboratorio: no está pensado para exponerse directamente a Internet.

## Modelo de amenazas

El análisis STRIDE completo, con fronteras de confianza, mitigaciones, su comprobación y los
riesgos residuales, está en [docs/STRIDE.md](docs/STRIDE.md). Los requisitos de seguridad
(RNF-01 a RNF-06) se verifican en la suite automática: ver la
[matriz de trazabilidad](docs/TRAZABILIDAD.md).

## Gestión de secretos

| Secreto | Dónde vive | Cómo se genera |
|---|---|---|
| `SECRET_KEY`, `WEBHOOK_SECRET`, `ADMIN_PASSWORD`, `INDEXER_PASSWORD`, `POSTGRES_PASSWORD` | `.env` (fuera de Git) | `scripts/setup_env.py`: aleatorios y únicos por instalación |
| `WAZUH_API_PASSWORD` (API de Wazuh) y `DASHBOARD_PASSWORD` (usuario interno `kibanaserver`) | `.env` | `scripts/setup_env.py`; el manager, el indexador y la consola de Wazuh las aplican al arrancar |
| Certificados TLS de Wazuh | `config/wazuh_indexer_ssl_certs/` (fuera de Git) | `scripts/gen_certs.sh` con el generador oficial de Wazuh |
| Credenciales del indexador para el manager | Keystore de Wazuh | `scripts/wazuh_post_install.sh` (por stdin, sin pasar por la línea de comandos) |
| `TAILSCALE_API_KEY` (opcional) | `.env` | La crea el administrador en el panel de Tailscale; caduca en 90 días o menos |
| Contraseñas de usuarios | PostgreSQL | Hash bcrypt; nunca se guardan ni se registran en claro |
| Enlaces de invitación | PostgreSQL | Solo el SHA-256 del token; el enlace completo se muestra una vez |

> **Aviso:** commits antiguos del repositorio contienen certificados de Wazuh de desarrollo y
> copias de la base de datos. Se retirarán reescribiendo el historial antes de la entrega; hasta
> entonces, cualquier instalación debe generar **sus propios** certificados (el instalador ya lo
> hace) y no reutilizar nada del historial.

## Hallazgos corregidos en la revisión del 26/09/2026

| Hallazgo | Riesgo | Corrección y evidencia |
|---|---|---|
| La API de Wazuh usaba la credencial de fábrica `wazuh-wui` y su puerto 55000 era alcanzable desde la red local y desde el contenedor atacante | Alto | Contraseña propia por instalación (`WAZUH_API_PASSWORD`), aplicada por el manager al arrancar; puerto publicado solo en `127.0.0.1`. El backend se autentica con la contraseña nueva y el puerto ya no escucha fuera de localhost. |
| Usuarios de demostración del indexador con su contraseña pública | Alto | `init-security.sh` v2: contraseña propia para `kibanaserver` (distinta de la de `admin`) y eliminación de `anomalyadmin`, `kibanaro`, `logstash`, `readall` y `snapshotrestore`. El indexador lista solo `admin` y `kibanaserver`. |
| Una instalación nueva dejaba la contraseña de PostgreSQL del ejemplo (pública) | Alto | `setup_env.py` la genera aleatoria al crear el `.env`. |
| El contenedor atacante compartía red con la BD, el manager, el indexador y Ollama | Medio | Red `lab-net` solo con el honeypot. Comprobado con `nc` desde el atacante. |
| Recrear el manager perdía el registro de agentes y el catálogo de vulnerabilidades | Medio (disponibilidad) | Volúmenes para `/var/ossec/etc` y `/var/ossec/queue`, como espera la imagen oficial; migrados con los datos actuales (el agente conserva su ID 001). |

## Hallazgos corregidos el 01/10/2026

| Hallazgo | Riesgo | Corrección y evidencia |
|---|---|---|
| CVE nuevas en PyJWT 2.13.0 (13, entre ellas confusión de algoritmo y ReDoS en `is_pem_format`) y urllib3 2.7.0 (3), publicadas después de la revisión anterior | Medio | PyJWT 2.15.1 y urllib3 2.8.0; `pip-audit` vuelve a 0. El uso de PyJWT del backend (HS256, `options` nuevo en cada llamada) no estaba expuesto a las de JWKS. |
| Lista de proxies de confianza vacía durante los 5 minutos siguientes a encender la máquina (`time.monotonic()` cuenta desde el arranque y la caché empezaba en 0): IP real y cookies `Secure` incorrectas | Medio | Caché inicializada a `-inf`; prueba `test_proxies_de_confianza_disponibles_justo_tras_encender_la_maquina` (RNF-02). |
| La consola cargaba sus fuentes de Google Fonts: Google recibía la IP, el navegador y la hora de cada acceso de cada analista | Bajo (privacidad) | Fuentes autoalojadas (`@fontsource`, OFL-1.1); CSP de backend y gateway sin dominios de Google; prueba de la consola y paso de CI que fallan si vuelven. |
| La CSP del gateway nginx bloqueaba el script de arranque de `index.html` (inline) y los estilos que inyectan MUI/Emotion: la consola se veía distinta en producción | Bajo | Script movido a `boot-errors.js` (`script-src 'self'` sigue sin `unsafe-inline`); `style-src` admite estilos inline, que necesita React. Verificado en Chromium con la CSP real: 0 violaciones. |
| `sanitizePlainText` pasaba el chat por DOMPurify: no protegía nada (React ya pinta texto) y mutilaba mensajes legítimos (`if (a<b && c>d)` → `if (ad)`) | Bajo | Se conserva el texto y se eliminan los caracteres invisibles de reordenación bidi (CVE-2021-42574, «Trojan Source») y de control; DOMPurify queda para HTML. Pruebas en `sanitize.test.tsx`. |
| `reset_admin.py` solo aceptaba la contraseña como argumento (queda en el historial del shell y en `ps`) | Bajo | Sin argumento la pide sin eco y con confirmación. |

## Auditoría de dependencias e imágenes

Se repite con `bash scripts/security_audit.sh` y, desde el 01/10/2026, automáticamente en la integración continua (`.github/workflows/ci.yml`: `pip-audit` y `npm audit` en cada cambio y cada lunes). Última ejecución manual: **26/09/2026**.

| Herramienta | Alcance | Hallazgos iniciales | Tras la corrección |
|---|---|---|---|
| `pip-audit` | 84 dependencias Python del backend | 11 paquetes vulnerables (Starlette, PyJWT, cryptography, Pillow, python-multipart, urllib3, idna, anyio, click, msgpack, pydantic-settings) | **0** · actualizados a versiones corregidas; 56/56 pruebas en verde |
| `npm audit` | 535 paquetes de la consola (incl. desarrollo) | 26 (1 crítico, 21 altos): DOMPurify, react-router, Vite, tar, Electron… | **0** · `npm audit fix` sin saltos de versión mayor |
| Trivy | Imagen del backend (Debian 13) | 44 altos en paquetes del sistema base | 44 · **sin parche publicado por Debian**; el Dockerfile aplica `apt-get upgrade` para recogerlos al reconstruir |
| Trivy | Imagen de la consola | 47 altos y 2 críticos (Node 20 sin soporte, OpenSSL, npm interno, paquetes antiguos) | **0** · base Node 22 LTS, `npm ci` con lockfile y Vite 7 (su `esbuild` 0.28 ya está compilado con un Go corregido) |

**`esbuild` (resuelto):** la versión que traía Vite 6 estaba compilada con Go 1.23 (22 avisos). Se migró a Vite 7.3.6 y `@vitejs/plugin-react` 5, que usan `esbuild` 0.28; la consola se verificó en escritorio y móvil.

**Revisión del 23/12/2026:** la auditoría automática llevaba en rojo desde el 15/12/2026. `pip-audit` y `npm audit` vuelven a dar **0**.

- **Vite 7.3.8**: corrige una ejecución remota de código en el servidor de desarrollo, el que sirve la consola en el `docker-compose.yml` por defecto. **Reconstruye cualquier instalación en marcha**: `docker compose --profile labs up -d --build`.
- **37 paquetes de Python que nadie importaba**, eliminados (entre ellos Pillow y filelock, que tenían avisos): el backend pasa de 81 a 45 dependencias.
- `plist`, `semver` y `minimatch` fijados a versiones corregidas mediante `overrides`.

### Cambios de cadena de suministro aplicados

- **PyMuPDF eliminado**: no se usaba y su licencia AGPL-3.0 es incompatible con la GPLv2 del proyecto.
- **react-leaflet sustituido por Leaflet**: su licencia Hippocratic-2.1 añade restricciones de uso; de paso, las ventanas del mapa se construyen con nodos DOM y no con HTML.
- **Versiones fijadas**: `npm ci` con `package-lock.json` (antes `npm install` sin lockfile, no reproducible), Ollama `0.34.4` y Cowrie por digest (antes `latest`).
- **Node 22 LTS** en la consola: Node 20 dejó de tener soporte el 30/04/2026.

Inventario de licencias de terceros: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Controles principales

- Autenticación JWT en cookies `HttpOnly`/`SameSite` (y `Secure` por HTTPS), revocación y rotación de *refresh*.
- Autorización por rol en el servidor; mensajes directos solo para sus participantes.
- CSRF de doble cookie; verificación de origen en el WebSocket.
- IP real solo desde proxies de confianza; límites de peticiones por IP.
- Validación de entradas con Pydantic y neutralización de HTML.
- Auditoría de escrituras sin cuerpos; historial por incidente.
- Informes con huella SHA-256 verificable.
- IA local: ningún dato del SOC sale de la máquina.
- Acceso remoto solo por HTTPS a través de la VPN, con los puertos de Docker cerrados a la VPN.
