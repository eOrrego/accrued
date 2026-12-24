// Mutation testing for the validators. Each mutant changes one rule of the
// on-chain code, and at least one test has to fail with it. A mutant that no
// test notices is a rule without a test.
//
//   node scripts/mutate.mjs              every mutant
//   node scripts/mutate.mjs listing.ak   the mutants of one file
//   node scripts/mutate.mjs --list       the mutants, without running them
//
// `equivalent-mutants.txt` lists the mutants that cannot change what the
// validators accept, one `<key> -- <reason>` per line. The run fails when a
// mutant survives and is not listed, when one times out, and when a listed
// mutant is gone or is now caught.

import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const FILES = [
  "lib/listing_types.ak",
  "lib/payslip_types.ak",
  "lib/protocol_settings.ak",
  "validators/listing.ak",
  "validators/payslip.ak",
];
const ALLOW_FILE = join(ROOT, "scripts", "equivalent-mutants.txt");
const TIMEOUT_MS = 180_000;
const THREADS_PER_WORKER = 2;
const WORKERS = Math.max(1, Math.min(6, Math.floor(availableParallelism() / THREADS_PER_WORKER)));

/** Operators with the replacements that make a rule looser, tighter or false. */
const OPERATORS = [
  [" >= ", [" > ", " < "]],
  [" <= ", [" < ", " > "]],
  [" > ", [" >= ", " <= "]],
  [" < ", [" <= ", " >= "]],
  [" == ", [" != "]],
  [" != ", [" == "]],
  [" && ", [" || "]],
  [" || ", [" && "]],
  [" + ", [" - "]],
  [" - ", [" + "]],
  [" * ", [" / "]],
  [" / ", [" * "]],
  [" !list", [" list"]],
  [" !params", [" params"]],
  ["math.max(", ["math.min("]],
  ["list.any(", ["list.all("]],
  ["list.all(", ["list.any("]],
];

/** The last line of the statement that starts at `from`, by bracket depth. */
function statementEnd(lines, from) {
  let depth = 0;
  for (let i = from; i < lines.length; i++) {
    for (const c of lines[i]) {
      if ("([{".includes(c)) depth++;
      if (")]}".includes(c)) depth--;
    }
    const open = /(&&|\|\||==|>=|<=|=|expect)$/.test(lines[i].trimEnd());
    const goesOn = /^\s*(=|&&|\|\||\|>)/.test(lines[i + 1] ?? "");
    if (depth <= 0 && !open && !goesOn) return i;
  }
  throw new Error(`no end for the statement at line ${from + 1}`);
}

function mutantsOf(file) {
  const source = readFileSync(join(ROOT, file), "utf8");
  // Comments are blanked, so line and column numbers stay the same.
  const lines = source.split("\n").map((l) => l.replace(/\/\/.*$/, ""));
  const original = source.split("\n");
  const found = [];
  const add = (line, last, text, kind) => {
    const mutated = [...original.slice(0, line), ...text, ...original.slice(last + 1)].join("\n");
    found.push({ file, line: line + 1, kind, code: lines[line].trim(), mutated });
  };

  let inImport = false;
  lines.forEach((line, i) => {
    const code = line.trim();
    if (/^use /.test(code)) inImport = !code.includes("}") && code.includes("{");
    else if (inImport && code.includes("}")) inImport = false;
    if (code === "" || inImport || /^(use|pub type|type)\b/.test(code)) return;

    // An `expect` that checks a condition, removed.
    if (/^expect\b/.test(code)) {
      const last = statementEnd(lines, i);
      const statement = lines.slice(i, last + 1).join(" ");
      if (!/[^=<>!]=[^=]/.test(statement.replace(/fn\s*\([^)]*\)/g, ""))) add(i, last, [], "drop expect");
    }

    // An entry of an `and { ... }` or the last expression of a block, set to
    // True.
    const next = lines.slice(i + 1).find((l) => l.trim() !== "")?.trim() ?? "";
    const condition = /( [=!]= | [<>]=? |\bpays_to\(|holds_only\(|is_authorized\()/.test(code);
    const balanced = [..."([{"].reduce((n, c) => n + code.split(c).length, 0) === [...")]}"].reduce((n, c) => n + code.split(c).length, 0);
    if (condition && balanced && !/^(expect|let|if|\})/.test(code)) {
      const indent = line.slice(0, line.length - line.trimStart().length);
      if (code.endsWith(",")) add(i, i, [`${indent}True,`], "entry to True");
      else if (next.startsWith("}")) add(i, i, [`${indent}True`], "result to True");
    }

    for (const [operator, replacements] of OPERATORS) {
      for (let at = line.indexOf(operator); at !== -1; at = line.indexOf(operator, at + 1)) {
        for (const replacement of replacements) {
          add(i, i, [line.slice(0, at) + replacement + line.slice(at + operator.length)], `${operator.trim()} to ${replacement.trim()} at ${at}`);
        }
      }
    }

    // Integer literals, one more and one less.
    for (const match of line.matchAll(/(?<![\w#".])\d[\d_]*(?![\w"])/g)) {
      const value = Number(match[0].replaceAll("_", ""));
      for (const other of [value + 1, value - 1]) {
        add(i, i, [line.slice(0, match.index) + other + line.slice(match.index + match[0].length)], `${match[0]} to ${other} at ${match.index}`);
      }
    }
    for (const [from, to] of [["True", "False"], ["False", "True"]]) {
      const at = line.search(new RegExp(`\\b${from}\\b`));
      if (at !== -1) add(i, i, [line.slice(0, at) + to + line.slice(at + from.length)], `${from} to ${to} at ${at}`);
    }
  });
  // The key names the code and not the line number, so edits elsewhere in the
  // file keep it.
  const seen = new Map();
  return found.map((m) => {
    const base = `${m.file} | ${m.code} | ${m.kind}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { ...m, key: n === 1 ? base : `${base} #${n}` };
  });
}

/**
 * Runs the tests in `dir`, with `samples` cases per property test: "caught",
 * "survived", "invalid" or "timeout".
 */
function runTests(dir, samples) {
  return new Promise((done) => {
    const child = spawn("aiken", ["check", "--seed", "42", "--max-success", String(samples)], {
      cwd: dir,
      env: { ...process.env, RAYON_NUM_THREADS: String(THREADS_PER_WORKER) },
    });
    let output = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, TIMEOUT_MS);
    child.on("close", (code) => {
      clearTimeout(timer);
      if (timedOut) return done("timeout");
      if (code === 0) return done("survived");
      done(/"status": "fail"/.test(output) ? "caught" : "invalid");
    });
  });
}

const args = process.argv.slice(2);
const only = args.find((a) => !a.startsWith("--"));
const mutants = FILES.filter((f) => !only || f.endsWith(only)).flatMap(mutantsOf);
if (args.includes("--list")) {
  for (const m of mutants) console.log(`${m.file}:${m.line} ${m.kind}: ${m.code}`);
  console.log(`${mutants.length} mutants`);
  process.exit(0);
}

const allowed = new Map(
  (existsSync(ALLOW_FILE) ? readFileSync(ALLOW_FILE, "utf8") : "")
    .split("\n")
    .filter((l) => l.trim() !== "" && !l.startsWith("#"))
    .map((l) => {
      const at = l.lastIndexOf(" -- ");
      if (at === -1) throw new Error(`the line "${l}" of equivalent-mutants.txt has no reason`);
      return [l.slice(0, at), l.slice(at + 4)];
    }),
);

const work = mkdtempSync(join(tmpdir(), "accrued-mutants-"));
const results = [];
try {
  const queue = [...mutants];
  await Promise.all(
    Array.from({ length: WORKERS }, async (_, w) => {
      const dir = join(work, String(w));
      for (const entry of ["aiken.toml", "aiken.lock", "lib", "validators", "build"]) {
        cpSync(join(ROOT, entry), join(dir, entry), { recursive: true });
      }
      // The unchanged code has to pass, or every mutant would look caught.
      if ((await runTests(dir, 100)) !== "survived") throw new Error("the tests fail without a mutant");
      for (let m = queue.shift(); m; m = queue.shift()) {
        const path = join(dir, m.file);
        const source = readFileSync(join(ROOT, m.file), "utf8");
        writeFileSync(path, m.mutated);
        // Few samples catch most mutants. Only a survivor gets the full run.
        let verdict = await runTests(dir, 5);
        if (verdict === "survived") verdict = await runTests(dir, 100);
        results.push({ ...m, verdict });
        writeFileSync(path, source);
        if (results.length % 25 === 0) console.log(`${results.length}/${mutants.length}`);
      }
    }),
  );
} finally {
  rmSync(work, { recursive: true, force: true });
}

const of = (verdict) => results.filter((r) => r.verdict === verdict);
const survived = of("survived").filter((r) => !allowed.has(r.key));
const survivedKeys = new Set(of("survived").map((r) => r.key));
const keys = new Set(mutants.map((m) => m.key));
const stale = [...allowed.keys()].filter((k) => (keys.has(k) || !only) && !survivedKeys.has(k));
for (const r of survived) console.log(`SURVIVED ${r.file}:${r.line}\n  ${r.key}`);
for (const r of of("timeout")) console.log(`TIMEOUT ${r.file}:${r.line}\n  ${r.key}`);
for (const k of stale) console.log(`STALE ${k}`);
console.log(
  `${results.length} mutants: ${of("caught").length} caught, ${of("survived").length} survived ` +
    `(${of("survived").length - survived.length} equivalent), ${of("timeout").length} timed out, ` +
    `${of("invalid").length} do not compile`,
);
process.exit(survived.length + of("timeout").length + stale.length > 0 ? 1 : 0);
