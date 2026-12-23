from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
import base64
import binascii
import re

from pydantic import BaseModel, Field, field_validator, model_validator, ConfigDict, AliasChoices

def _sanitize_html(v: str | None) -> str | None:
    if v is None: return v
    return re.sub(r'<[^>]+>', '', v).strip()


Severity = Literal["low", "medium", "high", "critical"]
TicketStatus = Literal["open", "in_progress", "escalated", "resolved", "closed"]
TicketClassification = Literal["true_positive", "false_positive", "benign"]


class Page(BaseModel):
    limit: int = Field(ge=1, le=200, default=50)
    offset: int = Field(ge=0, default=0)


class EventIn(BaseModel):
    timestamp: datetime | None = None
    source_ip: str | None = None
    attack_type: str | None = None
    payload: dict[str, Any] | None = None
    raw_log: dict[str, Any]


class EventOut(BaseModel):
    id: int
    timestamp: datetime
    source_ip: str | None
    attack_type: str | None
    payload: dict[str, Any] | None
    raw_log: dict[str, Any]


class AlertIn(BaseModel):
    event_id: int | None = None
    severity: str = Field(default="medium")
    rule_id: str | None = None
    description: str | None = None
    timestamp: datetime | None = None
    raw_alert: dict[str, Any]


class AlertOut(BaseModel):
    id: int
    event_id: int | None
    severity: str
    rule_id: str | None
    description: str | None
    timestamp: datetime
    raw_alert: dict[str, Any]


class AnalysisOut(BaseModel):
    alert_id: int
    attack_type: str
    severity: Severity
    summary: str
    recommended_action: str
    created_at: datetime | None = None


# --- Auth & Users ---

class UserBase(BaseModel):
    username: str
    role: str = "analista"
    security_rank: str = "L1 Analyst"
    email: str | None = None
    avatar_url: str | None = None

class UserCreate(UserBase):
    # Sin contraseña = el usuario la elige con el enlace de invitación
    password: str | None = None

class UserUpdate(BaseModel):
    username: str | None = None
    email: str | None = None
    role: str | None = None
    security_rank: str | None = None
    password: str | None = None
    # Obligatoria cuando un usuario cambia su propia contraseña.
    current_password: str | None = None
    avatar_url: str | None = None

class UserIn(UserBase):
    password: str

class UserOut(UserBase):
    id: int
    email: str | None = None
    created_at: datetime
    tailscale_login: str | None = None


class InviteCreate(BaseModel):
    tailscale: bool = True


class InviteToken(BaseModel):
    token: str = Field(min_length=20, max_length=128)


class InviteActivate(InviteToken):
    password: str = Field(min_length=8, max_length=128)

class PasswordReset(BaseModel):
    new_password: str

class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int = 0

class LoginRequest(BaseModel):
    username: str
    password: str


# --- Agents (Wazuh Proxy) ---

class AgentEnrollIn(BaseModel):
    name: str
    os: Literal["linux", "windows"] = "linux"
    group: str = "default"

class AgentEnrollOut(BaseModel):
    ok: bool
    id: str | None = None
    key: str | None = None
    error: str | None = None

class AgentOut(BaseModel):
    id: str
    name: str
    ip: str | None
    os: str | None
    status: str
    type: str
    agent: str
    group: Any | None = None


# --- Tickets (Incident Management) ---

class TicketCreate(BaseModel):
    title: str = Field(..., max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    severity: Severity = "medium"
    category: str | None = Field(default=None, max_length=100)
    source_ip: str | None = Field(default=None, max_length=45)
    affected_asset: str | None = Field(default=None, max_length=100)
    affected_user: str | None = Field(default=None, max_length=100)
    mitre_technique: str | None = Field(default=None, max_length=20)
    wazuh_alert_id: str | None = Field(default=None, max_length=100)
    assigned_to_id: int | None = None

    @field_validator("source_ip")
    @classmethod
    def validate_ip(cls, v: str | None):
        if not v: return v
        if not re.match(r"^(\d{1,3}\.){3}\d{1,3}$", v): raise ValueError("Invalid IPv4 format")
        if any(not (0 <= int(o) <= 255) for o in v.split(".")): raise ValueError("IPv4 octets out of range")
        return v

    @field_validator("mitre_technique")
    @classmethod
    def validate_mitre(cls, v: str | None):
        if not v: return v
        if not re.match(r"^T\d{4}(?:\.\d{3})?$", v): raise ValueError("Invalid MITRE technique")
        return v

    @field_validator("description", "title", "category", "affected_asset", "affected_user")
    @classmethod
    def sanitize_html(cls, v: str | None):
        return _sanitize_html(v)

class TicketUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    severity: Severity | None = None
    status: TicketStatus | None = None
    category: str | None = Field(default=None, max_length=100)
    source_ip: str | None = Field(default=None, max_length=45)
    affected_asset: str | None = Field(default=None, max_length=100)
    affected_user: str | None = Field(default=None, max_length=100)
    mitre_technique: str | None = Field(default=None, max_length=20)
    assigned_to_id: int | None = None
    analysis_notes: str | None = Field(default=None, max_length=5000)
    resolution_notes: str | None = Field(default=None, max_length=5000)

    @field_validator("source_ip")
    @classmethod
    def validate_ip(cls, v: str | None):
        if not v: return v
        if not re.match(r"^(\d{1,3}\.){3}\d{1,3}$", v): raise ValueError("Invalid IPv4 format")
        if any(not (0 <= int(o) <= 255) for o in v.split(".")): raise ValueError("IPv4 octets out of range")
        return v

    @field_validator("mitre_technique")
    @classmethod
    def validate_mitre(cls, v: str | None):
        if not v: return v
        if not re.match(r"^T\d{4}(?:\.\d{3})?$", v): raise ValueError("Invalid MITRE technique")
        return v

    @field_validator("description", "title", "category", "affected_asset", "affected_user", "analysis_notes", "resolution_notes")
    @classmethod
    def sanitize_html(cls, v: str | None):
        return _sanitize_html(v)

class TicketAssign(BaseModel):
    assigned_to_id: int

class TicketResolve(BaseModel):
    resolution_notes: str = Field(..., min_length=1, max_length=5000)
    status: TicketStatus = "resolved"
    classification: TicketClassification | None = None

    @field_validator("resolution_notes")
    @classmethod
    def sanitize_html(cls, v: str):
        return _sanitize_html(v) or ""

class TicketAnalysis(BaseModel):
    analysis_notes: str = Field(..., max_length=5000)

    @field_validator("analysis_notes")
    @classmethod
    def sanitize_html(cls, v: str):
        return _sanitize_html(v) or ""

class TicketOut(BaseModel):
    id: int
    title: str
    description: str | None = None
    severity: str
    status: str
    category: str | None = None
    source_ip: str | None = None
    affected_asset: str | None = None
    affected_user: str | None = None
    mitre_technique: str | None = None
    wazuh_alert_id: str | None = None
    assigned_to_id: int | None = None
    reporter_id: int | None = None
    assignee_username: str | None = None
    reporter_username: str | None = None
    ai_summary: str | None = None
    ai_recommendation: str | None = None
    analysis_notes: str | None = None
    resolution_notes: str | None = None
    created_at: datetime
    updated_at: datetime
    resolved_at: datetime | None = None
    classification: str | None = None
    evidence: list[EvidenceOut] = []
    alerts: list[TicketAlertOut] = []

class EvidenceOut(BaseModel):
    id: int
    ticket_id: int
    filename: str
    file_size: int
    content_type: str | None
    sha256: str | None = None
    uploaded_by_username: str | None = None
    created_at: datetime


class TicketAlertOut(BaseModel):
    id: int
    alert_id: str
    rule_id: str | None = None
    rule_level: int | None = None
    description: str | None = None
    source_ip: str | None = None
    agent_name: str | None = None
    alert_timestamp: str | None = None
    created_at: datetime


class TicketEventOut(BaseModel):
    id: int
    kind: str
    message: str
    username: str | None = None
    created_at: datetime


class TicketCommentIn(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)

    @field_validator("text")
    @classmethod
    def sanitize_html(cls, v: str):
        return _sanitize_html(v) or ""


class AlertToTicketIn(BaseModel):
    """Alerta de Wazuh que el analista escala a incidente (se correlaciona con uno abierto si procede)."""
    alert_id: str = Field(..., min_length=1, max_length=255)
    rule_id: str | None = Field(default=None, max_length=32)
    rule_level: int | None = Field(default=None, ge=0, le=16)
    description: str | None = Field(default=None, max_length=1000)
    source_ip: str | None = Field(default=None, max_length=45)
    agent_name: str | None = Field(default=None, max_length=128)
    timestamp: str | None = Field(default=None, max_length=64)
    severity: Severity = "medium"
    mitre_technique: str | None = Field(default=None, max_length=20)

    @field_validator("source_ip")
    @classmethod
    def validate_ip(cls, v: str | None):
        if not v: return None
        if not re.match(r"^(\d{1,3}\.){3}\d{1,3}$", v) or any(not (0 <= int(o) <= 255) for o in v.split(".")):
            raise ValueError("Invalid IPv4 format")
        return v

    @field_validator("mitre_technique")
    @classmethod
    def validate_mitre(cls, v: str | None):
        if not v: return None
        return v if re.match(r"^T\d{4}(?:\.\d{3})?$", v) else None

    @field_validator("description", "agent_name")
    @classmethod
    def sanitize_html(cls, v: str | None):
        return _sanitize_html(v)


# ─────────────────────────────────────────────────────────────────────────────
# RUNBOOKS - Procedimientos operativos estándar
# ─────────────────────────────────────────────────────────────────────────────

class RunbookStep(BaseModel):
    text: str = Field(..., min_length=1, max_length=600)
    command: str | None = Field(default=None, max_length=600)

    @field_validator("text", "command")
    @classmethod
    def strip_html(cls, v: str | None) -> str | None:
        return _sanitize_html(v) if v else v


RunbookCategory = Literal["intrusion", "malware", "phishing", "ransomware", "ddos", "data_breach", "insider_threat", "other"]


class RunbookIn(BaseModel):
    # Validado (antes aceptaba cualquier contenido y longitud)
    name: str = Field(..., min_length=3, max_length=128)
    category: RunbookCategory
    description: str = Field(..., min_length=1, max_length=2000)
    identification_steps: list[RunbookStep] = Field(default_factory=list, max_length=30)
    containment_steps: list[RunbookStep] = Field(default_factory=list, max_length=30)
    eradication_steps: list[RunbookStep] = Field(default_factory=list, max_length=30)
    recovery_steps: list[RunbookStep] = Field(default_factory=list, max_length=30)
    post_mortem_steps: list[RunbookStep] = Field(default_factory=list, max_length=30)
    severity_applicable: Literal["all", "low", "medium", "high", "critical"] = "all"

    @field_validator("name", "description")
    @classmethod
    def clean(cls, v: str) -> str:
        return _sanitize_html(v) or ""


class RunbookOut(BaseModel):
    id: int
    name: str
    category: str
    description: str
    identification_steps: list[Any]
    containment_steps: list[Any]
    eradication_steps: list[Any]
    recovery_steps: list[Any]
    post_mortem_steps: list[Any]
    severity_applicable: str
    is_active: bool
    created_by_id: int | None = None
    created_at: datetime
    updated_at: datetime


# ─────────────────────────────────────────────────────────────────────────────
# GEOLOCATION - Datos geográficos para Threat Map
# ─────────────────────────────────────────────────────────────────────────────

class GeoLocation(BaseModel):
    ip: str
    country: str
    country_code: str
    city: str
    isp: str
    lat: float
    lon: float
    count: int = 1


class ThreatMapData(BaseModel):
    attacks: list[GeoLocation]
    countries: list[dict]
    total_attacks: int

class AuditLogOut(BaseModel):
    id: int
    user_id: int | None
    username: str | None
    action: str
    route: str
    ip_address: str | None
    payload: dict | None = None
    timestamp: datetime

class SystemSettingIn(BaseModel):
    key: str
    value: str
    is_sensitive: bool = False

class SystemSettingOut(BaseModel):
    key: str
    value: str  # los sensibles se devuelven enmascarados
    is_sensitive: bool
    updated_at: datetime | None = None
    source: str = "db"  # "db" (guardado en Ajustes) o "env" (valor por defecto del .env)

class MonitorOut(BaseModel):
    id: int
    name: str
    description: str | None
    enabled: bool
    threshold: int
    severity_floor: str
    rule_id_pattern: str | None
    updated_at: datetime

class MonitorUpdate(BaseModel):
    # Validado: los monitores deciden qué alertas se escalan a incidente
    enabled: bool | None = None
    threshold: int | None = Field(default=None, ge=1, le=10000)
    severity_floor: Severity | None = None


# --- IOC / Threat Intel ---

IocType = Literal["ip", "domain", "hash", "url"]
IocStatus = Literal["watchlist", "blocked", "whitelist", "cleared", "investigating"]


class IocCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    value: str = Field(..., min_length=1, max_length=512)
    ioc_type: IocType
    malicious_score: int = Field(default=0, ge=0, le=100)
    total_engines: int = Field(default=0, ge=0, le=200)
    country: str | None = Field(default=None, max_length=80)
    asn: str | None = Field(default=None, max_length=32)
    as_owner: str | None = Field(default=None, max_length=200)
    tags: list[str] = Field(default_factory=list, max_length=20)
    status: IocStatus = "watchlist"
    vt_report: dict[str, Any] | None = None

    @field_validator("value")
    @classmethod
    def strip_value(cls, v: str) -> str:
        return v.strip()

    @field_validator("asn", mode="before")
    @classmethod
    def asn_as_text(cls, v: Any) -> Any:
        """VirusTotal da el ASN como número; exigir texto rechazaba con 422 cualquier IP con ASN."""
        return str(v) if isinstance(v, int) else v


class IocUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: IocStatus | None = None
    analyst_notes: str | None = Field(default=None, max_length=5000)
    related_ticket_id: int | None = None
    tags: list[str] | None = None
    vt_report: dict[str, Any] | None = None
    malicious_score: int | None = Field(default=None, ge=0, le=100)


# --- Firewall / Active Response (Fase 1) ---


class FirewallBlockIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ip: str = Field(..., min_length=7, max_length=45)
    timeout: int | None = Field(default=None, ge=0, le=604800)  # 0 = permanente, máx 7 días
    reason: str | None = Field(default=None, max_length=255)


class FirewallUnblockIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ip: str = Field(..., min_length=7, max_length=45)


class TriageRequest(BaseModel):
    """Contexto de alerta para el triage IA estructurado (Fase 3)."""
    model_config = ConfigDict(extra="forbid")

    description: str = Field(..., min_length=1, max_length=2000)
    source_ip: str | None = Field(default=None, max_length=45)
    full_log: str | None = Field(default=None, max_length=8000)
    rule_id: int | None = None
    rule_level: int | None = Field(default=None, ge=0, le=16)


class SocialPostIn(BaseModel):
    """CVEs seleccionadas para que la IA redacte el post (Fase 5). Vacío = top recientes."""
    model_config = ConfigDict(extra="forbid")

    cve_ids: list[str] = Field(default_factory=list, max_length=20)


class PlaybookActionIn(BaseModel):
    """Acción ejecutable de un playbook/runbook (SOAR ligero, Fase 3).

    El humano aprueba la acción (un clic en la UI) y el backend la ejecuta de verdad,
    con auditoría. Solo acciones seguras y reversibles; nada irreversible automático.
    """
    model_config = ConfigDict(extra="forbid")

    action: Literal["block_ip", "unblock_ip", "create_ticket", "add_ioc", "enrich_ip"]
    ip: str | None = Field(default=None, max_length=45)
    title: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    severity: str | None = Field(default=None, max_length=20)
    runbook_id: int | None = None


# Adjuntos del chat: tipos permitidos y tamaño máximo (el contenido viaja como data: URL en base64)
CHAT_ATTACHMENT_TYPES = {
    "image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf", "text/plain", "text/csv",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}
CHAT_ATTACHMENT_MAX_BYTES = 2 * 1024 * 1024
_CTRL_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


class ChatAttachment(BaseModel):
    """Adjunto validado: antes era un dict libre y `data` acababa en href/src/window.open (XSS con javascript:)."""
    name: str = Field(..., min_length=1, max_length=120)
    type: str
    size: int = Field(..., ge=0, le=CHAT_ATTACHMENT_MAX_BYTES)
    data: str = Field(..., max_length=CHAT_ATTACHMENT_MAX_BYTES * 4 // 3 + 200)

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        v = _CTRL_CHARS.sub("", re.sub(r"[\\/<>:\"|?*]", "_", v)).strip()
        if not v:
            raise ValueError("Nombre de archivo no válido")
        return v

    @field_validator("type")
    @classmethod
    def allowed_type(cls, v: str) -> str:
        if v not in CHAT_ATTACHMENT_TYPES:
            raise ValueError("Tipo de archivo no permitido en el chat")
        return v

    @model_validator(mode="after")
    def check_data(self):
        prefix = f"data:{self.type};base64,"
        if not self.data.startswith(prefix):
            raise ValueError("El adjunto debe ser un data: URL en base64 del mismo tipo declarado")
        try:
            raw = base64.b64decode(self.data[len(prefix):], validate=True)
        except (binascii.Error, ValueError):
            raise ValueError("Contenido base64 no válido")
        if len(raw) > CHAT_ATTACHMENT_MAX_BYTES:
            raise ValueError("Adjunto demasiado grande (máx. 2 MB)")
        self.size = len(raw)
        return self


class ChatMessageIn(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str | None = Field(default=None, pattern=r"^[A-Za-z0-9_-]{1,64}$")
    text: str = Field(default="", max_length=4000)
    chat_id: str = Field(default="global", alias="chatId", pattern=r"^(global|dm:\d{1,10}-\d{1,10})$")
    mentions: list[str] = Field(default_factory=list, max_length=20)
    attachment: ChatAttachment | None = None

    @field_validator("text")
    @classmethod
    def sanitize_text(cls, v: str) -> str:
        return _CTRL_CHARS.sub("", _sanitize_html(v) or "")

    @field_validator("mentions")
    @classmethod
    def clean_mentions(cls, v: list[str]) -> list[str]:
        return list(dict.fromkeys(m for m in v if re.fullmatch(r"[A-Za-z0-9_.-]{1,64}", m)))

    @model_validator(mode="after")
    def not_empty(self):
        if not self.text and not self.attachment:
            raise ValueError("El mensaje está vacío")
        return self


class ChatMessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    id: str
    user_id: int = Field(..., validation_alias=AliasChoices("userId", "user_id"), serialization_alias="userId")
    username: str
    text: str | None = None
    timestamp: datetime
    chat_id: str = Field(..., validation_alias=AliasChoices("chatId", "chat_id"), serialization_alias="chatId")
    mentions: list[str] = Field(default_factory=list)
    attachment: dict[str, Any] | None = None



class AiSettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ollama_model: str | None = Field(default=None, max_length=80)
    ollama_temperature: float | None = Field(default=None, ge=0.0, le=2.0)


class VtKeyIn(BaseModel):
    api_key: str = Field(..., min_length=32, max_length=256)


class ReportGenerateIn(BaseModel):
    """Petición de informe al Centro de informes."""
    start: datetime
    end: datetime
    tlp: Literal["CLEAR", "GREEN", "AMBER", "RED"] = "AMBER"
    kind: Literal["soc", "executive", "technical"] = "soc"
    include_ai_summary: bool = True
