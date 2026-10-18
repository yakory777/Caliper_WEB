# Specctra round trip for Freerouting.
# Usage (KiCad python):
#   python.exe -I specctra.py export <board.kicad_pcb> <out.dsn>
#   python.exe -I specctra.py import <board.kicad_pcb> <in.ses>
import sys

import pcbnew

mode, board_path, path = sys.argv[1:4]
board = pcbnew.LoadBoard(board_path)
if mode == "export":
    ok = pcbnew.ExportSpecctraDSN(board, path)
else:
    ok = pcbnew.ImportSpecctraSES(board, path)
    if ok:
        pcbnew.ZONE_FILLER(board).Fill(board.Zones())
        board.Save(board_path)
print(mode, "ok" if ok else "FAILED")
sys.exit(0 if ok else 1)
