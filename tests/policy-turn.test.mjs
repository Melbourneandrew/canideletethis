import assert from "node:assert/strict";
import test from "node:test";
import { registerActions } from "../src/actions.ts";
import {
  policyPrompt,
  requestedScope,
  selectComparison,
} from "../src/chat/policy-turn.ts";

const tools = new Map();
registerActions({ register: (tool) => tools.set(tool.name, tool) });
const compare = async (depth, pin = "") => {
  const args = { depth, pin };
  return { args, result: await tools.get("compare_policy").execute(args) };
};

test("a baseline call cannot overwrite a requested exception, in either order", async () => {
  const base = await compare(1);
  const pin = await compare(1, "auth-api v42");
  const question = "Pin auth-api v42 as well. What changes?";
  const scope = requestedScope(question, base.result);
  assert.deepEqual(scope, { depth: 1, pin: "auth-api v42" });
  assert.ok(policyPrompt(question, base.args).includes(JSON.stringify(scope)));
  for (const calls of [
    [base, pin],
    [pin, base],
  ]) {
    const selected = selectComparison(calls, scope);
    assert.equal(selected, pin);
    assert.match(
      selected.result.decision,
      /Keep legacy-sessions for auth-api v42/,
    );
    assert.deepEqual(selected.args, scope);
  }
});

test("an omitted or unknown pin cannot produce a baseline recommendation", async () => {
  const baseline = await compare(1);
  const denied = await compare(1, "auth-api v999");
  const calls = [denied, await compare(3, "auth-api v42"), baseline];
  for (const version of [42, 999]) {
    const scope = requestedScope(
      "Also pin auth-api v" + version,
      baseline.result,
    );
    assert.equal(selectComparison(calls, scope), undefined);
  }
});

test("a new window preserves the pin until explicitly cleared", async () => {
  const pinned = await compare(1, "auth-api v42");
  const prior = pinned.args;
  const baseline = await compare(1);
  const next = requestedScope("How about two prior deployments?", prior);
  assert.deepEqual(next, { depth: 2, pin: prior.pin });
  assert.equal(selectComparison([await compare(2)], next), undefined);
  const clear = requestedScope("Remove the pin.", prior);
  assert.equal(selectComparison([baseline, pinned], clear), baseline);
  assert.equal(requestedScope("What can I delete?").pin, undefined);
  assert.equal(requestedScope("Pin jobs-worker v17.").depth, 3);
});

test("literal scope works for other Workers and zero prior releases", async () => {
  assert.deepEqual(
    requestedScope("Keep zero previous releases, but pin billing v17."),
    { depth: 0, pin: "billing v17" },
  );
  assert.deepEqual(
    requestedScope(
      "Keep one previous deployment everywhere, but let me roll back auth-api to v42.",
    ),
    { depth: 1, pin: "auth-api v42" },
  );
  assert.deepEqual(
    requestedScope("Keep 2 prior versions and pin my_other-worker v125"),
    { depth: 2, pin: "my_other-worker v125" },
  );
  assert.equal(
    selectComparison(
      [await compare(3)],
      requestedScope("Keep 4 prior deployments."),
    ),
    undefined,
  );
});

test("later guidance updates only the constraint it changes", () => {
  const pinned = { depth: 1, pin: "auth-api v42" };
  assert.deepEqual(
    requestedScope(
      "Keep three prior deployments.\nActually, keep two prior deployments.",
      pinned,
    ),
    { depth: 2, pin: pinned.pin },
  );
  assert.deepEqual(
    requestedScope("Keep one prior deployment.\nAlso pin auth-api v42."),
    pinned,
  );
  assert.deepEqual(
    requestedScope("Pin billing v17.\nDon't pin billing v17.", pinned),
    { depth: 1, pin: "" },
  );
  assert.deepEqual(
    requestedScope("Remove the pin.\nPin auth-api v42 instead.", pinned),
    pinned,
  );
});
