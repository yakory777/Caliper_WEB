# Bring pad and zone nets in line with a KiCad netlist exported from the
# schematic (kicad-cli sch export netlist). Footprints must already match;
# only net assignment changes. Stale nets are left for KiCad to drop on save.
# Usage (KiCad python): python.exe -I sync_nets.py <board.kicad_pcb> <netlist.net>
import re
import sys

import pcbnew

board_path, net_path = sys.argv[1], sys.argv[2]
with open(net_path, encoding="utf-8") as f:
    text = f.read()

pins = {}
for n in text.split("(net (code")[1:]:
    name = re.search(r'\(name "([^"]*)"', n).group(1)
    for r, p in re.findall(r'\(node \(ref "([^"]+)"\) \(pin "([^"]+)"', n):
        pins[(r, p)] = name

board = pcbnew.LoadBoard(board_path)
footprints = list(board.GetFootprints())
zones = list(board.Zones())


def net(name):
    ni = board.FindNet(name)
    if ni is None:
        ni = pcbnew.NETINFO_ITEM(board, name)
        board.Add(ni)
    return ni


renames = {}
for fp in footprints:
    for pad in fp.Pads():
        old, new = pad.GetNetname(), pins.get((fp.GetReference(), pad.GetNumber()), "")
        if old == new:
            continue
        if old and new:
            renames.setdefault(old, set()).add(new)
        pad.SetNet(net(new) if new else board.FindNet(""))

# a net that still exists in the netlist only lost some pins (e.g. swapped connector pins)
renames = {o: n for o, n in renames.items() if o not in set(pins.values())}
for old, new in renames.items():
    if len(new) != 1:
        raise RuntimeError(f"net {old} split into {sorted(new)}")
renames = {o: n.pop() for o, n in renames.items()}

for z in zones:
    if z.GetNetname() in renames:
        z.SetNet(net(renames[z.GetNetname()]))

pcbnew.SaveBoard(board_path, board)
for o, n in sorted(renames.items()):
    print(f"{o} -> {n}")
