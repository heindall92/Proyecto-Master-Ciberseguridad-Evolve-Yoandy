#!/usr/bin/env bash
# Pruebas de detección con el motor real de Wazuh, sin tocar el SOC en marcha.
#
# Crea un manager desechable con la misma versión que docker-compose.yml, le copia las reglas y
# decodificadores del repositorio, pasa los ataques de wazuh_config/tests/escenarios.json por
# wazuh-logtest y borra el contenedor al terminar.
#
#   bash scripts/test_rules.sh
set -euo pipefail
cd "$(dirname "$0")/.."

NOMBRE="valhalla-reglas-$$"
IMAGEN="$(sed -n 's/^ *image: *\(wazuh\/wazuh-manager:[^ ]*\).*/\1/p' docker-compose.yml | head -1)"
ETC=/var/ossec/etc
trap 'docker rm -f "$NOMBRE" >/dev/null 2>&1 || true' EXIT

echo "▸ Manager desechable ($IMAGEN)"
docker run -d --name "$NOMBRE" "$IMAGEN" >/dev/null
for _ in $(seq 60); do
  estado="$(docker exec "$NOMBRE" /var/ossec/bin/wazuh-control status 2>/dev/null || true)"
  case "$estado" in *"wazuh-analysisd is running"*) break ;; esac
  sleep 2
done

# Se copian con el contenedor arrancado: montarlas en $ETC impide que la imagen se inicialice
for f in cowrie local sigma; do docker cp -q "wazuh_config/rules/${f}_rules.xml" "$NOMBRE:$ETC/rules/"; done
docker cp -q wazuh_config/rules/correlation_rules.xml "$NOMBRE:$ETC/rules/zz_correlation_rules.xml"
docker cp -q wazuh_config/decoders/cowrie_decoders.xml "$NOMBRE:$ETC/decoders/"
docker exec "$NOMBRE" bash -c "
  echo '203.0.113.200:drop' > $ETC/lists/blocked-ips
  chown -R wazuh:wazuh $ETC/rules $ETC/decoders $ETC/lists
  sed -i 's#<list>etc/lists/audit-keys</list>#&<list>etc/lists/blocked-ips</list>#' $ETC/ossec.conf
  /var/ossec/bin/wazuh-control restart >/dev/null 2>&1
  if grep -E '(ERROR|CRITICAL).*(rule|decoder|list)' /var/ossec/logs/ossec.log; then exit 1; fi"

echo "▸ Ataques de prueba"
python3 wazuh_config/tests/probar_reglas.py "$NOMBRE"
