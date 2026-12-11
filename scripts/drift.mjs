// Pure replay used by the public Jira backtest: who owns the issue, and is it done, at a given moment.
// The timeline is rebuilt from the changelog, walking back from the current value.

// Value of `field` at time t, given its current value and the changelog histories.
export function valueAt(current, histories, field, t, pick = (it) => it.to) {
  let v = current;
  const changes = histories
    .flatMap((h) => h.items.filter((it) => it.field === field).map((it) => ({ at: new Date(h.created), it })))
    .sort((a, b) => b.at - a.at); // newest first
  for (const c of changes) {
    if (c.at <= t) break;
    v = c.it.from; // undo a change that happened after t
  }
  return v;
}

// One simulated reminder "to the assignee", set at `setAt`, due `days` later.
// fixedNameWrong: a reminder that froze the name at creation would reach someone who no longer owns the issue.
// doneBeforeDue: "skip if the issue is already done" would have saved a pointless reminder.
export function simulate(issue, setAt, days) {
  const f = issue.fields;
  const h = issue.changelog?.histories ?? [];
  if (new Date(f.created) > setAt) return null;
  const owner = (t) => valueAt(f.assignee?.name ?? null, h, 'assignee', t);
  const resolved = (t) => valueAt(f.resolutiondate ? 'x' : null, h, 'resolution', t) != null;
  if (resolved(setAt)) return null; // nobody sets a follow-up on a closed issue
  const atSet = owner(setAt);
  if (!atSet) return null; // "assignee" means nothing on an unassigned issue
  const due = new Date(setAt.getTime() + days * 86_400_000);
  const atDue = owner(due);
  return { key: issue.key, setAt: setAt.toISOString(), days, atSet, atDue,
    fixedNameWrong: atDue !== atSet, doneBeforeDue: resolved(due) };
}
