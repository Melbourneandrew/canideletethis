import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { List } from "./list.tsx";
import { Download, History, Undo2 } from "lucide-react";
import {
  demo,
  review,
  compare,
  Snapshot,
  Verdict,
  type Inventory,
} from "./domain.ts";
import { Schema } from "effect";

const live = location.pathname === "/private/review";
type Row = ReturnType<typeof review>[number];
type Rule = { depth: number; pin: string };
const initial = { depth: 3, pin: "" };
function save(data: Inventory, rule: Rule, rows: Row[]) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify(
          {
            date: data.asOf,
            assessment: compare(data, rule.depth, rule.pin),
            evidence: rows,
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    ),
  );
  link.download = "retirement-review.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
function Console({ data }: { data: Inventory }) {
  const [states, set] = useState([initial, initial]);
  const [prior, rule] = states;
  function apply(r: Rule) {
    set(([old, current]) =>
      current.depth === r.depth && current.pin === r.pin
        ? [old, current]
        : [current, r],
    );
  }
  useEffect(() => {
    const receive = (event: Event) => {
      const rule = (event as CustomEvent<Rule>).detail;
      if (!live && compare(data, rule.depth, rule.pin).ok) apply(rule);
    };
    window.addEventListener("apply-policy", receive);
    return () => window.removeEventListener("apply-policy", receive);
  }, [data]);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("policy", { detail: rule }));
  }, [rule]);
  const rows = review(data, rule.depth, rule.pin),
    before = review(data, prior.depth, prior.pin);
  const choices = [
    ...new Set(
      data.releases
        .filter((v) => v.depth)
        .map((v) => v.worker + " v" + v.version),
    ),
  ];
  return (
    <>
      <div className="heading">
        <h1>Resource Review</h1>
        <button onClick={() => save(data, rule, rows)}>
          <Download size={15} /> Export
        </button>
      </div>
      <p>
        {rows.length} resources ·{" "}
        {new Set(data.releases.map((v) => v.worker)).size} Workers ·{" "}
        {live
          ? "Snapshot " +
            new Date(data.asOf).toLocaleString(undefined, {
              dateStyle: "medium",
              timeStyle: "short",
            })
          : "Example account"}
      </p>
      {data.gaps.length > 0 && (
        <p role="alert">
          Coverage incomplete. No candidates. Missing history for{" "}
          {data.gaps.join(", ")}.
        </p>
      )}
      <div className="policy">
        <History size={17} />
        <strong>Protect</strong>
        <select
          aria-label="Rollback policy"
          value={rule.depth}
          onChange={(e) => apply({ ...rule, depth: +e.target.value })}
        >
          {[3, 2, 1, 0].map((n) => (
            <option key={n} value={n}>
              {n
                ? "" + n + " prior deployment" + (n === 1 ? "" : "s")
                : "Current only"}
            </option>
          ))}
        </select>
        <span>+</span>
        <select
          aria-label="Pinned version"
          value={rule.pin}
          onChange={(e) => apply({ ...rule, pin: e.target.value })}
        >
          <option value="">Pin a version</option>
          {choices.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <button
          title="Reset policy"
          aria-label="Reset policy"
          onClick={() => set([initial, initial])}
        >
          <Undo2 size={15} />
        </button>
      </div>
      <List
        showAll={live}
        data={data}
        rule={rule}
        before={before}
        rows={rows}
        apply={apply}
      />
      <p className="note">
        <strong>
          {rows.filter((r) => r.verdict === Verdict.Candidate).length}{" "}
          candidates for review.
        </strong>{" "}
        Check older deployments, direct clients and retention requirements
        before deleting anything.
      </p>
    </>
  );
}
const root = createRoot(document.querySelector("#root")!);
if (live) {
  document.querySelector("#assistant")?.remove();
  fetch("/private/snapshot")
    .then((r) => r.json())
    .then(Schema.decodeUnknownSync(Snapshot))
    .then((data) => root.render(<Console data={data} />))
    .catch(() =>
      root.render(
        <p>
          Private inventory unavailable. Check Access and snapshot
          configuration.
        </p>,
      ),
    );
} else {
  import("./receipt.tsx").then((m) => m.mount());
  root.render(<Console data={demo} />);
  const script = document.createElement("script");
  script.type = "module";
  script.src = "/site.js";
  document.body.append(script);
}
