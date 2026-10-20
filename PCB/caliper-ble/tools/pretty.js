// Draw the caliper-ble schematic in a readable style: framed, tinted blocks with real
// wires, power symbols and notes, as described in pretty_layout.js. Symbols of blocks
// not described there yet fall back to tidy.js style (short stub + label per pin).
// Every label, wire, junction, text, rectangle and power symbol is regenerated, so
// the script can be rerun after editing the layout.
// Usage: node pretty.js <sch> <reference.net>        rewrite the schematic
//        node pretty.js <sch> <reference.net> --pins  print pin endpoints of drawn parts
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { blocks, fallback, power: POWER, title } = require("./pretty_layout.js");
const [schPath, netPath, mode] = process.argv.slice(2);
const txt = fs.readFileSync(schPath, "utf8");

const G = 2.54, STUB = 2.54;
const snap = v => Math.round(v / G) * G;
const r2 = v => Math.round(v * 100) / 100;
const uuid = () => crypto.randomUUID();
const ROOT = txt.match(/^\(kicad_sch[\s\S]*?\(uuid "?([0-9a-f-]+)"?\)/)[1];

// ---- s-expression top-level splitting -------------------------------------
function topItems(t) {
  const items = []; let d = 0, start = -1, inStr = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '"' && t.charCodeAt(i - 1) !== 92) inStr = !inStr;
    if (inStr) continue;
    if (c === "(") { d++; if (d === 2) start = i; }
    else if (c === ")") { if (d === 2) items.push(t.slice(start, i + 1)); d--; }
  }
  return items;
}
const items = topItems(txt);
const kindOf = s => s.match(/^\((\w+)/)[1];
const refOf = s => s.match(/\(property "Reference" "([^"]+)"/)[1];
const libOf = s => s.match(/\(lib_id "([^"]+)"\)/)[1];

// ---- library: pins (symbol-local, Y up); power symbols from the KiCad library
const libItem = items.find(s => kindOf(s) === "lib_symbols");
let libSyms = topItems("(x " + libItem.slice(1));
const POWER_LIB = "C:/Program Files/KiCad/9.0/share/kicad/symbols/power.kicad_sym";
const kicadPower = topItems(fs.readFileSync(POWER_LIB, "utf8"));
for (const name of new Set(Object.values(POWER).map(p => p.sym))) {
  const id = "power:" + name;
  if (libSyms.some(s => s.startsWith(`(symbol "${id}"`))) continue;
  const def = kicadPower.find(s => s.startsWith(`(symbol "${name}"`));
  libSyms.push(def.replace(`(symbol "${name}"`, `(symbol "${id}"`));
}
const libPins = {};
for (const sym of libSyms) {
  const name = sym.match(/^\(symbol "([^"]+)"/)[1];
  const pins = [];
  const re = /\(pin \w+ \w+\s+\(at ([-\d.]+) ([-\d.]+) ([-\d.]+)\)[\s\S]*?\(number "([^"]+)"/g;
  let m;
  while ((m = re.exec(sym))) pins.push({ x: +m[1], y: +m[2], a: +m[3], num: m[4] });
  libPins[name] = pins;
}

// ---- reference netlist: ref.pin -> net -------------------------------------
const net = {};
for (const n of fs.readFileSync(netPath, "utf8").split("(net (code").slice(1)) {
  const name = n.match(/\(name "([^"]*)"/)[1].replace(/^\//, "");
  for (const m of n.matchAll(/\(node \(ref "([^"]+)"\) \(pin "([^"]+)"(?:\) \(pinfunction "[^"]*")?(?:\) \(pintype "([^"]*)")?/g))
    net[m[1] + "." + m[2]] = { name, type: m[3] || "" };
}

// ---- geometry ------------------------------------------------------------------
const rot = (x, y, deg) => {
  const r = deg * Math.PI / 180, c = Math.round(Math.cos(r)), s = Math.round(Math.sin(r));
  return [x * c - y * s, x * s + y * c];
};
const place = {};                 // ref -> [x, y, rot, block, mirror]; mirror "y" flips left/right
for (const b of blocks) for (const [ref, p] of Object.entries(b.parts)) place[ref] = [snap(p[0]), snap(p[1]), p[2] || 0, b, p[3]];
for (const [ref, p] of Object.entries(fallback)) if (!place[ref]) place[ref] = [snap(p[0]), snap(p[1]), p[2] || 0, null];

const isPowerSym = s => libOf(s).startsWith("power:") && libOf(s) !== "power:PWR_FLAG";
const symbols = items.filter(s => kindOf(s) === "symbol" && !isPowerSym(s));
const symByRef = Object.fromEntries(symbols.map(s => [refOf(s), s]));
// pin endpoint in schematic coords (Y down) and the direction pointing away from the body
function pinEnds(ref) {
  const [x, y, r, , mirror] = place[ref];
  return (libPins[libOf(symByRef[ref])] || []).map(lp => {
    const pin = mirror === "y" ? { ...lp, x: -lp.x, a: 180 - lp.a } : lp;
    const [rx, ry] = rot(pin.x, pin.y, r);
    const outDeg = ((pin.a + 180 + r) % 360 + 360) % 360;
    const [ux, uy] = rot(1, 0, outDeg);
    return { num: pin.num, x: r2(x + rx), y: r2(y - ry), ux, uy: -uy, outDeg };
  });
}
function pinAt(spec) {
  const [ref, num] = spec.split(".");
  if (!place[ref]) throw new Error("no placement for " + ref);
  const p = pinEnds(ref).find(p => p.num === num);
  if (!p) throw new Error("no pin " + spec);
  return p;
}
// point spec: "REF.PIN" | [x, y] | {p: spec, dx, dy}; inside a wire also ["x", X] / ["y", Y]
function pt(spec, prev) {
  if (typeof spec === "string") { const p = pinAt(spec); return [p.x, p.y]; }
  if (Array.isArray(spec) && spec[0] === "x") return [r2(spec[1]), prev[1]];
  if (Array.isArray(spec) && spec[0] === "y") return [prev[0], r2(spec[1])];
  if (Array.isArray(spec)) return [r2(spec[0]), r2(spec[1])];
  const [x, y] = pt(spec.p, prev);
  return [r2(x + (spec.dx || 0)), r2(y + (spec.dy || 0))];
}

if (mode === "--pins") {
  for (const b of blocks) for (const ref of Object.keys(b.parts)) {
    const n = pinEnds(ref).map(p => `${p.num}:${(net[ref + "." + p.num] || {}).name || "?"}@${p.x},${p.y}`);
    console.log(ref.padEnd(6), n.join("  "));
  }
  process.exit(0);
}

// ---- emitters --------------------------------------------------------------------
const extra = [], segs = [], conn = []; // conn: points that attach to wires (pins, labels, power)
const font = (size, more = "") => `(effects\n\t\t\t(font\n\t\t\t\t(size ${size} ${size})${more}\n\t\t\t)`;
// wires are collected first and written after being split at T-points
function wire(x1, y1, x2, y2) {
  if (x1 !== x2 || y1 !== y2) segs.push([x1, y1, x2, y2]);
}
const wireItem = ([x1, y1, x2, y2]) =>
  `(wire\n\t\t(pts\n\t\t\t(xy ${x1} ${y1}) (xy ${x2} ${y2})\n\t\t)\n\t\t(stroke\n\t\t\t(width 0)\n\t\t\t(type default)\n\t\t)\n\t\t(uuid "${uuid()}")\n\t)`;
function label(name, x, y, deg) {
  const just = deg === 180 || deg === 270 ? "right bottom" : "left bottom";
  conn.push([x, y]);
  extra.push(`(label "${name}"\n\t\t(at ${x} ${y} ${deg})\n\t\t${font(1.27)}\n\t\t\t(justify ${just})\n\t\t)\n\t\t(uuid "${uuid()}")\n\t)`);
}
function noConnect(x, y) {
  extra.push(`(no_connect\n\t\t(at ${x} ${y})\n\t\t(uuid "${uuid()}")\n\t)`);
}
function text(x, y, s, size, opts = {}) {
  const more = (opts.bold ? "\n\t\t\t\t(bold yes)" : "") + (opts.italic ? "\n\t\t\t\t(italic yes)" : "") +
    (opts.color ? `\n\t\t\t\t(color ${opts.color.join(" ")} 1)` : "");
  const esc = s.replace(/"/g, '\\"').replace(/\n/g, "\\n");
  extra.push(`(text "${esc}"\n\t\t(exclude_from_sim no)\n\t\t(at ${x} ${y} 0)\n\t\t${font(size, more)}\n\t\t\t(justify left top)\n\t\t)\n\t\t(uuid "${uuid()}")\n\t)`);
}
function polyline(pts, stroke, width = 0.3) {
  extra.push(`(polyline\n\t\t(pts\n\t\t\t${pts.map(([x, y]) => `(xy ${x} ${y})`).join(" ")}\n\t\t)\n\t\t(stroke\n\t\t\t(width ${width})\n\t\t\t(type solid)\n\t\t\t(color ${stroke.join(" ")} 1)\n\t\t)\n\t\t(fill\n\t\t\t(type none)\n\t\t)\n\t\t(uuid "${uuid()}")\n\t)`);
}
function rect(x1, y1, x2, y2, stroke, fill, width = 0.3, type = "solid") {
  const fl = fill ? `(fill\n\t\t\t(type color)\n\t\t\t(color ${fill.join(" ")} 1)\n\t\t)` : `(fill\n\t\t\t(type none)\n\t\t)`;
  extra.push(`(rectangle\n\t\t(start ${x1} ${y1})\n\t\t(end ${x2} ${y2})\n\t\t(stroke\n\t\t\t(width ${width})\n\t\t\t(type ${type})\n\t\t\t(color ${stroke.join(" ")} 1)\n\t\t)\n\t\t${fl}\n\t\t(uuid "${uuid()}")\n\t)`);
}
let pwrN = 0;
const powerSyms = [], powerPts = [];
// power symbol whose body points `dir` on screen ("up" | "down" | "left" | "right")
function powerSym(netName, x, y, dir) {
  const p = POWER[netName];
  if (!p) throw new Error("not a power net: " + netName);
  const ground = p.sym === "GND";
  dir = dir || (ground ? "down" : "up");
  const r = (ground ? { down: 0, right: 90, up: 180, left: 270 } : { up: 0, left: 90, down: 180, right: 270 })[dir];
  // value text sits beyond the body, always horizontal
  const off = { up: [0, -3.56], down: [0, 3.81], left: [-2.54, 0], right: [2.54, 0] }[dir];
  const just = dir === "left" ? "\n\t\t\t\t(justify right)" : dir === "right" ? "\n\t\t\t\t(justify left)" : "";
  const ref = "#PWR0" + String(++pwrN).padStart(2, "0");
  conn.push([x, y]);
  powerPts.push([x, y]);
  const prop = (name, val, px, py, hide, j = "") =>
    `(property "${name}" "${val}"\n\t\t\t(at ${r2(px)} ${r2(py)} 0)\n\t\t\t(effects\n\t\t\t\t(font\n\t\t\t\t\t(size 1.27 1.27)\n\t\t\t\t)${j}${hide ? "\n\t\t\t\t(hide yes)" : ""}\n\t\t\t)\n\t\t)`;
  powerSyms.push(`(symbol\n\t\t(lib_id "power:${p.sym}")\n\t\t(at ${x} ${y} ${r})\n\t\t(unit 1)\n\t\t(exclude_from_sim no)\n\t\t(in_bom yes)\n\t\t(on_board yes)\n\t\t(dnp no)\n\t\t(uuid "${uuid()}")\n\t\t` +
    [prop("Reference", ref, x, y, true), prop("Value", p.value, x + off[0], y + off[1], false, just.replace(/\t\t\t\t\(/, "\t\t\t\t(")),
     prop("Footprint", "", x, y, true), prop("Datasheet", "", x, y, true)].join("\n\t\t") +
    `\n\t\t(pin "1"\n\t\t\t(uuid "${uuid()}")\n\t\t)\n\t\t(instances\n\t\t\t(project "caliper-ble"\n\t\t\t\t(path "/${ROOT}"\n\t\t\t\t\t(reference "${ref}")\n\t\t\t\t\t(unit 1)\n\t\t\t\t)\n\t\t\t)\n\t\t)\n\t)`);
}
const dirOf = (ux, uy) => ux > 0 ? "right" : ux < 0 ? "left" : uy > 0 ? "down" : "up";

// ---- symbols: move, set fields ------------------------------------------------------
function setField(sym, name, x, y, symRot, just, hide) {
  const re = new RegExp(`\\(property "${name}" "[^"]*"\\s+\\(at [-\\d.]+ [-\\d.]+ [-\\d.]+\\)[\\s\\S]*?\\n\\t\\t\\)`);
  return sym.replace(re, p => {
    p = p.replace(/(\(at )[-\d.]+ [-\d.]+ [-\d.]+\)/, `$1${r2(x)} ${r2(y)} ${symRot})`);
    p = p.replace(/\s*\(justify [^)]*\)/, "");
    if (just) p = p.replace(/(\(font[\s\S]*?\n(\t+)\))/, `$1\n$2(justify ${just})`);
    if (hide !== undefined) {
      p = p.replace(/\s*\(hide yes\)/, "");
      if (hide) p = p.replace(/(\n\t\t\t\))(\n\t\t\))$/, "\n\t\t\t\t(hide yes)$1$2");
    }
    return p;
  });
}
// Reference/Value offsets [[rx, ry], [vx, vy], justify]
function fieldPos(ref, lib, r) {
  if (/^Connector_Generic:Conn_01x/.test(lib)) return [[2.54, -1.27], [2.54, 1.27], "left"];
  if (lib === "Connector:TestPoint") return [[2.54, -3.81], [2.54, -1.27], "left"];
  if (lib === "Switch:SW_Push") return [[5.08, -1.27], [5.08, 1.27], null];
  if (/^Device:(R|C)$/.test(lib)) return r === 0 || r === 180 ? [[2.54, -1.27], [2.54, 1.27], "left"] : [[0, -2.54], [0, 2.54], null];
  if (lib === "Device:LED") return [[0, -3.81], [0, 3.81], null];
  return null;
}
const out = [], missing = [];
for (const it of items) {
  const k = kindOf(it);
  if (["label", "wire", "no_connect", "junction", "text", "title_block", "rectangle", "text_box", "polyline"].includes(k)) continue;
  if (k === "lib_symbols") { out.push("(lib_symbols\n\t\t" + libSyms.join("\n\t\t") + "\n\t)"); continue; }
  if (k !== "symbol") { out.push(it); continue; }
  if (isPowerSym(it)) continue; // regenerated
  const ref = refOf(it), p = place[ref];
  if (!p) { missing.push(ref); out.push(it); continue; }
  const [, ox, oy] = it.match(/^\(symbol\s+\(lib_id "[^"]+"\)\s+\(at ([-\d.]+) ([-\d.]+) [-\d.]+\)/).map(Number);
  const [nx, ny, nr, blk, mirror] = p, dx = nx - ox, dy = ny - oy;
  let s = it.replace(/^(\(symbol\s+\(lib_id "[^"]+"\)\s+\(at )[-\d.]+ [-\d.]+ [-\d.]+\)(\s+\(mirror \w\))?/,
    `$1${r2(nx)} ${r2(ny)} ${nr})${mirror ? `\n\t\t(mirror ${mirror})` : ""}`);
  s = s.replace(/(\(property "[^"]+" "[^"]*"\s+\(at )([-\d.]+) ([-\d.]+) ([-\d.]+)\)/g,
    (_, a, x, y, ang) => `${a}${r2(+x + dx)} ${r2(+y + dy)} ${ang})`);
  const f = (blk && blk.fields && blk.fields[ref]) || fieldPos(ref, libOf(it), nr);
  if (f) {
    // a null offset hides that field
    for (const [i, name] of [[0, "Reference"], [1, "Value"]]) {
      if (f[i]) s = setField(s, name, nx + f[i][0], ny + f[i][1], nr, f[2], false);
      else s = setField(s, name, nx, ny, nr, null, true);
    }
  }
  out.push(s);
}

// ---- drawn blocks ---------------------------------------------------------------------
for (const b of blocks) {
  const [x1, y1, x2, y2] = b.frame;
  rect(x1, y1, x2, y2, b.color.stroke, b.color.fill, 0.35);
  text(x1 + 2.54, y1 + 2.54, b.title, 2.2, { bold: true, color: b.color.title });
  // dashed inner frames, e.g. an assembly variant; title top-left unless placed explicitly
  for (const [sx1, sy1, sx2, sy2, st, tx, ty] of b.subframes || []) {
    rect(sx1, sy1, sx2, sy2, b.color.stroke, null, 0.25, "dash");
    text(tx ?? sx1 + 1.27, ty ?? sy1 + 1.27, st, 1.4, { italic: true, color: b.color.title });
  }
  for (const w of b.wires || []) {
    let prev = null;
    for (const spec of w) {
      const p = pt(spec, prev);
      if (prev) wire(prev[0], prev[1], p[0], p[1]);
      prev = p;
    }
  }
  for (const [n, at, dir] of b.power || []) { const [x, y] = pt(at); powerSym(n, x, y, dir); }
  for (const [n, at, deg] of b.labels || []) { const [x, y] = pt(at); label(n, x, y, deg || 0); }
  for (const at of b.nc || []) { const [x, y] = pt(at); noConnect(x, y); }
  for (const [x, y, s, size, bold] of b.notes || []) text(x, y, s, size || 1.4, { color: b.color.note, bold });
  // diagram graphics: white boxes with a caption, arrows with a head at the end
  for (const [bx1, by1, bx2, by2, s] of b.boxes || []) {
    rect(bx1, by1, bx2, by2, b.color.stroke, [255, 255, 255], 0.25);
    text(bx1 + 1.27, by1 + 1.27, s, 1.4, { color: b.color.note });
  }
  for (const pts of b.lines || []) polyline(pts, b.color.stroke, 0.2);
  for (const [ax1, ay1, ax2, ay2] of b.arrows || []) {
    polyline([[ax1, ay1], [ax2, ay2]], b.color.stroke);
    const len = Math.hypot(ax2 - ax1, ay2 - ay1), ux = (ax2 - ax1) / len, uy = (ay2 - ay1) / len, h = 1.2;
    polyline([[r2(ax2 - h * ux - h * 0.6 * uy), r2(ay2 - h * uy + h * 0.6 * ux)], [ax2, ay2],
              [r2(ax2 - h * ux + h * 0.6 * uy), r2(ay2 - h * uy - h * 0.6 * ux)]], b.color.stroke);
  }
}

// ---- fallback: stub + label / power symbol per pin -----------------------------------
for (const [ref, p] of Object.entries(place)) {
  if (p[3]) continue;
  const seen = new Set();
  for (const e of pinEnds(ref)) {
    const key = e.x + "," + e.y;
    const n = net[ref + "." + e.num] || { "#FLG01": { name: "VBUS" }, "#FLG02": { name: "GND" } }[ref];
    if (!n || seen.has(key)) continue;
    seen.add(key);
    if (n.name.startsWith("unconnected-")) { if (n.type !== "no_connect") noConnect(e.x, e.y); continue; }
    if (ref.startsWith("#FLG")) continue; // flag pin sits on its own power symbol below
    const sx = r2(e.x + e.ux * STUB), sy = r2(e.y + e.uy * STUB);
    wire(e.x, e.y, sx, sy);
    if (POWER[n.name]) powerSym(n.name, sx, sy, dirOf(e.ux, e.uy));
    else label(n.name, sx, sy, e.outDeg);
  }
  if (ref.startsWith("#FLG")) {
    const e = pinEnds(ref)[0];
    powerSym({ "#FLG01": "VBUS", "#FLG02": "GND" }[ref], e.x, e.y);
  }
}

// ---- junctions: 3+ arms meeting at a point -----------------------------------------
const pinPts = [];
for (const ref of Object.keys(place)) for (const e of pinEnds(ref)) pinPts.push([e.x, e.y, ref]);
const cand = new Map();
for (const [x1, y1, x2, y2] of segs) for (const q of [[x1, y1], [x2, y2]]) cand.set(q.join(","), q);
for (const q of [...pinPts, ...powerPts]) cand.set(q[0] + "," + q[1], [q[0], q[1]]); // pin ending mid-wire
const onSeg = ([x, y], [x1, y1, x2, y2]) =>
  (x1 === x2 && x === x1 && y > Math.min(y1, y2) && y < Math.max(y1, y2)) ||
  (y1 === y2 && y === y1 && x > Math.min(x1, x2) && x < Math.max(x1, x2));
const junctions = [];
for (const q of cand.values()) {
  let arms = 0;
  for (const s of segs) {
    if ((s[0] === q[0] && s[1] === q[1]) || (s[2] === q[0] && s[3] === q[1])) arms++;
    else if (onSeg(q, s)) arms += 2;
  }
  // stacked pins of one part count once; a power symbol counts like a pin
  const at = p => p[0] === q[0] && p[1] === q[1];
  const pinHere = new Set(pinPts.filter(at).map(p => p[2])).size + powerPts.filter(at).length;
  if (arms + pinHere >= 3) junctions.push(q);
}
// kicad-cli does not join a wire end to the middle of another wire, so split there
const splitAt = [...cand.values(), ...pinPts, ...powerPts];
for (const s of segs) {
  const cuts = splitAt.filter(q => onSeg(q, s)).map(q => [q[0], q[1]]);
  const horiz = s[1] === s[3], k = horiz ? 0 : 1;
  const ptsOn = [[s[0], s[1]], ...cuts, [s[2], s[3]]].sort((a, b) => a[k] - b[k]);
  for (let i = 1; i < ptsOn.length; i++)
    if (ptsOn[i][k] !== ptsOn[i - 1][k]) extra.push(wireItem([...ptsOn[i - 1], ...ptsOn[i]]));
}
for (const [x, y] of junctions)
  extra.push(`(junction\n\t\t(at ${x} ${y})\n\t\t(diameter 0)\n\t\t(color 0 0 0 0)\n\t\t(uuid "${uuid()}")\n\t)`);

// ---- pins of drawn blocks that nothing touches ------------------------------------------
const touched = ([x, y]) => segs.some(s => (s[0] === x && s[1] === y) || (s[2] === x && s[3] === y) || onSeg([x, y], s)) ||
  conn.some(c => c[0] === x && c[1] === y);
const loose = [];
for (const b of blocks) {
  const ncs = (b.nc || []).map(s => pt(s).join(","));
  for (const ref of Object.keys(b.parts)) for (const e of pinEnds(ref)) {
    if (ncs.includes(e.x + "," + e.y) || touched([e.x, e.y])) continue;
    if ((net[ref + "." + e.num] || {}).type === "no_connect") continue; // NC-type pin, needs no flag
    // pin-to-pin contact with another part
    if (Object.keys(place).some(r => r !== ref && pinEnds(r).some(o => o.x === e.x && o.y === e.y))) continue;
    loose.push(`${ref}.${e.num}`);
  }
}

// ---- assemble -----------------------------------------------------------------------
const res = [];
for (const it of out) {
  if (kindOf(it) === "sheet_instances") res.push(...powerSyms, ...extra);
  res.push(it);
  if (kindOf(it) === "paper") res.push(title);
}
fs.writeFileSync(schPath, "(kicad_sch\n\t" + res.join("\n\t") + "\n)\n");
console.log("symbols without placement:", missing.join(" ") || "none");
console.log("power symbols:", powerSyms.length, " junctions:", junctions.length, " wires:", segs.length);
console.log("untouched pins in drawn blocks:", [...new Set(loose)].join(" ") || "none");
