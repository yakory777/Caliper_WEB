# Add a F.Cu GND pour mirroring the B.Cu one and stitch both pours with GND vias on a
# grid. A via is kept only if its whole disk lies inside the filled GND copper on both
# layers (so it inherits the pour clearance) and outside every footprint courtyard.
# Usage (KiCad python): python.exe -I gnd_stitch.py <board.kicad_pcb> [pitch_mm]
import sys

import pcbnew

PITCH = float(sys.argv[2]) if len(sys.argv) > 2 else 2.5
VIA_D, VIA_DRILL = 0.6, 0.3

board = pcbnew.LoadBoard(sys.argv[1])
gnd = board.FindNet("GND") or board.FindNet("/GND")  # power symbol / old local label

for t in list(board.GetTracks()):
    if t.Type() == pcbnew.PCB_VIA_T and t.GetNetCode() == gnd.GetNetCode() and t.IsLocked():
        board.Remove(t)  # previous stitching run
pours = [z for z in board.Zones() if not z.GetIsRuleArea() and z.GetNetCode() == gnd.GetNetCode()]
for z in pours:
    if z.GetLayer() == pcbnew.F_Cu:
        board.Remove(z)
bottom = next(z for z in pours if z.GetLayer() == pcbnew.B_Cu)

top = pcbnew.ZONE(bottom)
top.SetLayer(pcbnew.F_Cu)
board.Add(top)

filler = pcbnew.ZONE_FILLER(board)
filler.Fill(board.Zones())

courtyards = []
for fp in board.GetFootprints():
    for side in (pcbnew.F_CrtYd, pcbnew.B_CrtYd):
        cy = fp.GetCourtyard(side)
        if cy.OutlineCount():
            courtyards.append(cy)

r = pcbnew.FromMM(VIA_D / 2 + 0.05)
fills = []
for z, layer in ((top, pcbnew.F_Cu), (bottom, pcbnew.B_Cu)):
    # shrink the fill by the via radius: a centre inside it means the disk fits
    poly = pcbnew.SHAPE_POLY_SET(z.GetFilledPolysList(layer))
    poly.Deflate(r, pcbnew.CORNER_STRATEGY_ROUND_ALL_CORNERS, pcbnew.FromMM(0.005))
    fills.append(poly)


def fits(pt):
    return all(p.Contains(pt) for p in fills) and not any(cy.Collide(pt, r) for cy in courtyards)


eb = board.GetBoardEdgesBoundingBox()
step = pcbnew.FromMM(PITCH)
placed = 0
y = eb.GetY() + step // 2
while y < eb.GetBottom():
    x = eb.GetX() + step // 2
    while x < eb.GetRight():
        pt = pcbnew.VECTOR2I(int(x), int(y))
        if fits(pt):
            v = pcbnew.PCB_VIA(board)
            v.SetPosition(pt)
            v.SetWidth(pcbnew.F_Cu, pcbnew.FromMM(VIA_D))
            v.SetDrill(pcbnew.FromMM(VIA_DRILL))
            v.SetNet(gnd)
            v.SetLocked(True)  # marks it as a stitching via for reruns
            board.Add(v)
            placed += 1
        x += step
    y += step

filler.Fill(board.Zones())
board.Save(sys.argv[1])
print("F.Cu GND pour added, %d stitching vias at %.1f mm pitch" % (placed, PITCH))
