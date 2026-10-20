// Add the display block parts (TZ rev. 2, section 11) and the small additions from
// schematic-spec.md: GPIO9 pull-up, joystick supply jumpers, test points.
// Symbols are inserted at a parking spot; pretty.js places and wires them.
// Parts already present are skipped, so the script can be rerun.
// Usage: node add_lcd.js <sch>
const fs = require("fs");
const crypto = require("crypto");
const f = process.argv[2];
let t = fs.readFileSync(f, "utf8");
const LIBDIR = "C:/Program Files/KiCad/9.0/share/kicad/symbols/";
const ROOT = t.match(/^\(kicad_sch[\s\S]*?\(uuid "?([0-9a-f-]+)"?\)/)[1];
const uuid = () => crypto.randomUUID();

// copy a library symbol into lib_symbols as "<lib>:<name>"
function addLibSym(lib, name, as = name) {
  const id = `${lib}:${as}`;
  if (t.includes(`(symbol "${id}"`)) return;
  const src = fs.readFileSync(LIBDIR + lib + ".kicad_sym", "utf8").replace(/\r\n/g, "\n");
  const i = src.indexOf(`\t(symbol "${name}"\n`);
  if (i < 0) throw new Error("no " + lib + ":" + name);
  const def = src.slice(i, src.indexOf('\n\t(symbol "', i + 5))
    .replace(`(symbol "${name}"`, `(symbol "${id}"`)
    .replace(new RegExp(`\\(symbol "${name}_`, "g"), `(symbol "${as}_`)
    .replace(/^/gm, "\t");
  const ls = t.indexOf("\t(lib_symbols\n") + "\t(lib_symbols\n".length;
  t = t.slice(0, ls) + def + "\n" + t.slice(ls);
}
addLibSym("Connector_Generic", "Conn_01x12");
addLibSym("Transistor_BJT", "Q_NPN_BEC");

const prop = (name, val, hide) =>
  `\t\t(property "${name}" "${val}"\n\t\t\t(at 0 0 0)\n\t\t\t(effects\n\t\t\t\t(font\n\t\t\t\t\t(size 1.27 1.27)\n\t\t\t\t)${hide ? "\n\t\t\t\t(hide yes)" : ""}\n\t\t\t)\n\t\t)`;
function symbol(ref, lib, value, fp, descr, pins, { dnp = false, bom = true } = {}) {
  if (t.includes(`(property "Reference" "${ref}"`)) return false;
  const s = `\t(symbol\n\t\t(lib_id "${lib}")\n\t\t(at 0 0 0)\n\t\t(unit 1)\n\t\t(exclude_from_sim no)\n` +
    `\t\t(in_bom ${bom ? "yes" : "no"})\n\t\t(on_board yes)\n\t\t(dnp ${dnp ? "yes" : "no"})\n\t\t(uuid "${uuid()}")\n` +
    [prop("Reference", ref), prop("Value", value), prop("Footprint", fp, true), prop("Datasheet", "", true),
     prop("Description", descr, true)].join("\n") + "\n" +
    pins.map(p => `\t\t(pin "${p}"\n\t\t\t(uuid "${uuid()}")\n\t\t)`).join("\n") +
    `\n\t\t(instances\n\t\t\t(project "caliper-ble"\n\t\t\t\t(path "/${ROOT}"\n\t\t\t\t\t(reference "${ref}")\n\t\t\t\t\t(unit 1)\n\t\t\t\t)\n\t\t\t)\n\t\t)\n\t)\n`;
  const at = t.indexOf("\t(sheet_instances");
  t = t.slice(0, at) + s + t.slice(at);
  return true;
}
const R = (ref, value, opts) => symbol(ref, "Device:R", value, "Resistor_SMD:R_0603_1608Metric", "Resistor", ["1", "2"], opts);
const C = (ref, value, fp) => symbol(ref, "Device:C", value, `Capacitor_SMD:${fp}`, "Unpolarized capacitor", ["1", "2"]);
const TP = (ref, value) => symbol(ref, "Connector:TestPoint", value, "TestPoint:TestPoint_Pad_D1.5mm", "test point", ["1"], { bom: false });

const added = [
  // display: FPC pads, backlight switch, decoupling, CS/RESET jumpers
  symbol("P1", "Connector_Generic:Conn_01x12", "LBS147TC-IG01", "Caliper:LCD_LBS147TC_FPC12_P0.7mm",
    "LCD 1.47in ST7789V3 172x320, FPC 12 pins 0.7 mm soldered to pads", [...Array(12)].map((_, i) => String(i + 1))),
  symbol("Q1", "Transistor_BJT:Q_NPN_BEC", "S8050 (J3Y)", "Package_TO_SOT_SMD:SOT-23",
    "NPN backlight switch, SOT-23 1=B 2=E 3=C (MMBT3904 fits)", ["1", "2", "3"]),
  R("R16", "0R"), R("R17", "0R"), R("R18", "1k"), R("R19", "10k"), R("R20", "10R"),
  R("R21", "0R", { dnp: true }), R("R22", "0R", { dnp: true }),
  C("C17", "100nF", "C_0603_1608Metric"), C("C18", "10uF", "C_0805_2012Metric"),
  // GPIO9 pull-up, joystick supply: 0R from 3V3 or (DNP) from GPIO21
  R("R23", "10k"), R("R24", "0R"), R("R25", "0R", { dnp: true }),
  TP("TP8", "LCD_SCK"), TP("TP9", "LCD_MOSI"), TP("TP10", "LCD_DC"), TP("TP11", "GPIO21"),
];
fs.writeFileSync(f, t);
console.log("added", added.filter(Boolean).length, "symbols");
