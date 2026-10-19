// Compare the connectivity of two KiCad netlists by pin groups, ignoring net names
// (power symbols rename nets, e.g. /3V3 -> +3V3). Exit code 1 on any difference.
// Usage: node net_compare.js <reference.net> <new.net>
const fs = require("fs");

function groups(file) {
  const res = new Map(); // sorted pin list -> net name
  for (const n of fs.readFileSync(file, "utf8").split("(net (code").slice(1)) {
    const name = n.match(/\(name "([^"]*)"/)[1];
    const pins = [...n.matchAll(/\(node \(ref "([^"]+)"\) \(pin "([^"]+)"/g)].map(m => m[1] + "." + m[2]).sort();
    res.set(pins.join(" "), name);
  }
  return res;
}
const [a, b] = process.argv.slice(2).map(groups);
let bad = 0;
for (const [pins, name] of a) if (!b.has(pins)) { console.log("only in reference:", name, "=", pins); bad++; }
for (const [pins, name] of b) if (!a.has(pins)) { console.log("only in new:      ", name, "=", pins); bad++; }
const renamed = [...a].filter(([p, n]) => b.has(p) && b.get(p) !== n).map(([p, n]) => `${n} -> ${b.get(p)}`);
console.log(bad ? `${bad} differing groups` : `connectivity identical (${a.size} nets)`);
if (renamed.length) console.log("renamed:", renamed.join(", "));
process.exit(bad ? 1 : 0);
