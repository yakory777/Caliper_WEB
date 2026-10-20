# Extend the ESP32-C3-MINI-1 antenna keepout to the nearest board edge and across
# the whole board (no tracks, vias or pours on any copper layer), as the TZ asks for no copper
# under or around the antenna.
# Usage (KiCad python): python.exe -I antenna_keepout.py <board.kicad_pcb>
import sys

import pcbnew

board = pcbnew.LoadBoard(sys.argv[1])
# look everything up before the first Remove: the swig wrappers break afterwards
ant = next(z for z in board.FindFootprintByReference("U4").Zones()
           if z.GetIsRuleArea() and "antenna" in z.GetZoneName())
ab = ant.GetBoundingBox()
for z in list(board.Zones()):
    if z.GetZoneName() == "antenna_clear":
        board.Remove(z)

eb = board.GetBoardEdgesBoundingBox()
# stretch the antenna box to the nearest board edge and, across it, to the full
# board extent
x0, y0, x1, y1 = ab.GetX(), ab.GetY(), ab.GetRight(), ab.GetBottom()
gaps = {"left": x0 - eb.GetX(), "right": eb.GetRight() - x1,
        "top": y0 - eb.GetY(), "bottom": eb.GetBottom() - y1}
side = min(gaps, key=gaps.get)
if side in ("left", "right"):
    y0, y1 = eb.GetY(), eb.GetBottom()
    x0, x1 = (eb.GetX(), x1) if side == "left" else (x0, eb.GetRight())
else:
    x0, x1 = eb.GetX(), eb.GetRight()
    y0, y1 = (eb.GetY(), y1) if side == "top" else (y0, eb.GetBottom())

zone = pcbnew.ZONE(board)
zone.SetZoneName("antenna_clear")
zone.SetIsRuleArea(True)
zone.SetDoNotAllowTracks(True)
zone.SetDoNotAllowVias(True)
zone.SetDoNotAllowCopperPour(True)
zone.SetDoNotAllowPads(False)
zone.SetDoNotAllowFootprints(False)
ls = pcbnew.LSET()
ls.AddLayer(pcbnew.F_Cu)
ls.AddLayer(pcbnew.B_Cu)
zone.SetLayerSet(ls)
ol = zone.Outline()
ol.NewOutline()
for x, y in [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]:
    ol.Append(x, y)
board.Add(zone)
pcbnew.ZONE_FILLER(board).Fill(board.Zones())
board.Save(sys.argv[1])
T = pcbnew.ToMM
print("antenna keepout (%s edge): x %.2f..%.2f, y %.2f..%.2f mm" % (side, T(x0), T(x1), T(y0), T(y1)))
