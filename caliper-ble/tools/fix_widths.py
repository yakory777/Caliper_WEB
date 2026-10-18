# Widen tracks that Freerouting necked down below the net class width.
# A track is widened as far as its class width allows without breaking the
# 0.2 mm clearance to other nets, but never left below 0.2 mm.
# Usage (KiCad python): python.exe -I fix_widths.py <board.kicad_pcb>
import sys

import pcbnew

MM = pcbnew.FromMM
POWER = {"/VBUS", "/BAT", "/3V3"}  # Power net class, 0.4 mm; everything else 0.2 mm
CLEARANCE = MM(0.2)
MIN_W = MM(0.2)
STEP = MM(0.025)

board = pcbnew.LoadBoard(sys.argv[1])

# copper obstacles per layer: (net code, shape)
obstacles = {pcbnew.F_Cu: [], pcbnew.B_Cu: []}
for fp in board.GetFootprints():
    for pad in fp.Pads():
        for layer in obstacles:
            if pad.IsOnLayer(layer):
                obstacles[layer].append((pad.GetNetCode(), pad, pad.GetEffectiveShape(layer)))


def collides(track, layer):
    shape = track.GetEffectiveShape(layer)
    for code, item, other in obstacles[layer]:
        if code != track.GetNetCode() and shape.Collide(other, CLEARANCE - 1):
            return True
    for t in board.GetTracks():
        if t is track or t.GetNetCode() == track.GetNetCode() or not t.IsOnLayer(layer):
            continue
        if shape.Collide(t.GetEffectiveShape(layer), CLEARANCE - 1):
            return True
    return False


widened = limited = 0
for t in list(board.GetTracks()):
    if t.GetClass() not in ("PCB_TRACK", "PCB_ARC"):
        continue
    want = MM(0.4 if t.GetNetname() in POWER else 0.2)
    if t.GetWidth() >= want:
        continue
    layer = t.GetLayer()
    w = want
    while True:
        t.SetWidth(w)
        if w <= MIN_W or not collides(t, layer):
            break
        w -= STEP
    widened += 1
    limited += w < want
pcbnew.ZONE_FILLER(board).Fill(board.Zones())
board.Save(sys.argv[1])
print("widened:", widened, "of them limited by clearance:", limited)
