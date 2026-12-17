import { Verdict, type review } from "./domain.ts";

export type Row = ReturnType<typeof review>[number];

// Keep the agent's evidence vocabulary stable. "Delete" is a recommendation
// in the review, never a mutation or a claim that all consumers were checked.
export const decisionLabel = (verdict: Row["verdict"]) =>
  verdict === Verdict.Candidate ? "Delete" : verdict;

const priority = {
  [Verdict.Candidate]: 0,
  [Verdict.Check]: 1,
  [Verdict.Hold]: 2,
  [Verdict.Current]: 3,
};

export function decisionOrder(a: Row, b: Row) {
  return (
    priority[a.verdict] - priority[b.verdict] ||
    a.kind.localeCompare(b.kind) ||
    a.name.localeCompare(b.name)
  );
}

// Deployment history arrives grouped by Worker. A live binding on the
// second Worker takes precedence over the first Worker's earlier version.
export function latestBinding(hits: Row["hits"]) {
  let latest: Row["hits"][number] | undefined;
  for (const hit of hits) {
    if (!latest || hit.depth < latest.depth) latest = hit;
    if (latest.depth === 0) break;
  }
  return latest?.target;
}

export function deletionSummary(names: string[]) {
  return names.length
    ? "No Worker bindings found for " +
        new Intl.ListFormat("en").format(names) +
        ". Check other clients, backups and retention before deleting."
    : "No resources are marked for deletion.";
}

export function decisionHint(row: Row) {
  switch (row.verdict) {
    case Verdict.Candidate:
      return "No Worker binding found in the versions checked. Verify other clients, backups and retention before deleting.";
    case Verdict.Hold: {
      const release = latestBinding(row.hits.filter((hit) => hit.protected));
      return `No live binding. Rollback to ${release ?? "a protected version"} still needs this resource.`;
    }
    case Verdict.Current:
      return `${latestBinding(row.hits) ?? "A deployed Worker"} has a live binding to this resource. Traffic is unknown.`;
    case Verdict.Check:
      return row.hits.length
        ? "An older version still references this resource. Check which rollbacks you need."
        : "Deployment history is incomplete. Check the missing versions before deciding.";
  }
}
