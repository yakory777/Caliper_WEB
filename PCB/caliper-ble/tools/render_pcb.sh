#!/usr/bin/env bash
# Render a region of the board to PNG via kicad-cli SVG + headless Edge. kicad-cli
# writes decimal commas under the ru locale, so they are turned into dots first.
# Board coordinates are page millimetres, so the crop window is given in board mm.
# Usage: render_pcb.sh <board.kicad_pcb> <out.png> [layers] [px_per_mm] [x y w h]
set -eu
PCB=$1; OUT=$2; LAYERS=${3:-F.Cu,B.Cu,F.SilkS,F.Fab,Edge.Cuts}; S=${4:-20}
X=${5:-97}; Y=${6:-97}; WM=${7:-31}; HM=${8:-81}
CLI="/c/Program Files/KiCad/9.0/bin/kicad-cli.exe"
EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
D=$(mktemp -d)
"$CLI" pcb export svg --mode-single --exclude-drawing-sheet --sketch-pads-on-fab-layers \
  --layers "$LAYERS" -o "$D/b.svg" "$PCB" >/dev/null
node -e '
const fs = require("fs"), f = process.argv[1];
let t = fs.readFileSync(f, "utf8").replace(/(\d+),(\d{4})/g, "$1.$2");
fs.writeFileSync(f, t);
const m = t.match(/width="([\d.]+)mm" height="([\d.]+)mm"/);
console.log(m[1], m[2]);' "$D/b.svg" > "$D/size"
read PWM PHM < "$D/size"
PW=$(awk "BEGIN{print int($WM*$S)}"); PH=$(awk "BEGIN{print int($HM*$S)}")
cat > "$D/view.html" <<EOF
<html><body style="margin:0;background:#fff;overflow:hidden">
<div style="width:${PW}px;height:${PH}px;overflow:hidden;position:relative">
<img src="b.svg" style="position:absolute;left:$(awk "BEGIN{print -$X*$S}")px;top:$(awk "BEGIN{print -$Y*$S}")px;width:$(awk "BEGIN{print $PWM*$S}")px;height:$(awk "BEGIN{print $PHM*$S}")px">
</div></body></html>
EOF
WIN=$(cygpath -w "$D/view.html")
"$EDGE" --headless=new --disable-gpu --hide-scrollbars --window-size=$PW,$PH \
  --screenshot="$(cygpath -w "$OUT")" "file:///${WIN//\\//}" >/dev/null 2>&1
rm -rf "$D"
echo "$OUT ${PW}x${PH}"
