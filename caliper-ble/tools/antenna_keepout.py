# Extend the ESP32-C3-MINI-1 antenna keepout to the full board height and the board
# edge (no tracks, vias or pours on any copper layer), as the TZ asks for no copper
# under or around the antenna.
# Usage (KiCad python): python.exe -I antenna_keepout.py <board.kicad_pcb>
import sys

import pcbnew

board = pcbnew.LoadBoard(sys.argv[1])
for z in list(board.Zones()):
    if z.GetZoneName() == "antenna_clear":
        board.Remove(z)

ant = next(z for z in board.FindFootprintByReference("U4").Zones()
           if z.GetIsRuleArea() and "antenna" in z.GetZoneName())
ab = ant.GetBoundingBox()
eb = board.GetBoardEdgesBoundingBox()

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
for x, y in [(ab.GetX(), eb.GetY()), (eb.GetRight(), eb.GetY()),
             (eb.GetRight(), eb.GetBottom()), (ab.GetX(), eb.GetBottom())]:
    ol.Append(x, y)
board.Add(zone)
pcbnew.ZONE_FILLER(board).Fill(board.Zones())
board.Save(sys.argv[1])
print("antenna keepout x from %.2f mm to the edge" % pcbnew.ToMM(ab.GetX()))
