// One-off schematic edits for the PCB pass (KiCad 9 syntax, UTF-8 safe).
// Usage: node sch_edit.js <sch>
const fs = require("fs");
const f = process.argv[2];
let t = fs.readFileSync(f, "utf8");
const LIBDIR = "C:/Program Files/KiCad/9.0/share/kicad/symbols/";

// placed symbol block for a reference
function symBlock(ref) {
  const r = t.indexOf(`(property "Reference" "${ref}"`);
  if (r < 0) throw new Error("no " + ref);
  const s = t.lastIndexOf("\n\t(symbol\n", r) + 1;
  const e = t.indexOf("\n\t)\n", r) + 3;
  return [s, e];
}
function editSym(ref, fn) {
  const [s, e] = symBlock(ref);
  t = t.slice(0, s) + fn(t.slice(s, e)) + t.slice(e);
}
const setProp = (blk, name, val) =>
  blk.replace(new RegExp(`(\\(property "${name}" )"[^"]*"`), `$1"${val}"`);

// 1. TXB0102: VSSOP (0.5 mm pitch) -> DCT / TSSOP-8 0.65 mm, same pinout
const lib = fs.readFileSync(LIBDIR + "Logic_LevelTranslator.kicad_sym", "utf8");
const i = lib.indexOf('\t(symbol "TXB0102DCT"');
const dct = lib.slice(i, lib.indexOf('\n\t(symbol "', i + 5))
  .replace('(symbol "TXB0102DCT"', '(symbol "Logic_LevelTranslator:TXB0102DCT"')
  .replace(/^/gm, "\t");
if (!t.includes('(symbol "Logic_LevelTranslator:TXB0102DCT"')) {
  const ls = t.indexOf("\t(lib_symbols\n") + "\t(lib_symbols\n".length;
  t = t.slice(0, ls) + dct + "\n" + t.slice(ls);
}
editSym("U6", b => setProp(setProp(
  b.replace('(lib_id "Logic_LevelTranslator:TXB0102DCU")', '(lib_id "Logic_LevelTranslator:TXB0102DCT")'),
  "Value", "TXB0102DCT"), "Footprint", "Package_SO:TSSOP-8_3x3mm_P0.65mm"));

// 2. TP4056: footprint without 0.2 mm thermal vias
editSym("U2", b => setProp(b, "Footprint", "Package_SO:SOIC-8-1EP_3.9x4.9mm_P1.27mm_EP2.41x3.3mm"));

// 3. smaller tactile switches
for (const r of ["SW1", "SW2"]) editSym(r, b => setProp(b, "Footprint", "Button_Switch_SMD:SW_Push_1P1T_NO_CK_KMR2"));

// 4. test points are not BOM items
for (const r of ["TP1", "TP2", "TP3", "TP4", "TP5", "TP6", "TP7"]) editSym(r, b => b.replace("(in_bom yes)", "(in_bom no)"));

fs.writeFileSync(f, t);
console.log("ok");
