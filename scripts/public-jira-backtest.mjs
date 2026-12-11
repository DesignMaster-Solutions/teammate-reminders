// Backtest on real issues: Apache's public Jira (read-only REST). For every open, assigned issue, a reminder
// "to the assignee" is simulated every Monday 09:00 UTC of the last year, due 1, 7 and 30 days later.
// It counts how often the owner changed before the reminder went out (a reminder that froze the name at
// creation would reach the wrong person; Teammate Reminders resolves the role at send time) and how often the
// issue was already resolved (what "Skip if the issue is already done" saves).
// Usage: node scripts/public-jira-backtest.mjs [PROJECT ...]   -> docs/public-jira-backtest.json
import { writeFileSync } from 'node:fs';
import { simulate } from './drift.mjs';

const BASE = 'https://issues.apache.org/jira/rest/api/2/search';
const projects = process.argv.slice(2).length ? process.argv.slice(2) : ['KAFKA', 'CASSANDRA', 'SOLR', 'HIVE', 'SPARK'];
const HORIZONS = [1, 7, 30];

async function fetchProject(project) {
  const out = [];
  for (let startAt = 0; ; startAt += 100) {
    const jql = `project = ${project} AND created >= -730d ORDER BY key DESC`;
    const url = `${BASE}?jql=${encodeURIComponent(jql)}&startAt=${startAt}&maxResults=100&expand=changelog`
      + '&fields=created,assignee,resolutiondate';
    let res;
    for (let t = 0; t < 3; t++) { // the public instance answers 500 under load now and then
      res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (res.ok) break;
      await new Promise((r) => setTimeout(r, 5000));
    }
    if (!res.ok) throw new Error(`${project} ${res.status}`);
    const page = await res.json();
    out.push(...page.issues);
    if (startAt + 100 >= page.total || startAt >= 400) return out; // shortcut: newest 500 per project
  }
}

const now = Date.now();
const mondays = [];
for (let t = new Date(now - 365 * 86_400_000); t.getTime() < now - 30 * 86_400_000; t = new Date(t.getTime() + 86_400_000)) {
  if (t.getUTCDay() === 1) mondays.push(new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), 9)));
}
const rows = [];
let issueCount = 0;
for (const p of projects) {
  const issues = await fetchProject(p);
  issueCount += issues.length;
  for (const i of issues) for (const m of mondays) for (const d of HORIZONS) {
    const r = simulate(i, m, d);
    if (r) rows.push({ project: p, ...r });
  }
  console.error(`${p}: ${issues.length} issues`);
}
const byHorizon = Object.fromEntries(HORIZONS.map((d) => {
  const rs = rows.filter((r) => r.days === d);
  const wrong = rs.filter((r) => r.fixedNameWrong).length;
  const done = rs.filter((r) => r.doneBeforeDue).length;
  return [`${d}d`, { reminders: rs.length, issues: new Set(rs.map((r) => r.key)).size,
    ownerChanged: wrong, ownerChangedRate: +(wrong / rs.length).toFixed(3),
    resolvedBeforeDue: done, resolvedBeforeDueRate: +(done / rs.length).toFixed(3) }];
}));
const summary = { generatedAt: new Date().toISOString(), projects, issuesRead: issueCount, mondays: mondays.length, byHorizon };
writeFileSync(new URL('../docs/public-jira-backtest.json', import.meta.url),
  JSON.stringify({ summary, changed: rows.filter((r) => r.fixedNameWrong) }, null, 1));
console.log(JSON.stringify(summary, null, 1));
