// Re-layout the caliper-ble schematic: move symbols into blocks, replace all
// labels/wires/no-connects with a short stub + label per pin, add block headings.
// Connectivity is taken from a KiCad netlist exported from the current file.
// Usage: node tidy.js <sch> <netlist.net>
const fs = require("fs");
const crypto = require("crypto");
const [schPath, netPath] = process.argv.slice(2);
const txt = fs.readFileSync(schPath, "utf8");

const G = 2.54, STUB = 2.54;
const snap = v => Math.round(v / G) * G;
const r2 = v => Math.round(v * 100) / 100;
const uuid = () => crypto.randomUUID();

// ---- layout: reference -> [x, y, rotation] -------------------------------
const L = {
  // USB-C и защита
  J1: [40, 60, 0], R1: [75, 45, 0], R2: [85, 45, 0], U1: [90, 85, 0],
  // Зарядка
  U2: [165, 60, 0], C1: [130, 40, 0], C2: [200, 40, 0], R3: [195, 80, 0],
  D1: [135, 90, 0], R4: [152, 90, 90], D2: [135, 102, 0], R5: [152, 102, 90],
  // Аккумулятор и LDO
  J2: [235, 55, 0], U3: [270, 55, 0], C3: [245, 80, 0], C4: [287, 80, 0], C5: [297, 80, 0],
  // Измерение напряжения батареи
  R6: [245, 120, 0], R7: [245, 140, 0], C6: [262, 140, 0],
  // Тестовые точки питания и PWR_FLAG
  TP1: [125, 135, 0], TP2: [138, 135, 0], TP3: [151, 135, 0], TP4: [164, 135, 0],
  "#FLG01": [180, 135, 0], "#FLG02": [195, 135, 0],
  // ESP32-C3
  U4: [365, 75, 0],
  C7: [320, 135, 0], C8: [330, 135, 0], R8: [342, 135, 0], C9: [352, 135, 0],
  SW1: [364, 135, 90], SW2: [377, 135, 90], R9: [389, 135, 0], R10: [399, 135, 0],
  // Считыватель
  R14: [40, 190, 90], R15: [40, 205, 90], R12: [80, 185, 90], R13: [80, 200, 90],
  U6: [105, 230, 0], C12: [130, 222, 0], C13: [140, 222, 0],
  R11: [165, 185, 90], U5: [172, 222, 0], C10: [155, 245, 0], C11: [192, 245, 0],
  J3: [215, 195, 0], TP5: [205, 225, 0], TP6: [215, 225, 0], TP7: [225, 225, 0],
  // Джойстик
  C14: [255, 200, 0], C15: [267, 200, 0], C16: [279, 200, 0], J4: [305, 200, 0],
};
const headings = [
  [20, 25, "USB-C и защита от ESD"], [120, 25, "Зарядка LiPo (TP4056)"],
  [222, 25, "Аккумулятор и LDO 3.3 В"], [222, 108, "Измерение напряжения батареи"],
  [120, 120, "Тестовые точки питания"], [320, 25, "ESP32-C3-MINI-1"],
  [320, 120, "Развязка, EN/BOOT, strapping"], [20, 170, "Плата-считыватель (CLK/DATA)"],
  [240, 180, "Джойстик Nintendo Switch"],
];
const note = "Питание считывателя:\\nВариант A (по умолчанию, считыватель 3.3 В): установить R11, R12, R13 (0 Ом); U5, U6, C10-C13 не устанавливать.\\nВариант B (считыватель 1.5 В): установить U5, U6, C10-C13; снять R11, R12, R13.";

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

// ---- library pins (symbol-local, Y up) -------------------------------------
const libPins = {};
const libItem = items.find(s => kindOf(s) === "lib_symbols");
for (const sym of topItems("(x " + libItem.slice(1) )) {
  const name = sym.match(/^\(symbol "([^"]+)"/)[1];
  const pins = [];
  const re = /\(pin \w+ \w+\s+\(at ([-\d.]+) ([-\d.]+) ([-\d.]+)\)[\s\S]*?\(number "([^"]+)"/g;
  let m;
  while ((m = re.exec(sym))) pins.push({ x: +m[1], y: +m[2], a: +m[3], num: m[4] });
  libPins[name] = pins;
}

// ---- netlist: ref.pin -> net ---------------------------------------------
const net = {};
const ntxt = fs.readFileSync(netPath, "utf8");
for (const n of ntxt.split("(net (code").slice(1)) {
  const name = n.match(/\(name "([^"]*)"/)[1].replace(/^\//, "");
  for (const m of n.matchAll(/\(node \(ref "([^"]+)"\) \(pin "([^"]+)"(?:\) \(pinfunction "[^"]*")?(?:\) \(pintype "([^"]*)")?/g))
    net[m[1] + "." + m[2]] = { name, type: m[3] || "" };
}

// ---- rewrite ------------------------------------------------------------------
const rot = (x, y, deg) => {
  const r = deg * Math.PI / 180, c = Math.round(Math.cos(r)), s = Math.round(Math.sin(r));
  return [x * c - y * s, x * s + y * c];
};
const out = [], extra = [], missing = [], ends = []; // ends: pin endpoints in schematic coords (Y down)
for (const it of items) {
  const k = kindOf(it);
  if (["label", "wire", "no_connect", "junction", "text", "title_block"].includes(k)) continue;
  if (k !== "symbol") { out.push(it); continue; }

  const ref = it.match(/\(property "Reference" "([^"]+)"/)[1];
  const lib = it.match(/\(lib_id "([^"]+)"\)/)[1];
  const [, ox, oy] = it.match(/^\(symbol\s+\(lib_id "[^"]+"\)\s+\(at ([-\d.]+) ([-\d.]+) [-\d.]+\)/).map(Number);
  const p = L[ref];
  if (!p) { missing.push(ref); out.push(it); continue; }
  const [nx, ny, nr] = [snap(p[0]), snap(p[1]), p[2]];
  const dx = nx - ox, dy = ny - oy;
  // move symbol and shift its property positions by the same delta
  let s = it.replace(/^(\(symbol\s+\(lib_id "[^"]+"\)\s+\(at )[-\d.]+ [-\d.]+ [-\d.]+\)/, `$1${r2(nx)} ${r2(ny)} ${nr})`);
  s = s.replace(/(\(property "[^"]+" "[^"]*"\s+\(at )([-\d.]+) ([-\d.]+) ([-\d.]+)\)/g,
    (_, a, x, y, ang) => `${a}${r2(+x + dx)} ${r2(+y + dy)} ${ang})`);
  const f = fieldPos(ref, lib, nr);
  if (f) {
    s = setField(s, "Reference", nx + f[0][0], ny + f[0][1], nr, f[2]);
    s = setField(s, "Value", nx + f[1][0], ny + f[1][1], nr, f[2]);
  }
  out.push(s);

  // stubs + labels
  const seen = new Set();
  for (const pin of libPins[lib] || []) {
    const [rx, ry] = rot(pin.x, pin.y, nr);
    const ex = r2(nx + rx), ey = r2(ny - ry);
    const key = ex + "," + ey;
    // power flags are not in the netlist
    const n = net[ref + "." + pin.num] || { "#FLG01": { name: "VBUS" }, "#FLG02": { name: "GND" } }[ref];
    if (!n) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    if (n.name.startsWith("unconnected-")) {
      if (n.type !== "no_connect") extra.push(`(no_connect\n\t\t(at ${ex} ${ey})\n\t\t(uuid "${uuid()}")\n\t)`);
      continue;
    }
    const outDeg = ((pin.a + 180 + nr) % 360 + 360) % 360; // symbol-local Y-up angle
    const [ux, uy] = rot(1, 0, outDeg);
    ends.push({ ref, net: n.name, ex, ey, ux, uy: -uy, outDeg });
  }
}

// Pins of the same signal net that face each other on one axis get a direct wire.
const POWER = new Set(["GND", "3V3", "VBUS", "BAT", "RD_VCC"]);
const netSize = {};
for (const k in net) netSize[net[k].name] = (netSize[net[k].name] || 0) + 1;
const paired = new Set();
for (const a of ends) for (const b of ends) {
  if (a === b || paired.has(a) || paired.has(b) || a.net !== b.net || POWER.has(a.net) || a.ref === b.ref) continue;
  const dx = b.ex - a.ex, dy = b.ey - a.ey, dist = Math.hypot(dx, dy);
  if (dist > 25 || Math.abs(dx * a.uy - dy * a.ux) > 0.01) continue;      // not on a's axis
  if (dx * a.ux + dy * a.uy <= 0 || a.ux !== -b.ux || a.uy !== -b.uy) continue; // not facing
  paired.add(a); paired.add(b);
  extra.push(wire(a.ex, a.ey, b.ex, b.ey));
  if (netSize[a.net] > 2) extra.push(label(a.net, r2((a.ex + b.ex) / 2), r2((a.ey + b.ey) / 2), 0));
}
// everything else: short stub pointing away from the body + label
for (const e of ends) {
  if (paired.has(e)) continue;
  const sx = r2(e.ex + e.ux * STUB), sy = r2(e.ey + e.uy * STUB);
  extra.push(wire(e.ex, e.ey, sx, sy));
  extra.push(label(e.net, sx, sy, e.outDeg));
}
function wire(x1, y1, x2, y2) {
  return `(wire\n\t\t(pts\n\t\t\t(xy ${x1} ${y1}) (xy ${x2} ${y2})\n\t\t)\n\t\t(stroke\n\t\t\t(width 0)\n\t\t\t(type default)\n\t\t)\n\t\t(uuid "${uuid()}")\n\t)`;
}
// Reference/Value offsets [[rx, ry], [vx, vy], justify]; justify "left" or null (centered).
// Field angle is stored relative to the symbol, so rotated symbols use centered text.
function fieldPos(ref, lib, r) {
  const ic = {
    U1: [[2.54, 8.89], [2.54, 11.43]], U2: [[5.08, 11.43], [5.08, 13.97]],
    U3: [[2.54, 8.89], [2.54, 11.43]], U4: [[5.08, -26.67], [5.08, 27.94]],
    U5: [[2.54, 6.35], [2.54, 8.89]], U6: [[5.08, 11.43], [5.08, 13.97]],
    J1: [[5.08, -21.59], [5.08, 25.4]],
  }[ref];
  if (ic) return [...ic, "left"];
  if (/^Connector_Generic:Conn_01x/.test(lib)) return [[2.54, -1.27], [2.54, 1.27], "left"];
  if (lib === "Connector:TestPoint") return [[2.54, -3.81], [2.54, -1.27], "left"];
  if (lib === "Switch:SW_Push") return [[5.08, -1.27], [5.08, 1.27], null];
  if (/^Device:(R|C)$/.test(lib)) return r === 0 ? [[2.54, -1.27], [2.54, 1.27], "left"] : [[0, -2.54], [0, 2.54], null];
  if (lib === "Device:LED") return [[0, -3.81], [0, 3.81], null];
  return null;
}
function setField(sym, name, x, y, symRot, just) {
  const re = new RegExp(`\\(property "${name}" "[^"]*"\\s+\\(at [-\\d.]+ [-\\d.]+ [-\\d.]+\\)[\\s\\S]*?\\n\\t\\t\\)`);
  return sym.replace(re, p => {
    p = p.replace(/(\(at )[-\d.]+ [-\d.]+ [-\d.]+\)/, `$1${r2(x)} ${r2(y)} ${symRot})`);
    p = p.replace(/\s*\(justify [^)]*\)/, "");
    if (just) p = p.replace(/(\(font[\s\S]*?\n(\t+)\))/, `$1\n$2(justify ${just})`);
    return p;
  });
}
function label(name, x, y, deg) {
  const just = deg === 180 || deg === 270 ? "right bottom" : "left bottom";
  return `(label "${name}"\n\t\t(at ${x} ${y} ${deg})\n\t\t(effects\n\t\t\t(font\n\t\t\t\t(size 1.27 1.27)\n\t\t\t)\n\t\t\t(justify ${just})\n\t\t)\n\t\t(uuid "${uuid()}")\n\t)`;
}
const text = (x, y, s, size, bold) =>
  `(text "${s}"\n\t\t(exclude_from_sim no)\n\t\t(at ${x} ${y} 0)\n\t\t(effects\n\t\t\t(font\n\t\t\t\t(size ${size} ${size})${bold ? "\n\t\t\t\t(bold yes)" : ""}\n\t\t\t)\n\t\t\t(justify left bottom)\n\t\t)\n\t\t(uuid "${uuid()}")\n\t)`;
for (const [x, y, s] of headings) extra.push(text(x, y, s, 2, true));
extra.push(text(20, 268, note, 1.5, false));

const title = `(title_block\n\t\t(title "BLE-штангенциркуль на ESP32-C3")\n\t\t(date "2026-10-19")\n\t\t(rev "1")\n\t\t(comment 1 "Ревизия 1: схема по ТЗ caliper-pcb-tz.md")\n\t)`;

// assemble: header items, title block after paper, then symbols etc, extras before sheet_instances
const res = [];
for (const it of out) {
  if (kindOf(it) === "sheet_instances") res.push(...extra);
  res.push(it);
  if (kindOf(it) === "paper") res.push(title);
}
fs.writeFileSync(schPath, "(kicad_sch\n\t" + res.join("\n\t") + "\n)\n");
console.log("symbols without layout:", missing.join(" ") || "none");
console.log("added items:", extra.length);
