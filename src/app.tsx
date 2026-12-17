import { setSnapshot } from "./session.ts";
import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { List } from "./list.tsx";

import { demo, review, compare, Snapshot, type Inventory } from "./domain.ts";
import { Schema } from "effect";

const live = /^\/private(?:\/|$)/.test(location.pathname);

type Rule = { depth: number; pin: string };
const initial = { depth: 3, pin: "" };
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
      if (compare(data, rule.depth, rule.pin).ok) apply(rule);
    };
    window.addEventListener("apply-policy", receive);
    return () => window.removeEventListener("apply-policy", receive);
  }, [data]);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("policy", { detail: rule }));
  }, [rule]);
  const rows = review(data, rule.depth, rule.pin),
    before = review(data, prior.depth, prior.pin);
  return (
    <>
      <h1>Resource Review</h1>
      <p title={live ? undefined : "Synthetic inventory for the public site"}>
        {rows.length} resources ·{" "}
        {new Set(data.releases.map((v) => v.worker)).size} Workers
        {live &&
          " · Snapshot " +
            new Date(data.asOf).toLocaleString(undefined, {
              dateStyle: "medium",
              timeStyle: "short",
            })}
      </p>
      {data.gaps.length > 0 && (
        <p role="alert">
          Coverage incomplete. No candidates. Missing history for{" "}
          {data.gaps.join(", ")}.
        </p>
      )}
      {(rule.depth !== initial.depth || rule.pin) && (
        <div className="preview">
          <span>
            Preview ·{" "}
            {rule.depth === 0
              ? "Current only"
              : rule.depth +
                (rule.depth === 1 ? " prior deployment" : " prior deployments")}
            {rule.pin && " + " + rule.pin}
          </span>
          <button onClick={() => set([initial, initial])}>Reset</button>
        </div>
      )}
      <List data={data} rule={rule} before={before} rows={rows} apply={apply} />
    </>
  );
}
const root = createRoot(document.querySelector("#root")!);
function mount(data: Inventory) {
  setSnapshot(data);
  root.render(<Console data={data} />);
  import("./receipt.tsx").then((m) => m.mount(data));
  const script = document.createElement("script");
  script.type = "module";
  script.src = "/site.js";
  document.body.append(script);
}
if (live) {
  fetch("/private/snapshot", { cache: "no-store", redirect: "error" })
    .then((r) => {
      if (!r.ok) throw Error();
      return r.json();
    })
    .then(Schema.decodeUnknownSync(Snapshot))
    .then(mount)
    .catch(() => {
      document.querySelector("#assistant")?.remove();
      root.render(
        <p>
          Private inventory unavailable. Check Access and snapshot
          configuration.
        </p>,
      );
    });
} else mount(demo);
