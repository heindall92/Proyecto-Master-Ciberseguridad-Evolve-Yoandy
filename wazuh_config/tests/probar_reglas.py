#!/usr/bin/env python3
"""Pruebas de detección: pasa eventos de Cowrie por el motor real de Wazuh (wazuh-logtest).

Los eventos tienen el formato de la versión de Cowrie fijada en docker-compose.yml. Cada
escenario de escenarios.json usa su propia IP, para que las reglas de correlación de uno no
influyan en otro, y declara qué regla debe saltar con cada evento.

Uso:  python3 wazuh_config/tests/probar_reglas.py [contenedor]   (por defecto, valhalla-reglas)
      bash scripts/test_rules.sh                                 (crea el contenedor y lo borra)
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

RULE_ID = re.compile(r"^\tid: '(\d+)'", re.M)


def eventos(esc: dict, n: int) -> list[dict]:
    base = {"session": f"{n:012x}", "protocol": "ssh", "src_ip": esc.get("ip", f"198.18.{n // 250}.{n % 250 + 1}"),
            "src_port": 40000 + n, "dst_ip": "172.18.0.2", "dst_port": 2222, "timestamp": "2026-12-23T08:50:00.000000Z"}
    lista = esc.get("eventos") or [{"eventid": "cowrie.command.input", "input": c, "message": f"CMD: {c}"} for c in esc["comandos"]]
    return [{**base, **e} for e in lista * esc.get("repetir", 1)]


def main() -> int:
    contenedor = sys.argv[1] if len(sys.argv) > 1 else "valhalla-reglas"
    escenarios = json.loads((Path(__file__).parent / "escenarios.json").read_text(encoding="utf-8"))
    lotes = [eventos(e, i) for i, e in enumerate(escenarios, 1)]
    entrada = "".join(json.dumps(ev, ensure_ascii=False, separators=(",", ":")) + "\n" for lote in lotes for ev in lote)
    r = subprocess.run(["docker", "exec", "-i", contenedor, "/var/ossec/bin/wazuh-logtest"],
                       input=entrada, capture_output=True, text=True, timeout=120)
    # Un bloque por evento; si no salta ninguna regla, el bloque no tiene fase 3
    bloques = (r.stdout + r.stderr).split("**Phase 1: Completed pre-decoding.")[1:]
    total = sum(map(len, lotes))
    if len(bloques) != total:
        print(f"wazuh-logtest devolvió {len(bloques)} resultados para {total} eventos:\n{(r.stdout + r.stderr)[-1500:]}")
        return 2
    ids = [(RULE_ID.findall(b) or ["ninguna"])[-1] for b in bloques]
    fallos = pos = 0
    for esc, lote in zip(escenarios, lotes):
        obtenido = ids[pos:pos + len(lote)]
        pos += len(lote)
        ok = esc["espera_alguna"] in obtenido if "espera_alguna" in esc else obtenido == esc["espera"]
        fallos += not ok
        print(f"{'OK   ' if ok else 'FALLO'} {esc['nombre']}")
        if not ok:
            print(f"      esperado: {esc.get('espera') or esc['espera_alguna']}\n      obtenido: {obtenido}")
    print(f"\n{len(escenarios) - fallos} de {len(escenarios)} escenarios correctos ({total} eventos).")
    return 1 if fallos else 0


if __name__ == "__main__":
    sys.exit(main())
