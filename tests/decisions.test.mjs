import test from "node:test";
import assert from "node:assert/strict";
import { demo, review, Verdict } from "../src/domain.ts";
import {
  decisionLabel,
  decisionOrder,
  latestBinding,
  decisionHint,
  deletionSummary,
} from "../src/decisions.ts";

test("the binding column agrees with the tooltip when a different Worker is live", () => {
  const [row] = review({
    ...demo,
    resources: [{ id: "db", name: "app", kind: "D1" }],
    releases: [
      { worker: "sync", version: 81, depth: 2, refs: ["db"] },
      { worker: "api", version: 7, depth: 0, refs: ["db"] },
    ],
  });
  assert.equal(latestBinding(row.hits), "api v7");
  assert.match(decisionHint(row), /^api v7 has a live binding/);
});

test("Delete comes first without hiding bound resources or changing tool verdicts", () => {
  const rows = review(demo).reverse().sort(decisionOrder);
  assert.deepEqual(
    rows.slice(0, 4).map((r) => [r.name, decisionLabel(r.verdict)]),
    [
      ["staging-import", "Delete"],
      ["preview-exports", "Delete"],
      ["legacy-sessions", "Keep"],
      ["invoice-archive", "Keep"],
    ],
  );
  assert.equal(rows[0].verdict, "Candidate");
  assert.match(decisionHint(rows[0]), /other clients, backups and retention/);
  assert.equal(rows.length, demo.resources.length);
  assert.ok(rows.slice(4).every((r) => decisionLabel(r.verdict) === "In use"));
});

test("the tooltip cites a real live binding or a specific protected rollback", () => {
  const rows = review(demo);
  const rollback = rows.find((r) => r.name === "legacy-sessions");
  const live = rows.find((r) => r.name === "edge-flags");
  assert.match(decisionHint(rollback), /No live binding.*auth-api v42/);
  assert.match(
    decisionHint({ ...live, hits: [...live.hits].reverse() }),
    /auth-api v45 has a live binding/,
  );
  assert.match(decisionHint(live), /Traffic is unknown/);
});

test("coverage gaps and lost rollbacks never get a Delete label", () => {
  const incomplete = review({ ...demo, gaps: ["incomplete"] }).sort(
    decisionOrder,
  );
  assert.ok(incomplete.every((r) => decisionLabel(r.verdict) !== "Delete"));
  assert.equal(incomplete[0].verdict, Verdict.Check);
  assert.match(decisionHint(incomplete[0]), /history is incomplete/);
  const historical = review(demo, 1).find((r) => r.name === "legacy-sessions");
  assert.equal(decisionLabel(historical.verdict), "Review");
  assert.match(decisionHint(historical), /older version/);
  assert.equal(deletionSummary([]), "No resources are marked for deletion.");
  assert.match(deletionSummary(["one", "two"]), /one and two.*before deleting/);
});
