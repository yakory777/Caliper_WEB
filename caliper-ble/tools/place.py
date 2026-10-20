# Draft placement for the L-shaped board (25 x 74.5 mm, 15.3 x 17.5 tab at the
# top left, top-left corner at 100,100). Most parts are given by the top-left
# corner of their courtyard after rotation; U4 and J1 by their origin so the
# module's antenna end and the USB-C mouth sit on the board edge.
# Connector mouths face +Y at 0 deg: -90 turns them to -X, 90 to +X.
# Usage (KiCad python): python.exe -I place.py <board.kicad_pcb>
import sys

import pcbnew

MM = pcbnew.FromMM
GAP = 0.25  # min courtyard-to-courtyard gap reported as a clash

AT = {  # ref: (rotation, origin x, origin y)
    "U4": (0, 107.65, 108.3),    # origin = module centre; antenna end on the tab's top edge
    "J1": (0, 112.5, 170.8),     # USB-C, mouth on the bottom edge
}
CY = [  # (ref, rotation, courtyard x0, courtyard y0)
    # ESP32 support, under the module; buttons at the right edge
    ("C8", 0, 100.4, 118.1), ("C7", 0, 103.9, 118.1),
    ("R8", 0, 107.9, 118.1), ("C9", 0, 111.5, 118.1),
    ("R9", 0, 100.4, 120.6), ("R10", 0, 103.9, 120.6),
    ("SW1", 0, 118.9, 118.2), ("SW2", 0, 118.9, 122.5),
    # joystick: connector at the left edge, filter caps beside it
    ("J4", -90, 100.0, 127.5),
    ("C14", 0, 107.3, 128.5), ("C15", 0, 107.3, 130.5), ("C16", 0, 107.3, 132.5),
    # reader: connector at the right edge, series resistors / DNP level shifter between
    ("J3", 90, 118.15, 127.0),
    ("R14", 0, 111.0, 127.5), ("R15", 0, 111.0, 129.5), ("R11", 0, 111.0, 131.5),
    ("R12", 0, 111.0, 133.5), ("R13", 0, 111.0, 135.5),
    ("C10", 0, 114.4, 127.5), ("C11", 0, 114.4, 129.5),
    ("C12", 0, 114.4, 131.5), ("C13", 0, 114.4, 133.5),
    ("U6", 0, 111.0, 137.5), ("U5", 0, 120.5, 139.7),
    ("TP5", 0, 110.5, 142.0), ("TP6", 0, 113.5, 142.0), ("TP7", 0, 116.5, 142.0),
    # battery + LDO + VBAT divider + power test points
    ("J2", 90, 114.75, 145.1),
    ("C3", 0, 100.4, 145.1), ("C4", 0, 100.4, 147.6), ("C5", 0, 104.3, 145.1),
    ("U3", 0, 108.0, 145.1),
    ("R6", 0, 104.3, 147.6), ("R7", 0, 104.3, 149.6), ("C6", 0, 108.0, 149.6),
    ("TP1", 0, 100.4, 151.6), ("TP2", 0, 103.4, 151.6),
    ("TP3", 0, 106.4, 151.6), ("TP4", 0, 109.4, 151.6),
    # charger + status LEDs (U2 off the edge so PROG, pin 2, can escape left)
    ("U2", 0, 101.4, 155.0), ("C2", 0, 109.5, 155.0), ("R3", 0, 109.5, 157.5),
    ("D1", 0, 113.4, 155.0), ("R4", 0, 116.9, 155.0),
    ("D2", 0, 113.4, 157.2), ("R5", 0, 116.9, 157.2),
    # USB: ESD above the receptacle, CC resistors beside it, VBUS cap
    ("U1", 0, 112.0, 161.5), ("C1", 0, 103.0, 162.0),
    ("R1", 0, 103.0, 167.0), ("R2", 0, 119.0, 167.0),
]


def courtyard(fp):
    cy = fp.GetCourtyard(pcbnew.F_CrtYd)
    b = cy.BBox() if cy.OutlineCount() else fp.GetBoundingBox(False)
    return [pcbnew.ToMM(v) for v in (b.GetX(), b.GetY(), b.GetRight(), b.GetBottom())]


board = pcbnew.LoadBoard(sys.argv[1])
fps = {fp.GetReference(): fp for fp in board.GetFootprints()}

for ref, (rot, x, y) in AT.items():
    fps[ref].SetOrientationDegrees(rot)
    fps[ref].SetPosition(pcbnew.VECTOR2I(MM(x), MM(y)))
for ref, rot, x0, y0 in CY:
    fp = fps[ref]
    fp.SetOrientationDegrees(rot)
    fp.SetPosition(pcbnew.VECTOR2I(0, 0))
    cx0, cy0, _, _ = courtyard(fp)
    fp.SetPosition(pcbnew.VECTOR2I(MM(x0 - cx0), MM(y0 - cy0)))

missing = sorted(set(fps) - set(AT) - {c[0] for c in CY})
if missing:
    print("NOT PLACED:", missing)

rects = {ref: courtyard(fp) for ref, fp in fps.items()}
refs = sorted(rects)
for i, a in enumerate(refs):
    for b in refs[i + 1:]:
        p, q = rects[a], rects[b]
        if p[0] < q[2] + GAP and q[0] < p[2] + GAP and p[1] < q[3] + GAP and q[1] < p[3] + GAP:
            print("clash:", a, b)

pcbnew.SaveBoard(sys.argv[1], board)
print("placed", len(AT) + len(CY), "footprints")
