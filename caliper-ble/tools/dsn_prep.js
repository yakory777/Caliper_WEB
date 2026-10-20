// Prepare a KiCad-exported Specctra DSN for Freerouting:
//  - inset the boundary polygon so routes keep the board's copper-to-edge clearance
//  - GND: by default keep the B.Cu pour as a plane (GND pads get vias down to it) and
//    drop the F.Cu one; gnd_mode=tracks drops both so GND gets real tracks (Freerouting
//    does not check that a plane stays in one piece once other tracks cut it)
//  - raise the routing clearance a little (see below)
// Usage: node dsn_prep.js <in.dsn> <out.dsn> [shrink_um=300] [clearance_um=230] [gnd_mode=plane|tracks]
const fs = require("fs");
const [src, dst, shrinkArg] = process.argv.slice(2);
const shrink = Number(shrinkArg || 300);
let t = fs.readFileSync(src, "utf8");

// offset every edge inwards and intersect neighbours (simple polygon, no tiny edges)
function inset(pts, d) {
  const n = pts.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % n];
    area += x0 * y1 - x1 * y0;
  }
  const s = area > 0 ? 1 : -1; // CCW: inside is to the left of each edge
  const lines = pts.map((p, i) => {
    const q = pts[(i + 1) % n];
    const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy);
    const nx = (-dy / len) * s * d, ny = (dx / len) * s * d;
    return { p: [p[0] + nx, p[1] + ny], d: [dx, dy] };
  });
  return lines.map((b, i) => {
    const a = lines[(i - 1 + n) % n];
    const den = a.d[0] * b.d[1] - a.d[1] * b.d[0];
    const k = ((b.p[0] - a.p[0]) * b.d[1] - (b.p[1] - a.p[1]) * b.d[0]) / den;
    return [Math.round(a.p[0] + k * a.d[0]), Math.round(a.p[1] + k * a.d[1])];
  });
}

t = t.replace(/\(boundary\s+\(path pcb 0([\s\d.-]+)\)\s*\)/, (_, nums) => {
  const v = nums.trim().split(/\s+/).map(Number);
  let pts = [];
  for (let i = 0; i < v.length; i += 2) pts.push([v[i], v[i + 1]]);
  const [f, l] = [pts[0], pts[pts.length - 1]];
  if (f[0] === l[0] && f[1] === l[1]) pts.pop();
  pts = inset(pts, shrink);
  pts.push(pts[0]);
  return `(boundary\n      (path pcb 0  ${pts.map((p) => p.join(" ")).join("  ")})\n    )`;
});
// route with extra clearance margin: Freerouting necks tracks down at small pads and
// fix_widths.py widens them back afterwards, which eats into the clearance
const clr = Number(process.argv[5] || 230);
t = t.replace(/\(clearance 200\)/g, `(clearance ${clr})`);
const before = t.length;
t = t.replace(/\s*\(plane \/?GND \(polygon F\.Cu[^)]*\)\)/, "");
if (process.argv[6] === "tracks") t = t.replace(/\s*\(plane \/?GND \(polygon B\.Cu[^)]*\)\)/, "");
fs.writeFileSync(dst, t);
console.log("F.Cu plane removed:", before !== t.length, "| B.Cu plane kept:", /\(plane \/?GND \(polygon B\.Cu/.test(t));
