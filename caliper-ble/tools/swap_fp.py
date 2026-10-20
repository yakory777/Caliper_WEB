# Swap one footprint on the board for another library footprint, keeping the
# reference, value, symbol link, DNP flag, side, rotation and per-pad nets
# (matched by pad number). Placement is left to place.py.
# Usage (KiCad python): python.exe -I swap_fp.py <board.kicad_pcb> <ref> <lib_dir> <footprint>
import sys

import pcbnew

board_path, ref, lib_dir, name = sys.argv[1:5]
lib = lib_dir.replace("\\", "/").rstrip("/").split("/")[-1].removesuffix(".pretty")

board = pcbnew.LoadBoard(board_path)
old = board.FindFootprintByReference(ref)
nets = {p.GetNumber(): p.GetNet() for p in old.Pads()}

new = pcbnew.FootprintLoad(lib_dir, name)
if new is None:
    raise RuntimeError("footprint not found: %s/%s" % (lib_dir, name))
new.SetFPIDAsString("%s:%s" % (lib, name))
new.SetReference(ref)
new.SetValue(old.GetValue())
new.SetPath(old.GetPath())
new.SetDNP(old.IsDNP())
new.SetPosition(old.GetPosition())
new.SetOrientation(old.GetOrientation())
if old.IsFlipped():
    new.Flip(new.GetPosition(), False)

missing = set()
for p in new.Pads():
    if p.GetNumber() in nets:
        p.SetNet(nets[p.GetNumber()])
    elif p.GetNumber():
        missing.add(p.GetNumber())

board.Remove(old)
board.Add(new)
pcbnew.SaveBoard(board_path, board)
print("%s -> %s:%s, %d pads" % (ref, lib, name, len(new.Pads())))
if missing:
    print("pads without a net source:", sorted(missing))
