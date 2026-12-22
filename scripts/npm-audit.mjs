#!/usr/bin/env node
// npm audit (production, moderate or worse) with a short, reasoned allowlist.
// Each entry says why the advisory cannot reach this app and until when it
// holds; after that date it fails again, so it gets looked at.
// Usage: node scripts/npm-audit.mjs [directory]
import { execFileSync } from 'node:child_process';

const ALLOWED = {
  // cron-parser ≤5.10.0, pulled by bull 4 (no release with a fixed version):
  // the DoS needs an attacker-chosen cron expression, and this app never
  // creates repeatable jobs, so no expression is ever parsed.
  'GHSA-r9w7-75q6-r884': '2027-03-31',
};
const SEVERITY = { info: 0, low: 1, moderate: 2, high: 3, critical: 4 };

const cwd = process.argv[2] ?? '.';
let raw;
try {
  raw = execFileSync('npm', ['audit', '--omit=dev', '--json'], { cwd, encoding: 'utf8' });
} catch (error) {
  // npm audit exits 1 when it finds anything; the JSON is still on stdout.
  raw = error.stdout;
}
const report = JSON.parse(raw);
const today = new Date().toISOString().slice(0, 10);
const blocking = [];
const ignored = [];

for (const [name, vuln] of Object.entries(report.vulnerabilities ?? {})) {
  if (SEVERITY[vuln.severity] < SEVERITY.moderate) continue;
  // Advisories of this package itself (strings are packages it depends on).
  const advisories = vuln.via.filter((v) => typeof v === 'object');
  const ids = advisories.map((v) => v.url?.split('/').pop());
  const viaPackages = vuln.via.filter((v) => typeof v === 'string');
  const own = ids.filter((id) => !(ALLOWED[id] && ALLOWED[id] >= today));
  if (advisories.length && own.length === 0) {
    ignored.push(`${name}: ${ids.join(', ')}`);
  } else if (advisories.length || viaPackages.some((p) => !isOnlyAllowed(p))) {
    blocking.push(`${name} (${vuln.severity}): ${own.join(', ') || `via ${viaPackages.join(', ')}`}`);
  } else {
    ignored.push(`${name}: via ${viaPackages.join(', ')}`);
  }
}

function isOnlyAllowed(pkg, seen = new Set()) {
  const vuln = report.vulnerabilities?.[pkg];
  if (!vuln || seen.has(pkg)) return true;
  seen.add(pkg);
  return vuln.via.every((v) =>
    typeof v === 'string'
      ? isOnlyAllowed(v, seen)
      : ALLOWED[v.url?.split('/').pop()] >= today,
  );
}

for (const line of ignored) console.log(`allowed: ${line}`);
if (blocking.length) {
  console.error(`npm audit (${cwd}) found:\n  ${blocking.join('\n  ')}`);
  process.exit(1);
}
console.log(`npm audit (${cwd}): nothing moderate or worse outside the allowlist`);
