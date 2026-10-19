// Prepare a KiCad-exported Specctra DSN for Freerouting:
//  - shrink the (rectangular) boundary so routes keep the board's copper-to-edge clearance
//  - drop GND "plane" so GND is routed with real tracks (the bottom pour only adds to it)
//  - raise the routing clearance a little (see below)
// Usage: node dsn_prep.js <in.dsn> <out.dsn> [shrink_um=300] [clearance_um=230]
const fs = require("fs");
const [src, dst, shrinkArg] = process.argv.slice(2);
const shrink = Number(shrinkArg || 300);
let t = fs.readFileSync(src, "utf8");

t = t.replace(/\(boundary\s+\(path pcb 0([\s\d.-]+)\)\s*\)/, (_, nums) => {
  const v = nums.trim().split(/\s+/).map(Number);
  const xs = v.filter((_, i) => i % 2 === 0), ys = v.filter((_, i) => i % 2 === 1);
  const x0 = Math.min(...xs) + shrink, x1 = Math.max(...xs) - shrink;
  const y0 = Math.min(...ys) + shrink, y1 = Math.max(...ys) - shrink;
  return `(boundary\n      (path pcb 0  ${x1} ${y0}  ${x0} ${y0}  ${x0} ${y1}  ${x1} ${y1}  ${x1} ${y0})\n    )`;
});
// route with extra clearance margin: Freerouting necks tracks down at small pads and
// fix_widths.py widens them back afterwards, which eats into the clearance
const clr = Number(process.argv[5] || 230);
t = t.replace(/\(clearance 200\)/g, `(clearance ${clr})`);
const before = t.length;
t = t.replace(/\s*\(plane \/GND \(polygon[^)]*\)\)/, "");
fs.writeFileSync(dst, t);
console.log("plane removed:", before !== t.length);
