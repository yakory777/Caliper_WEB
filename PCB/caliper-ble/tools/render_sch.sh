#!/usr/bin/env bash
# Render a region of the schematic to PNG via kicad-cli SVG + headless Edge.
# Usage: render_sch.sh <sch> <out.png> [x y w h (mm, default whole A3)] [px_per_mm]
set -eu
SCH=$1; OUT=$2; X=${3:-0}; Y=${4:-0}; WM=${5:-420}; HM=${6:-297}; S=${7:-6}
CLI="/c/Program Files/KiCad/9.0/bin/kicad-cli.exe"
EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
D=$(mktemp -d)
"$CLI" sch export svg -o "$D" "$SCH" >/dev/null
SVG=$(ls "$D"/*.svg | head -1)  # schematic SVG uses decimal dots; commas separate x,y
PW=$(awk "BEGIN{print int($WM*$S)}"); PH=$(awk "BEGIN{print int($HM*$S)}")
cat > "$D/view.html" <<EOF
<html><body style="margin:0;background:#fff;overflow:hidden">
<div style="width:${PW}px;height:${PH}px;overflow:hidden;position:relative">
<img src="$(basename "$SVG")" style="position:absolute;left:$(awk "BEGIN{print -$X*$S}")px;top:$(awk "BEGIN{print -$Y*$S}")px;width:$(awk "BEGIN{print 420*$S}")px;height:$(awk "BEGIN{print 297*$S}")px">
</div></body></html>
EOF
WIN=$(cygpath -w "$D/view.html")
"$EDGE" --headless=new --disable-gpu --hide-scrollbars --window-size=$PW,$PH \
  --screenshot="$(cygpath -w "$OUT")" "file:///${WIN//\\//}" >/dev/null 2>&1
rm -rf "$D"
echo "$OUT ${PW}x${PH}"
