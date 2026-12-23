"""Origen de los ataques: IPs de Wazuh y Cowrie, con país y coordenadas (Threat Map)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from app import opensearch_client as osc


async def get_threat_map_data(hours: int = 24) -> dict[str, Any]:
    """Las 100 IPs con más eventos de la ventana. `country` es el código ISO («XX» si no se puede ubicar)."""
    since = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat()
    # data.srcip y data.src_ip son keyword: el subcampo «.keyword» que se consultaba antes no
    # existe en la plantilla de Wazuh y el mapa salía siempre vacío.
    honeypot = {"honeypot": {"filter": {"term": {"rule.groups": "cowrie"}}}}
    resp = await osc._query({
        "size": 0,
        "query": osc._alerts_since(since),
        "aggs": {
            "wazuh": {"terms": {"field": "data.srcip", "size": 100}, "aggs": honeypot},
            "cowrie": {"terms": {"field": "data.src_ip", "size": 100}, "aggs": honeypot},
        },
    })
    events: dict[str, int] = {}
    decoy: set[str] = set()
    for name in ("wazuh", "cowrie"):
        for b in resp.get("aggregations", {}).get(name, {}).get("buckets", []):
            ip = str(b["key"]).strip()
            if ip.lower() in osc._NO_IP:
                continue
            events[ip] = events.get(ip, 0) + b["doc_count"]
            if b.get("honeypot", {}).get("doc_count"):
                decoy.add(ip)
    top = sorted(events.items(), key=lambda x: -x[1])[:100]
    located = await osc.geolocate([ip for ip, _ in top])

    attacks, countries = [], {}
    for ip, count in top:
        geo = located.get(ip, {})
        code = geo.get("country_iso_code") or "XX"
        attacks.append({
            "ip": ip, "count": count, "is_honeypot": ip in decoy,
            "country": geo.get("country_name", ""), "country_code": code, "city": geo.get("city_name", ""), "isp": "",
            "lat": geo.get("location", {}).get("lat", 0.0), "lon": geo.get("location", {}).get("lon", 0.0),
        })
        countries[code] = countries.get(code, 0) + count
    return {
        "attacks": attacks,
        "countries": [{"country": c, "count": n} for c, n in sorted(countries.items(), key=lambda x: -x[1])],
        "total_attacks": sum(events[ip] for ip, _ in top),
    }
