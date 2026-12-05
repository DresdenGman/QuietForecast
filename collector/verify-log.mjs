// Checks the hash chain in data/forecast-log.jsonl (see collector/chain.mjs).
// Usage: node collector/verify-log.mjs [path]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { verifyLines } from "./chain.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const file = process.argv[2] || join(ROOT, "data", "forecast-log.jsonl");
const r = verifyLines(readFileSync(file, "utf8"));
console.log(`${r.unhashed} record(s) before the chain (not covered), ${r.hashed} hashed record(s).`);
for (const e of r.errors) console.log(`  ${e}`);
console.log(r.ok ? "Chain OK." : "Chain BROKEN.");
process.exit(r.ok ? 0 : 1);
