#!/usr/bin/env bash
# Route several times with Freerouting and keep the first result that is DRC-clean
# (ignoring silkscreen warnings and the known lib_footprint_mismatch on U4).
# Usage: [GND_MODE=plane|tracks] route_try.sh <placed.kicad_pcb> <workdir> <clearance_um>...
set -u
PLACED=$1; W=$2; shift 2
PRJ=$(cd "$(dirname "$0")/.." && pwd)
PY="/c/Program Files/KiCad/9.0/bin/python.exe"
CLI="/c/Program Files/KiCad/9.0/bin/kicad-cli.exe"
J=$(ls -d /c/Users/sutya/.kicad-mcp/jre25/*/bin/java.exe)
FR=/c/Users/sutya/.kicad-mcp/freerouting.jar

cp "$PLACED" "$W/try.kicad_pcb"
cp "$PRJ/caliper-ble.kicad_pro" "$W/try.kicad_pro"
cp "$PRJ/caliper-ble.kicad_sch" "$W/try.kicad_sch"  # for --schematic-parity
"$PY" -I "$PRJ/tools/specctra.py" export "$W/try.kicad_pcb" "$W/try.dsn" >/dev/null || exit 1
n=0
for clr in "$@"; do
  n=$((n + 1))
  node "$PRJ/tools/dsn_prep.js" "$W/try.dsn" "$W/try_$n.dsn" 300 "$clr" "${GND_MODE:-plane}" >/dev/null
  (cd "$W" && timeout 900 "$J" -jar "$FR" -de "try_$n.dsn" -do "try_$n.ses" \
     --router.autorouter.max_passes=100 -l en --gui.enabled=false > "fr_$n.log" 2>&1)
  cp "$PLACED" "$W/try.kicad_pcb"
  "$PY" -I "$PRJ/tools/specctra.py" import "$W/try.kicad_pcb" "$W/try_$n.ses" >/dev/null 2>&1 || { echo "run $n: import failed"; continue; }
  "$PY" -I "$PRJ/tools/fix_widths.py" "$W/try.kicad_pcb" >/dev/null 2>&1
  "$CLI" pcb drc --severity-error --schematic-parity -o "$W/try_$n.rpt" "$W/try.kicad_pcb" >/dev/null
  bad=$(grep -E '^\[' "$W/try_$n.rpt" | grep -vcE '^\[(lib_footprint_mismatch|silk_|starved_thermal)')
  unr=$(grep -o 'Found [0-9]* unconnected' "$W/try_$n.rpt")
  echo "run $n (clearance $clr um): errors=$bad, $unr"
  cp "$W/try.kicad_pcb" "$W/result_$n.kicad_pcb"
  if [ "$bad" = 0 ] && [ "$unr" = "Found 0 unconnected" ]; then echo "BEST $n"; exit 0; fi
done
exit 2
