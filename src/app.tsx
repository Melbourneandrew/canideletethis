import { setSnapshot } from "./session.ts";
import React from "react";
import { createRoot } from "react-dom/client";
import { List } from "./list.tsx";

import { demo, review, Snapshot, type Inventory } from "./domain.ts";
import { Schema } from "effect";

const live = /^\/private(?:\/|$)/.test(location.pathname);

function Console({ data }: { data: Inventory }) {
  const rows = review(data);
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
          Coverage incomplete. No deletion recommendations. Missing history for{" "}
          {data.gaps.join(", ")}.
        </p>
      )}
      <List data={data} rows={rows} />
    </>
  );
}
const root = createRoot(document.querySelector("#root")!);
function mount(data: Inventory) {
  setSnapshot(data);
  root.render(<Console data={data} />);
  import("./receipt.tsx").then((m) => m.mount(data));
  import("./chat/site.js").catch(() => {
    const status = document.querySelector("#status");
    if (status)
      status.textContent = "Chat couldn’t load. Reload the page to try again.";
  });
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
