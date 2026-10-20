# Nudge a via or a track segment a few tens of microns away from an obstacle point,
# dragging every track end that touches the moved points.
# Usage (KiCad python): python.exe -I nudge.py <board> <x> <y> <obst_x> <obst_y> <dist_mm> [...more quintuples]
#   x, y: a point on the item to move (via centre or a point on the segment), mm
import math
import sys

import pcbnew

MM = pcbnew.FromMM
board = pcbnew.LoadBoard(sys.argv[1])
args = list(map(float, sys.argv[2:]))


def drag(old, new):
    """Move every track end and via sitting exactly at `old` to `new`."""
    for t in board.GetTracks():
        if t.GetClass() == "PCB_VIA":
            if t.GetPosition() == old:
                t.SetPosition(new)
        else:
            if t.GetStart() == old:
                t.SetStart(new)
            if t.GetEnd() == old:
                t.SetEnd(new)


for i in range(0, len(args), 5):
    x, y, ox, oy, d = args[i:i + 5]
    p = pcbnew.VECTOR2I(MM(x), MM(y))
    hit = [t for t in board.GetTracks() if t.HitTest(p)]
    via = next((t for t in hit if t.GetClass() == "PCB_VIA"), None)
    item = via or (hit[0] if hit else None)
    if item is None:
        print("nothing at", x, y)
        continue
    pts = [item.GetPosition()] if via else [item.GetStart(), item.GetEnd()]
    cx = sum(q.x for q in pts) / len(pts)
    cy = sum(q.y for q in pts) / len(pts)
    vx, vy = cx - MM(ox), cy - MM(oy)
    n = math.hypot(vx, vy) or 1
    dx, dy = round(vx / n * MM(d)), round(vy / n * MM(d))
    for q in pts:
        drag(pcbnew.VECTOR2I(q.x, q.y), pcbnew.VECTOR2I(q.x + dx, q.y + dy))
    print("moved", item.GetClass(), item.GetNetname(), "by %.3f mm" % d)

pcbnew.ZONE_FILLER(board).Fill(board.Zones())
board.Save(sys.argv[1])
