# Changelog — Valhalla SOC

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

---

## [Sin publicar] — 2026-12-23 — Detección comprobada, consola honesta y demo pública

### 🔴 Actualizar cuanto antes
- **Vite 7.3.8**: la versión anterior tenía una vulnerabilidad crítica de ejecución remota de código en el servidor de desarrollo, que es el que sirve la consola en el `docker-compose.yml` por defecto. En una instalación en marcha: `docker compose --profile labs up -d --build`.

### 🍯 Honeypot
- **La shell simulada fallaba tras cada acceso**: `cowrie.cfg` apuntaba a un `fs.pickle` que no existe en la imagen. No se registraba ningún comando y lo que tecleaba el atacante se guardaba como usuario y contraseña. Comprobado ahora por SSH y por Telnet.
- **El señuelo ya no se delata**: el saludo SSH anunciaba Ubuntu y la shell respondía Debian. Fuera también las opciones que Cowrie ignoraba.

### 🛡️ Detección
- **Cuatro reglas corregidas** (100103, 100121, 100160 y 100700): no saltaban con el formato real de Cowrie o saltaban de más («cat» contaba como «at»).
- **`scripts/test_rules.sh`**: 24 ataques contra el motor real de Wazuh, también en la integración continua.
- **Técnicas ATT&CK**: con dos técnicas en la misma regla, la segunda salía con el código de la primera (Brute Force como T1078) en el SIEM, los informes y la capa de Navigator.
- **Ráfagas**: el webhook del manager contaba para el límite de escrituras por IP. Con más de 60 alertas por minuto quedaba fuera cinco minutos y esas alertas se perdían, justo durante un ataque. Ahora solo quedan exentas las peticiones que traen el secreto.

### 🖥️ Consola
- **Un SIEM caído ya no parece «0 alertas»**: la API responde 503 y la consola lo avisa y muestra «—».
- **Una sola escala de severidad** (12 / 9 / 5) en panel, SIEM, monitores e informes.
- **Bloqueo**: IOC e Inteligencia pasan primero por Wazuh; el botón de lista blanca daba siempre error; desbloquear avisa si Wazuh no lo confirma.
- **Mapa de ataques** rehecho, con ventanas de 1 h, 24 h y 7 días y geolocalización local (GeoLite2 del indexador).
- **Inglés completo** en Honeypots, Runbooks, Sistema, Usuarios, invitaciones e informes ejecutivo y GRC. Una prueba impide añadir un texto sin traducción.
- **SIEM**: la descripción de la alerta quedaba en 40 píxeles en ventanas medianas; en móvil no se veían las técnicas ni los atacantes.
- Barra lateral por secciones, «Acerca de» con el equipo, intro que se puede saltar, respeto al movimiento reducido y tema aplicado antes de pintar, sin parpadeo.
- La consola carga la mitad: el paquete principal pasa de 500 a 230 KB comprimidos.

### ▶️ Demo pública
- **[Consola completa en el navegador](https://heindall92.github.io/Proyecto-Master-Ciberseguridad-Evolve-Yoandy/)**, sin instalar nada: 770 alertas de ejemplo, IP reservadas para documentación y países ficticios. `npm run build:demo` la compila y `.github/workflows/demo.yml` la comprueba y la publica.

### 🔒 Dependencias
- **Backend**: 37 paquetes que no usaba nadie, fuera (de 81 a 45). `pip-audit` y `npm audit`, sin avisos.

### 🧪 Pruebas
- Backend **89/89**, consola **78/78**, reglas **24/24** y recorrido de la demo en navegador real.

## [Sin publicar] — 2026-12-04 — Auditoría de dependencias en verde

### 🔒 Dependencias
- **Backend**: `filelock` 3.29.0 → 4.2.1 y `msgpack` 1.2.1 → 1.2.3 (dependencias de `pip-audit` vía CacheControl; 10 CVE). `pip-audit` queda limpio y la suite pasa igual: **62/62**.
- **Consola de escritorio**: Electron 41 → **45.6.1** (avisos altos en toda la rama ≤ 42.11.15). `electron-main.js` solo usa `BrowserWindow` básico y no necesita cambios.
- **`tar` forzado a 8.1.2** con `overrides`: electron-builder y node-gyp siguen pidiendo `tar@^7`, y toda la rama 7 tiene avisos altos sin parche. Solo afecta a la herramienta de empaquetado, no a la consola web.
- `npm audit fix` sin cambios de versión mayor (DOMPurify, react-router, undici, cross-spawn, fast-uri). Quedan 6 avisos moderados de electron-builder que el CI no bloquea (umbral: alto).

## [Sin publicar] — 2026-10-23 — Backend por módulos

### 🧱 Arquitectura
- **`backend/app/main.py` pasa de 3.449 a ~90 líneas**: solo crea la app, aplica el middleware y une los routers.
- **`routers/`**: los 110 endpoints, agrupados por dominio (auth, users, incidents, siem, intel, reports, chat, settings), con las mismas rutas y nombres (comprobado contra la tabla de rutas anterior).
- **`services/`**: lógica compartida (incidentes y monitores, firewall, invitaciones, claves de API, IA del chat, informes, tareas en segundo plano); `realtime.py`, `startup.py`, `migrations.py`, `middlewares.py` y `limits.py` aparte.
- El código se movió sin reescribirlo (división automática por el árbol sintáctico) y la suite pasa igual: **62/62**.

### 🧹 Repositorio
- **Eliminados** los scripts sueltos que nada usaba (`create_dashboards.py`, `setup_monitors.py`, `setup_reports.py`, `backend/check_cowrie_status.py`, `scripts/verify_local_stack.py`, `scripts/purge_backend_probes.py`, `scripts/backup_db.ps1`), `docs/historico/` (informes y planes antiguos; siguen en el historial de git) `honeypot/`, la copia autónoma de Cowrie (el SOC usa `cowrie_config/`), e `integrations/hermes/`, la integración con el agente Hermes, que no llegó a usarse.
- **Dependencias**: Pillow 13.0.0, certifi 2026.10.19, vite y DOMPurify parcheados por avisos nuevos de `pip-audit` y `npm audit`.

---

## [Sin publicar] — 2026-10-01 — Integración continua, tipos a cero y documentación al día

### 🔁 Integración continua
- **Nuevo** `.github/workflows/ci.yml` en cada *push* y *pull request*: lint de errores graves (ruff) y pytest del backend con la matriz de trazabilidad en el resumen del job; tipos, pruebas y build de la consola; `pip-audit` y `npm audit`; build de las imágenes Docker del backend y del gateway. La auditoría se repite cada lunes.
- **Eliminado** `security.yml`: ejecutaba `tests/test_security.py`, que ya no existía.

### 🧪 Pruebas
- **Backend: 57 → 62.** Nueva `test_lifespan.py` (arranque idempotente, producción sin admin no arranca, apagado que no pierde auditorías, tarea colgada que no bloquea, proxies de confianza tras encender la máquina). La prueba de logout ahora reutiliza la cookie «robada» desde otro cliente (antes pasaba aunque no se revocara nada).
- **Consola: 0 → 56** con Vitest y Testing Library (`npm test`): saneado XSS, cliente de la API (CSRF, una sola renovación de sesión concurrente), stores, `HoldButton`, avisos y privacidad (sin recursos de terceros).

### 🛠️ Correcciones
- **Tipos:** 3 → 0 errores de `tsc` (`rank` → `security_rank` en el modo sin conexión; `lang` sobrante en Honeypots y Runbooks).
- **FastAPI:** `@app.on_event("startup")` (obsoleto) → `lifespan`, con apagado ordenado: cancela la sincronización con Wazuh, da 5 s a las tareas pendientes (auditoría) y cierra el pool de la BD. Las tareas en segundo plano guardan referencia (asyncio podía recolectarlas a medias).
- **IP real:** la caché de proxies de confianza quedaba vacía 5 minutos tras encender la máquina.
- **Chat:** dejaba de mutilar mensajes con `<`/`>`; elimina caracteres bidi («Trojan Source»).
- **Traducción de alertas:** fallaba con descripciones con paréntesis (se construía un `RegExp` sin escapar).
- **Informes en el menú:** ya no se ofrecen al reportero ni al lector, a los que el backend responde 403.
- **Login:** «¿Primera vez? Ver manual» abría otra copia de la consola; ahora abre el manual.
- **Gateway:** la CSP de nginx bloqueaba el script de arranque y los estilos inline.

### 🔒 Seguridad y privacidad
- **Fuentes autoalojadas** (`@fontsource`, OFL-1.1): la consola ya no pide nada a Google Fonts; CSP sin dominios de Google.
- **PyJWT** 2.13.0 → 2.15.1 y **urllib3** 2.7.0 → 2.8.0 (CVE publicadas tras la revisión del 26/09).
- **Dockerfiles del gateway** (`nginx/Dockerfile`, `frontend/Dockerfile.prod`): Node 22 LTS y `npm ci` con lockfile.
- `reset_admin.py` pide la contraseña sin eco si no se pasa como argumento.

### 📝 Documentación
- `MANUAL.md` 2.0, `docs/INSTALACION_PRIMERA_VEZ.md` y `docs/MANUAL_ACCESO.md` reescritos según el producto actual (ya no `admin/admin`, Ollama en el host ni Node 18).
- README, SECURITY.md, THIRD_PARTY_NOTICES.md, requisitos, matriz de trazabilidad y memoria (PDF y Word) regenerados con las cifras nuevas.

---

## [0.1.0] — 2026-05-01 — Fase 0: Higienización del Repositorio

### 🔒 Seguridad
- **Eliminado** `credenciales.txt` con contraseñas en texto plano.
- **Eliminadas** credenciales visibles (`admin / Valhalla2026!`) del formulario de login (`AppCore.tsx`).
- **Creado** `.env.example` con todas las variables de entorno requeridas.
- **Hardening** `backend/app/settings.py`: migración a `pydantic-settings` con validación `RuntimeError` si faltan secretos en producción.
- **Actualizado** `.gitignore` para excluir `.env`, backups, caches, y archivos sensibles.

### 🧹 Limpieza de Código
- **Eliminado** `frontend/app/src/ui/DashboardTest.tsx` (componente muerto).
- **Consolidados** endpoints duplicados en `backend/app/main.py`:
  - `GET /api/agents` — fusionados en uno solo con campos `version` + `lastKeepAlive`.
  - `DELETE /api/tickets/{id}` — eliminada la versión sin protección `admin`.
  - Eliminadas 3 rutas de agentes duplicadas (`packages`, `ports`, `vulnerabilities`).

### 📝 Logging
- **Creado** logger centralizado del frontend (`frontend/app/src/lib/logger.ts`).
  - Silencia automáticamente `console.*` en builds de producción (`import.meta.env.DEV`).
- **Migrados** todos los `console.log/warn/error` en **12 archivos** del frontend:
  - `AppCore.tsx`, `AnalystWorkspace.tsx`, `audio.ts`
  - `DashboardSuperFinal.tsx`, `UsersView.tsx`, `ThreatMapView.tsx`
  - `ThreatIntelView.tsx`, `SiemView.tsx`, `RunbooksView.tsx`
  - `LSAMonitorView.tsx`, `CowrieView.tsx`, `AssetsView.tsx`
  - `reportApi.ts`

### 🛠️ DevOps
- **Creado** `Makefile` con comandos: `dev`, `lint`, `fmt`, `test`, `clean`, `install`.
- **Creado** `.pre-commit-config.yaml` con hooks: trailing whitespace, ruff (lint+format), detect-secrets, private-key scanner.

### 🔀 UX
- Placeholder "CONSTRUCCIÓN EN PROCESO" reemplazado por pantalla 404 profesional con botón de retorno.
- Enlace de login redirige a manual en lugar de mostrar credenciales.

---

## [Unreleased] — 2026-05-15

### Documentación
- **Nuevo** `docs/historico/AUDITORIA_CIBERSEGURIDAD_2026-05-15.md` — auditoría OWASP/API (hallazgos críticos a altos).
- **Nuevo** `docs/historico/INFORME_MEJORAS_UI_TEMAS_2026-05-15.md` — multitema, formularios, threat map, runbooks, honeypot.

### UI / UX
- Sistema multitema GREEN / CYAN / AMBER / PURPLE en modo oscuro y claro (`light-theme-overrides.css`).
- Formularios y modales alineados al esquema activo (fix bordes/hover verdes en CYAN+).
- Workspace: modal crear incidente, drawer, filtros y stats con clases HUD.
- Intro cinemática, Cowrie, Threat Map, SIEM i18n, Monitores, Perfil — cohesionados al HUD.

### Backend / Ops
- Threat map geo desde OpenSearch; seed de runbooks; sync alertas Wazuh.
- Contenedor atacante Kali (`attack-loop.sh`, perfil `labs` en compose).

### Seguridad (pendiente remediación)
- Ver informe ciber — Fase 1: auth en LSA/webhook/WS, admin bootstrap, offline mode.

---

## [Unreleased] — Fase 1: Hardening de Backend

### Planeado
- Migración de `print()` a `structlog` en `backend/app/main.py`.
- Implementación de RBAC granular con decorador `@require_role()`.
- Rate limiting por endpoint sensible.
- Validación de inputs con Pydantic v2 strict mode.
