# Replace the board outline with the closed LINE contour from a DXF, drop all
# tracks/vias and the antenna keepout, and reshape the GND pours to the outline.
# DXF Y axis points up, KiCad's down: the contour is flipped and its top-left
# corner put at ORIGIN.
# Usage (KiCad python): python.exe -I apply_outline.py <board.kicad_pcb> <outline.dxf>
import sys

import pcbnew

board_path, dxf_path = sys.argv[1], sys.argv[2]
ORIGIN = (100.0, 100.0)  # board top-left, mm
MM = pcbnew.FromMM


def dxf_lines(path):
    with open(path, encoding="cp1251", errors="replace") as f:
        tok = [s.strip() for s in f.read().splitlines()]
    pairs = list(zip(tok[0::2], tok[1::2]))
    start = pairs.index(("2", "ENTITIES"))
    lines, cur = [], None
    for code, val in pairs[start + 1:]:
        if code == "0":
            if cur is not None:
                lines.append(cur)
            cur = {} if val == "LINE" else None
            if val == "ENDSEC":
                break
        elif cur is not None and code in ("10", "20", "11", "21"):
            cur[code] = float(val)
    return [((l["10"], l["20"]), (l["11"], l["21"])) for l in lines]


def chain(segs):
    # order the segments into one closed polygon
    pts = [segs[0][0], segs[0][1]]
    rest = segs[1:]
    close = lambda a, b: abs(a[0] - b[0]) < 1e-6 and abs(a[1] - b[1]) < 1e-6
    while rest:
        for i, (a, b) in enumerate(rest):
            if close(a, pts[-1]) or close(b, pts[-1]):
                pts.append(b if close(a, pts[-1]) else a)
                rest.pop(i)
                break
        else:
            raise RuntimeError("outline is not one connected chain")
    if not close(pts[0], pts[-1]):
        raise RuntimeError("outline is not closed")
    return pts[:-1]


pts = chain(dxf_lines(dxf_path))
minx = min(p[0] for p in pts)
maxy = max(p[1] for p in pts)
poly = [(round(ORIGIN[0] + x - minx, 4), round(ORIGIN[1] + maxy - y, 4)) for x, y in pts]

board = pcbnew.LoadBoard(board_path)

# take every list before the first Remove: the swig iterators break afterwards
tracks = list(board.GetTracks())
zones = list(board.Zones())
drawings = list(board.GetDrawings())

n_tracks = len(tracks)
for t in tracks:
    board.Remove(t)

for z in zones:
    if z.GetIsRuleArea():
        board.Remove(z)
        continue
    outline = z.Outline()
    outline.RemoveAllContours()
    outline.NewOutline()
    for x, y in poly:
        outline.Append(MM(x), MM(y))
    z.UnFill()

for d in drawings:
    if d.GetLayer() == pcbnew.Edge_Cuts:
        board.Remove(d)
for i, a in enumerate(poly):
    b = poly[(i + 1) % len(poly)]
    seg = pcbnew.PCB_SHAPE(board, pcbnew.SHAPE_T_SEGMENT)
    seg.SetLayer(pcbnew.Edge_Cuts)
    seg.SetWidth(MM(0.1))
    seg.SetStart(pcbnew.VECTOR2I(MM(a[0]), MM(a[1])))
    seg.SetEnd(pcbnew.VECTOR2I(MM(b[0]), MM(b[1])))
    board.Add(seg)

pcbnew.SaveBoard(board_path, board)
print("outline:", poly)
print("removed tracks/vias:", n_tracks)
print("zones:", [(z.GetZoneName(), z.GetNetname(), z.GetLayerName()) for z in board.Zones()])
