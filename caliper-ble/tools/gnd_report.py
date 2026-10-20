# Report how fragmented the GND pours are: zones, filled islands per layer with area,
# and GND pads that touch no pour island.
# Usage (KiCad python): python.exe -I gnd_report.py <board.kicad_pcb>
import sys

import pcbnew

board = pcbnew.LoadBoard(sys.argv[1])
pcbnew.ZONE_FILLER(board).Fill(board.Zones())

eb = board.GetBoardEdgesBoundingBox()
print("board %.1f x %.1f mm" % (pcbnew.ToMM(eb.GetWidth()), pcbnew.ToMM(eb.GetHeight())))

islands = []
for z in board.Zones():
    if z.GetIsRuleArea():
        print("rule area %s layers %s" % (z.GetZoneName(), z.GetLayerSet().Seq().size()))
        continue
    print("zone net=%s layers=%s prio=%d clr=%.2f minw=%.2f thermal gap=%.2f spoke=%.2f"
          % (z.GetNetname(), [board.GetLayerName(l) for l in z.GetLayerSet().Seq()],
             z.GetAssignedPriority(), pcbnew.ToMM(z.GetLocalClearance() or 0),
             pcbnew.ToMM(z.GetMinThickness()), pcbnew.ToMM(z.GetThermalReliefGap()),
             pcbnew.ToMM(z.GetThermalReliefSpokeWidth())))
    for layer in z.GetLayerSet().Seq():
        poly = z.GetFilledPolysList(layer)
        for i in range(poly.OutlineCount()):
            o = poly.Outline(i)
            bb = o.BBox()
            islands.append((board.GetLayerName(layer), o.Area() / 1e12, bb, poly, i))

for name in sorted({i[0] for i in islands}):
    li = sorted([i for i in islands if i[0] == name], key=lambda i: -i[1])
    total = sum(i[1] for i in li)
    print("%s: %d islands, total %.1f mm2" % (name, len(li), total))
    for _, a, bb, _, _ in li:
        print("   %7.2f mm2  at (%.1f, %.1f) %.1fx%.1f" % (
            a, pcbnew.ToMM(bb.GetX()), pcbnew.ToMM(bb.GetY()),
            pcbnew.ToMM(bb.GetWidth()), pcbnew.ToMM(bb.GetHeight())))

conn = board.GetConnectivity()
gnd = (board.FindNet("GND") or board.FindNet("/GND")).GetNetCode()  # power symbol / old local label
print("GND pads:")
for fp in board.GetFootprints():
    for pad in fp.Pads():
        if pad.GetNetCode() != gnd:
            continue
        hit = []
        for name, a, bb, poly, i in islands:
            lid = board.GetLayerID(name)
            if pad.IsOnLayer(lid) and poly.Outline(i).PointInside(pad.GetPosition()) or \
               pad.IsOnLayer(lid) and poly.Collide(pad.GetPosition(), pad.GetBoundingRadius()):
                hit.append("%s:%.0f" % (name, a))
        print("   %s.%s %s" % (fp.GetReference(), pad.GetNumber(), ",".join(sorted(set(hit))) or "NO POUR"))

vias = [t for t in board.GetTracks() if t.Type() == pcbnew.PCB_VIA_T]
print("vias total %d, GND vias %d" % (len(vias), sum(v.GetNetCode() == gnd for v in vias)))
for l in (pcbnew.F_Cu, pcbnew.B_Cu):
    segs = [t for t in board.GetTracks() if t.Type() == pcbnew.PCB_TRACE_T and t.GetLayer() == l]
    print("%s tracks %d, length %.0f mm" % (board.GetLayerName(l), len(segs), sum(pcbnew.ToMM(s.GetLength()) for s in segs)))
