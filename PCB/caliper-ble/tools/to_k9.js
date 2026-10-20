// Downgrade KiCad-10-style schematic tokens written by the MCP server to KiCad 9 syntax.
// Usage: node to_k9.js in.kicad_sch out.kicad_sch
const fs = require("fs");
const [src, dst] = process.argv.slice(2);
let lines = fs.readFileSync(src, "utf8").split(/\r?\n/);
const pendingHide = new Set();
let inEffects = false;

// drop tokens unknown to KiCad 9
const drop = /^\s*\((show_name no|do_not_autoplace no|in_pos_files yes|in_pos_files no|body_style 1|duplicate_pin_numbers_are_jumpers no)\)\s*$/;
lines = lines.filter(l => !drop.test(l));

// move property-level "(hide yes)" into the property's (effects ...) block
const out = [];
for (let i = 0; i < lines.length; i++) {
  const l = lines[i];
  const m = l.match(/^(\s*)\(hide yes\)\s*$/);
  if (m) {
    // find the enclosing (property ...) by indentation: property line has indent = m[1] minus one tab
    const propIndent = m[1].slice(0, -1);
    let j = out.length - 1;
    while (j >= 0 && !out[j].startsWith(propIndent + "(")) j--;
    if (j >= 0 && /^\s*\(property /.test(out[j])) {
      // defer: remember to insert inside effects of this property
      pendingHide.add(j);
      continue;
    }
  }
  out.push(l);
}
function finish() {
  const res = [];
  let hideFor = null, propIndent = null;
  for (let i = 0; i < out.length; i++) {
    const l = out[i];
    if (pendingHide.has(i)) { hideFor = true; propIndent = l.match(/^(\s*)/)[1]; }
    // effects block of a pending property closes at indent propIndent+"\t" + ")"
    if (hideFor && inEffects && l === propIndent + "\t)") {
      res.push(propIndent + "\t\t(hide yes)");
      inEffects = false; hideFor = null;
    }
    if (hideFor && l === propIndent + "\t(effects") inEffects = true;
    res.push(l);
  }
  return res;
}
fs.writeFileSync(dst, finish().join("\n"));
