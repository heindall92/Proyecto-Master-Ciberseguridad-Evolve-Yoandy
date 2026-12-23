"""El SIEM frente al indexador: consultas válidas, fallos visibles y registro de IOC protegido
(RF-02, RF-13, RF-14, RNF-05, RNF-06)."""
import configparser
import json
import re
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx
import pytest
from sqlalchemy import select

from app import honeypot, hunting, opensearch_client as osc, report_builder as rb
from app.models import IOC
from app.threat_map import get_threat_map_data
from conftest import TestSessionLocal, client_as, now

REAL_MITRE = osc.get_mitre_coverage
REAL_DASHBOARD_STATS = osc.get_dashboard_stats  # conftest lo sustituye por un doble en cada prueba
GEO = {"8.8.8.8": {"country_name": "United States", "country_iso_code": "US", "location": {"lat": 37.7, "lon": -97.8}}}


@pytest.fixture
def indexer(monkeypatch):
    """Doble HTTP del Wazuh Indexer: guarda las consultas y responde lo que se le indique."""
    class Fake:
        def __init__(self):
            self.bodies, self.paths, self.aggs, self.status = [], [], {}, 200

        def handle(self, request: httpx.Request) -> httpx.Response:
            body = json.loads(request.content or b"{}")
            self.paths.append(request.url.path)
            if self.status != 200:
                return httpx.Response(self.status, json={"error": "simulado"})
            if request.url.path.endswith("_simulate"):
                docs = [{"doc": {"_source": {"ip": ip, **({"geo": GEO[ip]} if ip in GEO else {})}}}
                        for ip in (d["_source"]["ip"] for d in body["docs"])]
                return httpx.Response(200, json={"docs": docs})
            self.bodies.append(body)
            return httpx.Response(200, json={"hits": {"total": {"value": 0}, "hits": []}, "aggregations": self.aggs})

    fake = Fake()
    monkeypatch.setattr(osc, "_client", lambda: httpx.AsyncClient(base_url="http://indexer", transport=httpx.MockTransport(fake.handle)))
    monkeypatch.setattr(osc, "get_dashboard_stats", REAL_DASHBOARD_STATS)
    return fake


# ── Fallos visibles ──────────────────────────────────────────────────────────

@pytest.mark.asyncio
@pytest.mark.req("RNF-05")
@pytest.mark.parametrize("ruta", [
    "/api/wazuh/recent-alerts", "/api/wazuh/top-attackers", "/api/wazuh/alert-volume", "/api/threat-map",
    "/api/honeypot/overview", "/api/honeypot/sessions", "/api/hunting/run/top_commands", "/api/agents/vulnerability-summary",
])
async def test_con_el_indexador_caido_se_responde_503_y_no_una_lista_vacia(indexer, ruta):
    indexer.status = 500
    async with client_as("admin") as ac:
        r = await ac.get(ruta)
    assert r.status_code == 503 and "Indexer" in r.json()["detail"]


@pytest.mark.asyncio
@pytest.mark.req("RNF-05", "RF-14")
async def test_el_panel_no_dice_operativo_ni_cero_alertas_con_el_indexador_caido(indexer):
    indexer.status = 500
    async with client_as("admin") as ac:
        r = await ac.get("/api/dashboard")
    d = r.json()
    assert r.status_code == 200 and d["status"] == "degraded" and d["siem_available"] is False
    assert d["metrics"]["total_alerts_24h"] is None and d["metrics"]["critical_alerts"] is None
    assert d["metrics"]["tickets_open"] == 0  # los incidentes no dependen del indexador


@pytest.mark.asyncio
@pytest.mark.req("RF-10", "RNF-05")
async def test_el_informe_declara_que_faltan_las_alertas(indexer):
    indexer.status = 500
    limitations = []
    assert (await rb._alerts_section(now(), now(), limitations)) == {"available": False}
    assert limitations


# ── Consultas correctas ──────────────────────────────────────────────────────

@pytest.mark.asyncio
@pytest.mark.req("RF-14")
async def test_el_panel_respeta_la_ventana_pedida(indexer):
    async with client_as("admin") as ac:
        for hours in (1, 168):
            assert (await ac.get(f"/api/dashboard?hours={hours}")).json()["hours"] == hours
        assert (await ac.get("/api/dashboard?hours=0")).status_code == 422
    since = [b["query"]["bool"]["filter"][0]["range"]["@timestamp"]["gte"] for b in indexer.bodies]
    assert since[1] < since[0]


@pytest.mark.asyncio
@pytest.mark.req("RF-14")
async def test_los_histogramas_usan_intervalo_fijo_y_validan_la_entrada(indexer):
    async with client_as("admin") as ac:
        assert (await ac.get("/api/wazuh/alert-volume?hours=1&interval=5m")).status_code == 200
        assert (await ac.get("/api/wazuh/alert-volume?interval=0m")).status_code == 422
        assert (await ac.get("/api/wazuh/alert-volume?interval=1h;drop")).status_code == 422
    hist = indexer.bodies[0]["aggs"]["volume"]["date_histogram"]
    assert hist["fixed_interval"] == "5m" and "calendar_interval" not in hist


@pytest.mark.req("RF-11", "RF-14")
def test_ninguna_consulta_usa_el_subcampo_keyword():
    """La plantilla de Wazuh define sus textos como keyword, sin subcampo: «campo.keyword» nunca devuelve nada."""
    app = Path(osc.__file__).parent
    assert [f.name for f in app.rglob("*.py") if re.search(r"""["'](data|rule|agent)\.[\w.]+\.keyword["']""", f.read_text(encoding="utf-8"))] == []


@pytest.mark.asyncio
@pytest.mark.req("RF-14")
async def test_atacantes_unicos_une_las_ip_de_wazuh_y_de_cowrie(indexer):
    indexer.aggs = {"ips_wazuh": {"buckets": [{"key": "203.0.113.1", "doc_count": 1}]},
                    "ips_cowrie": {"buckets": [{"key": "203.0.113.1", "doc_count": 5}, {"key": "203.0.113.2", "doc_count": 5}, {"key": "unknown", "doc_count": 9}]}}
    assert (await osc.get_dashboard_stats(24))["unique_attackers"] == 2


@pytest.mark.asyncio
@pytest.mark.req("RF-14", "RF-10")
async def test_una_sola_escala_de_severidad(indexer):
    assert [osc.severity_for(n) for n in (0, 4, 5, 8, 9, 11, 12, 15)] == ["low", "low", "medium", "medium", "high", "high", "critical", "critical"]
    await osc.get_dashboard_stats(24)
    await rb._alerts_section(now(), now(), [])
    panel, informe = ({s: b["aggs"][s] for s in ("critical", "high", "medium", "low")} for b in indexer.bodies)
    assert panel == informe


@pytest.mark.asyncio
@pytest.mark.req("RF-11")
async def test_la_sesion_del_honeypot_muestra_su_duracion(indexer, monkeypatch):
    hit = {"_source": {"@timestamp": "t", "data": {"eventid": "cowrie.session.closed", "duration_ms": "9042"}, "rule": {"id": "100199", "level": 3}}}
    monkeypatch.setattr(osc, "_query", AsyncMock(return_value={"hits": {"hits": [hit]}}))
    assert (await honeypot.session_events("abcdef12"))[0]["detail"] == "9.0 s"


# ── Mapa sin terceros ────────────────────────────────────────────────────────

@pytest.mark.asyncio
@pytest.mark.req("RNF-06", "RNF-05")
async def test_el_mapa_ubica_las_ip_sin_salir_del_indexador(indexer):
    indexer.aggs = {"wazuh": {"buckets": []}, "cowrie": {"buckets": [
        {"key": "8.8.8.8", "doc_count": 30, "honeypot": {"doc_count": 30}}, {"key": "172.18.0.4", "doc_count": 7, "honeypot": {"doc_count": 7}}]}}
    d = await get_threat_map_data(24)
    by_ip = {a["ip"]: a for a in d["attacks"]}
    assert d["total_attacks"] == 37 and d["countries"] == [{"country": "US", "count": 30}, {"country": "XX", "count": 7}]
    assert by_ip["8.8.8.8"]["lat"] and by_ip["8.8.8.8"]["is_honeypot"] is True
    assert by_ip["172.18.0.4"]["country_code"] == "XX" and by_ip["172.18.0.4"]["lat"] == 0  # privada: no se inventa ubicación
    assert set(indexer.paths) == {"/wazuh-alerts-*/_search", "/_ingest/pipeline/_simulate"}


@pytest.mark.asyncio
@pytest.mark.req("RNF-05")
async def test_sin_ip_publicas_no_se_pregunta_por_ninguna(indexer):
    assert await osc.geolocate(["10.0.0.1", "no-es-ip", "127.0.0.1"]) == {} and indexer.paths == []


# ── Permisos y bloqueos ──────────────────────────────────────────────────────

async def _ioc(value: str, status: str, ioc_type: str = "ip") -> int:
    async with TestSessionLocal() as s:
        row = IOC(value=value, ioc_type=ioc_type, status=status, tags=[], malicious_score=0)
        s.add(row)
        await s.commit()
        return row.id


@pytest.mark.asyncio
@pytest.mark.req("RF-02")
@pytest.mark.parametrize("rol", ["lector", "reportero"])
async def test_lector_y_reportero_no_tocan_los_ioc_ni_sincronizan(indexer, rol):
    ioc = await _ioc("malo.example", "watchlist", "domain")
    async with client_as(rol) as ac:
        codigos = [
            (await ac.post("/api/ioc", json={"value": "203.0.113.5", "ioc_type": "ip", "status": "whitelist", "tags": ["whitelist-manual"]})).status_code,
            (await ac.patch(f"/api/ioc/{ioc}", json={"status": "cleared"})).status_code,
            (await ac.delete(f"/api/ioc/{ioc}")).status_code,
            (await ac.get("/api/wazuh/sync-alerts")).status_code,
        ]
        assert (await ac.get("/api/ioc")).status_code == 200  # leer sí
    assert codigos == [403] * 4


@pytest.mark.asyncio
@pytest.mark.req("RF-13", "RNF-05")
async def test_una_ip_no_se_marca_bloqueada_sin_pasar_por_wazuh(indexer):
    vigilada, bloqueada = await _ioc("203.0.113.6", "watchlist"), await _ioc("203.0.113.7", "blocked")
    async with client_as("analista") as ac:
        assert (await ac.post("/api/ioc", json={"value": "203.0.113.8", "ioc_type": "ip", "status": "blocked"})).status_code == 409
        assert (await ac.patch(f"/api/ioc/{vigilada}", json={"status": "blocked"})).status_code == 409
        assert (await ac.patch(f"/api/ioc/{bloqueada}", json={"status": "cleared"})).status_code == 409
        assert (await ac.delete(f"/api/ioc/{bloqueada}")).status_code == 409
        # Enriquecer una IP ya bloqueada y registrar dominios sí se permite
        assert (await ac.patch(f"/api/ioc/{bloqueada}", json={"analyst_notes": "visto en VT"})).status_code == 200
        assert (await ac.post("/api/ioc", json={"value": "malo.example", "ioc_type": "domain", "status": "blocked"})).status_code == 200


@pytest.mark.asyncio
@pytest.mark.req("RF-13", "RNF-05")
async def test_si_wazuh_no_confirma_el_desbloqueo_la_ip_sigue_bloqueada():
    await _ioc("203.0.113.9", "blocked")
    async with client_as("analista") as ac:
        with patch("app.main.wazuh.upload_cdb_list", new=AsyncMock(side_effect=Exception("caído"))):
            a = await ac.post("/api/firewall/unblock", json={"ip": "203.0.113.9"})
            b = await ac.post("/api/playbooks/execute", json={"action": "unblock_ip", "ip": "203.0.113.9"})
        async with TestSessionLocal() as s:
            assert (await s.execute(select(IOC.status))).scalar_one() == "blocked"
        with patch("app.main.wazuh.upload_cdb_list", new=AsyncMock(return_value={"error": 0})):
            c = await ac.post("/api/firewall/unblock", json={"ip": "203.0.113.9"})
    assert (a.status_code, b.status_code, c.status_code) == (502, 502, 200)


@pytest.mark.asyncio
@pytest.mark.req("RF-13")
async def test_la_lista_blanca_protege_la_ip_y_se_puede_retirar():
    """El botón «Lista blanca» daba siempre 422 (estado no admitido) y «Vigilar» también, si la IP traía ASN."""
    ip = "203.0.113.20"
    async with client_as("analista") as ac:
        r = await ac.post("/api/ioc", json={"value": ip, "ioc_type": "ip", "asn": 15169, "status": "whitelist", "tags": ["whitelist-manual"]})
        assert r.status_code == 200 and r.json()["asn"] == "15169"
        with patch("app.main.wazuh.upload_cdb_list", new=AsyncMock(return_value={"error": 0})):
            assert (await ac.post("/api/firewall/block", json={"ip": ip})).status_code == 409
            assert (await ac.patch(f"/api/ioc/{r.json()['id']}", json={"status": "watchlist"})).status_code == 200
            assert (await ac.post("/api/firewall/block", json={"ip": ip})).status_code == 200


@pytest.mark.req("RF-11")
def test_las_consultas_de_hunting_no_se_tragan_los_fallos():
    assert "_search(" not in Path(hunting.__file__).read_text(encoding="utf-8")


@pytest.mark.asyncio
@pytest.mark.req("RF-14", "RNF-05")
async def test_una_rafaga_de_alertas_no_deja_fuera_al_manager():
    async with client_as() as ac:
        async def alerta(secreto):
            return (await ac.post("/api/webhook/wazuh", json={"rule": {"level": 5, "description": "prueba", "id": "1"}, "data": {}},
                                  headers={"X-Valhalla-Webhook-Token": secreto} if secreto else {})).status_code
        assert {await alerta("test-webhook-secret") for _ in range(70)} == {200}
        # Sin el secreto o con uno falso el webhook conserva el límite…
        assert await alerta("no-es-el-secreto") == 401
        sin_secreto = [await alerta(None) for _ in range(70)]
        assert sin_secreto[0] == 401 and sin_secreto[-1] == 429
        # …y ni siquiera con esa IP bloqueada se pierde una alerta del manager
        assert await alerta("test-webhook-secret") == 200


@pytest.mark.asyncio
@pytest.mark.req("RF-02")
async def test_cada_tecnica_mitre_sale_con_su_propio_codigo(indexer):
    """Una regla con dos técnicas ponía a la segunda el código de la primera (Brute Force como T1078)."""
    def cubo(tid, n, ids, names, tactics):
        return {"key": tid, "doc_count": n, "max_level": {"value": 12}, "last_seen": {"value_as_string": "x"},
                "sample": {"hits": {"hits": [{"_source": {"rule": {"mitre": {"id": ids, "technique": names, "tactic": tactics}}}}]}}}
    dos = (["T1078", "T1110"], ["Valid Accounts", "Brute Force"], ["Persistence", "Credential Access"])
    indexer.aggs = {"techniques": {"buckets": [
        cubo("T1078", 7, *dos), cubo("T1110", 7, *dos), cubo("T1496", 1, ["T1496"], ["Resource Hijacking"], ["Impact"]),
        cubo("T9999", 1, ["T9999", "T1"], ["Solo una"], ["Impact"])]}}
    filas = {f["technique_id"]: f for f in await REAL_MITRE(24)}
    assert {k: f["technique"] for k, f in filas.items()} == {
        "T1078": "Valid Accounts", "T1110": "Brute Force", "T1496": "Resource Hijacking", "T9999": "T9999"}
    assert filas["T1496"]["tactics"] == ["Impact"] and filas["T1110"]["tactics"] == []


# ── Honeypot ─────────────────────────────────────────────────────────────────

def _cowrie_cfg() -> Path | None:
    ruta = Path(__file__).resolve().parents[2] / "cowrie_config" / "cowrie.cfg"
    return ruta if ruta.exists() else None


@pytest.mark.skipif(_cowrie_cfg() is None, reason="dentro del contenedor del backend no está la configuración de Cowrie")
def test_el_senuelo_no_se_delata():
    """El saludo SSH y «ssh -V» dicen el mismo sistema que la shell simulada (Debian 12), y no se
    fija un «filesystem» que la imagen no trae (dejaba al honeypot sin registrar comandos)."""
    cfg = configparser.ConfigParser()
    cfg.read(_cowrie_cfg(), encoding="utf-8")
    saludo = cfg["ssh"]["version"].removeprefix("SSH-2.0-")
    assert "Debian" in saludo and cfg["shell"]["ssh_version"].startswith(saludo)
    assert "filesystem" not in cfg["shell"]
