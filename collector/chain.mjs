// Hash chain for data/forecast-log.jsonl (tamper evidence).
//
// Records written by engine 0.1.1 and later carry two extra fields, last in the record:
//   prev_hash  sha256 (hex) of the previous line of the file, exactly as written
//              (without its newline)
//   hash       sha256 (hex) of this record's JSON without the "hash" field
// Older records have no hash fields and are left untouched. The chain starts at
// the first hashed record; every record after it must be hashed and linked.
// This shows edits, deletions and insertions after the fact, as long as a later
// copy of the file (for example the git history) can be compared. It cannot by
// itself prove when a record was made: that comes from the commit history.

import { createHash } from "node:crypto";

export const sha256 = (s) => createHash("sha256").update(s, "utf8").digest("hex");

// Returns the line to append (no trailing newline).
export function chainLine(record, prevLine) {
  const { prev_hash, hash, ...rest } = record;
  const withPrev = { ...rest, prev_hash: prevLine == null ? null : sha256(prevLine) };
  return JSON.stringify({ ...withPrev, hash: sha256(JSON.stringify(withPrev)) });
}

// Checks the chain in the file's text. Returns { ok, unhashed, hashed, errors }.
export function verifyLines(text) {
  const lines = text.split("\n").filter((l) => l.length);
  const errors = [];
  let started = false;
  let unhashed = 0;
  let hashed = 0;
  lines.forEach((line, i) => {
    let rec;
    try { rec = JSON.parse(line); } catch { errors.push(`line ${i + 1}: not valid JSON`); return; }
    const has = "hash" in rec || "prev_hash" in rec;
    if (!has) {
      if (started) errors.push(`line ${i + 1}: record without hash after the chain started`);
      else unhashed++;
      return;
    }
    started = true;
    hashed++;
    const { hash, ...rest } = rec;
    const keys = Object.keys(rec);
    if (keys.at(-1) !== "hash" || keys.at(-2) !== "prev_hash") errors.push(`line ${i + 1}: prev_hash and hash must be the last fields`);
    const wantPrev = i === 0 ? null : sha256(lines[i - 1]);
    if (rec.prev_hash !== wantPrev) errors.push(`line ${i + 1}: prev_hash does not match line ${i}`);
    if (hash !== sha256(JSON.stringify(rest))) errors.push(`line ${i + 1}: hash does not match the record`);
    if (line !== JSON.stringify(rec)) errors.push(`line ${i + 1}: line is not in canonical form`);
  });
  return { ok: errors.length === 0, unhashed, hashed, errors };
}
