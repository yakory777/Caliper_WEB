# Add footprints that are in the schematic netlist but not on the board yet
# (like "Update PCB from schematic" for new parts only). New parts are parked in a
# row right of the board; nets of all pads are then set by sync_nets.py.
# Usage (KiCad python): python.exe -I add_new_fps.py <board.kicad_pcb> <netlist.net>
import os
import re
import sys

import pcbnew

board_path, net_path = sys.argv[1], sys.argv[2]
proj_dir = os.path.dirname(os.path.abspath(board_path))
STOCK = r"C:\Program Files\KiCad\9.0\share\kicad\footprints"
LIBS = {name: os.path.join(proj_dir, "libs", name + ".pretty") for name in ("Espressif", "Caliper")}
MM = pcbnew.FromMM
PARK = (135.0, 100.0)  # first parking spot, mm; one part every 5 mm down

with open(net_path, encoding="utf-8") as f:
    text = f.read()
comps = {}
for m in re.finditer(r'\(comp \(ref "([^"]+)"\)(.*?)\(tstamps "([0-9a-f-]{36})"\)', text, re.S):
    ref, body, ts = m.group(1), m.group(2), m.group(3)
    comps[ref] = dict(value=re.search(r'\(value "([^"]*)"\)', body).group(1),
                      footprint=re.search(r'\(footprint "([^"]*)"\)', body).group(1),
                      tstamp=ts, dnp='(property (name "dnp")' in body)

board = pcbnew.LoadBoard(board_path)
have = {fp.GetReference() for fp in board.GetFootprints()}
added = []
for ref in sorted(set(comps) - have, key=lambda r: (re.sub(r"\d", "", r), int(re.sub(r"\D", "", r) or 0))):
    c = comps[ref]
    lib, name = c["footprint"].split(":", 1)
    fp = pcbnew.FootprintLoad(LIBS.get(lib, os.path.join(STOCK, lib + ".pretty")), name)
    if fp is None:
        raise RuntimeError("footprint not found: " + c["footprint"])
    fp.SetFPIDAsString(c["footprint"])
    fp.SetReference(ref)
    fp.SetValue(c["value"])
    fp.SetPath(pcbnew.KIID_PATH("/" + c["tstamp"]))
    fp.SetDNP(c["dnp"])
    fp.SetPosition(pcbnew.VECTOR2I(MM(PARK[0]), MM(PARK[1] + 5 * len(added))))
    board.Add(fp)
    added.append(ref)

pcbnew.SaveBoard(board_path, board)
print("added:", " ".join(added) or "none")
extra = sorted(have - set(comps))
if extra:
    print("on board but not in schematic:", " ".join(extra))
