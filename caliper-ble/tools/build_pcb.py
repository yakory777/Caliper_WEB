# Build caliper-ble.kicad_pcb from a KiCad netlist: load footprints, assign nets,
# mark DNP, do a grouped preliminary placement, draw a placeholder outline and
# a bottom-layer GND pour.
# Usage (KiCad python): python.exe -I build_pcb.py <board.kicad_pcb> <netlist.net>
import os
import re
import sys

import pcbnew

board_path, net_path = sys.argv[1], sys.argv[2]
proj_dir = os.path.dirname(os.path.abspath(board_path))
STOCK = r"C:\Program Files\KiCad\9.0\share\kicad\footprints"
LIBS = {"Espressif": os.path.join(proj_dir, "libs", "Espressif.pretty")}

MM = pcbnew.FromMM
ORIGIN = (100.0, 100.0)  # board top-left, mm
H = 20.0                 # placeholder board height, mm
MARGIN = 0.8             # keep parts this far from the edge
GAP = 0.5                # courtyard-to-courtyard gap

# Placement groups, left to right. Each entry: reference or (reference, rotation°).
GROUPS = [
    [("J1", 270), "U1", "R1", "R2", "C1"],                                  # USB-C + ESD
    ["U2", "C2", "R3", "D1", "R4", "D2", "R5"],                             # charger
    [("J2", 0), "U3", "C3", "C4", "C5", "TP1", "TP2", "TP3", "TP4"],        # battery + LDO
    ["R6", "R7", "C6"],                                                     # VBAT sense
    [("J3", 0), "R14", "R15", "R11", "R12", "R13", "TP5", "TP6", "TP7",
     "U6", "C12", "C13", "U5", "C10", "C11"],                               # reader
    [("J4", 0), "C14", "C15", "C16"],                                       # joystick
    ["R8", "C9", ("SW1", 0), ("SW2", 0), "R9", "R10", "C7", "C8"],          # EN/BOOT/decoupling
]  # U4 is placed last, at the right edge


def parse_netlist(text):
    comps = {}
    for m in re.finditer(r'\(comp \(ref "([^"]+)"\)(.*?)\(tstamps "([0-9a-f-]{36})"\)', text, re.S):
        ref, body, ts = m.group(1), m.group(2), m.group(3)
        val = re.search(r'\(value "([^"]*)"\)', body).group(1)
        fp = re.search(r'\(footprint "([^"]*)"\)', body).group(1)
        dnp = '(property (name "dnp")' in body
        comps[ref] = dict(value=val, footprint=fp, tstamp=ts, dnp=dnp)
    pins = {}
    for n in text.split("(net (code")[1:]:
        name = re.search(r'\(name "([^"]*)"', n).group(1)
        for r, p in re.findall(r'\(node \(ref "([^"]+)"\) \(pin "([^"]+)"', n):
            pins[(r, p)] = name
    return comps, pins


def load_fp(fpid):
    lib, name = fpid.split(":", 1)
    path = LIBS.get(lib, os.path.join(STOCK, lib + ".pretty"))
    fp = pcbnew.FootprintLoad(path, name)
    if fp is None:
        raise RuntimeError("footprint not found: " + fpid)
    fp.SetFPIDAsString(fpid)
    return fp


def courtyard(fp):
    """Courtyard bbox (front) in mm as (x0, y0, x1, y1), falling back to the footprint bbox."""
    cy = fp.GetCourtyard(pcbnew.F_CrtYd)
    if cy.OutlineCount():
        b = cy.BBox()
        return (pcbnew.ToMM(b.GetX()), pcbnew.ToMM(b.GetY()),
                pcbnew.ToMM(b.GetRight()), pcbnew.ToMM(b.GetBottom()))
    b = fp.GetBoundingBox(False)
    return (pcbnew.ToMM(b.GetX()), pcbnew.ToMM(b.GetY()),
            pcbnew.ToMM(b.GetRight()), pcbnew.ToMM(b.GetBottom()))


board = pcbnew.LoadBoard(board_path)
for fp in list(board.GetFootprints()):
    board.Remove(fp)
for d in list(board.GetDrawings()):
    if d.GetLayer() == pcbnew.Edge_Cuts:
        board.Remove(d)
for z in list(board.Zones()):
    board.Remove(z)

comps, pins = parse_netlist(open(net_path, encoding="utf-8").read())

nets = {}
for name in sorted(set(pins.values())):
    ni = pcbnew.NETINFO_ITEM(board, name)
    board.Add(ni)
    nets[name] = ni

fps = {}
for ref, c in comps.items():
    fp = load_fp(c["footprint"])
    fp.SetReference(ref)
    fp.SetValue(c["value"])
    fp.SetPath(pcbnew.KIID_PATH("/" + c["tstamp"]))
    fp.SetDNP(c["dnp"])
    board.Add(fp)
    for pad in fp.Pads():
        n = pins.get((ref, pad.GetNumber()))
        if n:
            pad.SetNet(nets[n])
    fps[ref] = fp

# ---- grouped first-fit placement ---------------------------------------------
# Each part goes to the left-most, then top-most free spot (0.25 mm steps), but
# never left of the previous group's start, so groups stay roughly together.
STEP = 0.25
rects = []  # placed courtyards (x0, y0, x1, y1), mm


def free(x0, y0, x1, y1):
    for (a0, b0, a1, b1) in rects:
        if x0 < a1 + GAP and x1 + GAP > a0 and y0 < b1 + GAP and y1 + GAP > b0:
            return False
    return True


placed = set()
prev_start = cur_start = ORIGIN[0] + MARGIN
for group in GROUPS:
    group_start = None
    for item in group:
        ref, rot = (item, 0) if isinstance(item, str) else item
        fp = fps[ref]
        fp.SetOrientationDegrees(rot)
        fp.SetPosition(pcbnew.VECTOR2I(0, 0))
        cx0, cy0, cx1, cy1 = courtyard(fp)
        w, h = cx1 - cx0, cy1 - cy0
        x = prev_start
        done = False
        while not done:
            y = ORIGIN[1] + MARGIN
            while y + h <= ORIGIN[1] + H - MARGIN + 1e-6:
                if free(x, y, x + w, y + h):
                    done = True
                    break
                y += STEP
            if not done:
                x += STEP
        fp.SetPosition(pcbnew.VECTOR2I(MM(x - cx0), MM(y - cy0)))
        rects.append((x, y, x + w, y + h))
        group_start = x if group_start is None else min(group_start, x)
        placed.add(ref)
    prev_start = group_start

# module: right of everything, centred vertically; the board ends at its
# courtyard on the antenna side
u4 = fps["U4"]
u4.SetOrientationDegrees(270)  # antenna -> +X
u4.SetPosition(pcbnew.VECTOR2I(0, 0))
x0, y0, x1, y1 = courtyard(u4)
left = max(r[2] for r in rects) + GAP
u4.SetPosition(pcbnew.VECTOR2I(MM(left - x0), MM(ORIGIN[1] + H / 2 - (y0 + y1) / 2)))
placed.add("U4")
W = round(left + (x1 - x0) - ORIGIN[0], 1)

missing = sorted(set(fps) - placed)
if missing:
    print("NOT PLACED:", missing)

# ---- outline -------------------------------------------------------------------
corners = [(0, 0), (W, 0), (W, H), (0, H)]
for i in range(4):
    a, b = corners[i], corners[(i + 1) % 4]
    seg = pcbnew.PCB_SHAPE(board)
    seg.SetShape(pcbnew.SHAPE_T_SEGMENT)
    seg.SetLayer(pcbnew.Edge_Cuts)
    seg.SetWidth(MM(0.1))
    seg.SetStart(pcbnew.VECTOR2I(MM(ORIGIN[0] + a[0]), MM(ORIGIN[1] + a[1])))
    seg.SetEnd(pcbnew.VECTOR2I(MM(ORIGIN[0] + b[0]), MM(ORIGIN[1] + b[1])))
    board.Add(seg)

# ---- GND pour on bottom ------------------------------------------------------
zone = pcbnew.ZONE(board)
zone.SetLayer(pcbnew.B_Cu)
zone.SetNet(nets.get("GND") or nets["/GND"])  # power symbol / old local label
zone.SetZoneName("GND_bottom")
zone.SetLocalClearance(MM(0.3))
zone.SetMinThickness(MM(0.25))
zone.SetPadConnection(pcbnew.ZONE_CONNECTION_THERMAL)
ol = zone.Outline()
ol.NewOutline()
for (x, y) in corners:
    ol.Append(MM(ORIGIN[0] + x), MM(ORIGIN[1] + y))
board.Add(zone)

pcbnew.ZONE_FILLER(board).Fill(board.Zones())
board.Save(board_path)
print("footprints:", len(fps), "nets:", len(nets), "board: %.1f x %.1f mm" % (W, H))
