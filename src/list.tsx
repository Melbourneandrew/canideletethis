import React, { useState } from "react";
import {
  Box,
  Database,
  Layers3,
  Search,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { review, Verdict, type Inventory } from "./domain.ts";
type Row = ReturnType<typeof review>[number];
const icons = { KV: Layers3, R2: Box, D1: Database };
function Trail({ row, data }: { row: Row; data: Inventory }) {
  const workers = new Set(row.hits.map((h) => h.target.split(" v")[0]));
  if (!workers.size)
    return (
      <div className="trail">
        {data.gaps.length
          ? "Incomplete deployment history. Resolve the missing checks first."
          : "No binding in the inspected versions. Check Pages, direct API clients, older deployments, data retention and backups before removal."}
      </div>
    );
  return (
    <div className="trail">
      {[...workers].map((w) => {
        const versions = data.releases
          .filter((v) => v.worker === w)
          .sort((a, b) => b.depth - a.depth);
        return (
          <div key={w}>
            <div className="trailhead">
              <strong>{w}</strong>
              <span>Deployment History</span>
            </div>
            <div className="track">
              {versions.map((v) => {
                const name = w + " v" + v.version,
                  linked = row.hits.some((h) => h.target === name),
                  versionLabel = "v" + v.version;
                return (
                  <div key={name + v.depth} className={linked ? "linked" : ""}>
                    <span>{versionLabel}</span>
                    <i />
                    <small>
                      {linked ? "Bound" : "Unbound"}
                      {v.depth === 0 ? " · live" : ""}
                    </small>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      <div className="reason">
        {row.hits.some((h) => !h.depth) ? (
          "An active deployment references this resource."
        ) : (
          <>
            Deleting <code>{row.name}</code> would block rollback to{" "}
            <strong>
              {[...new Set(row.hits.map((h) => h.target))].join(", ")}
            </strong>
            .
          </>
        )}
      </div>
    </div>
  );
}
export function List({ data, rows }: { data: Inventory; rows: Row[] }) {
  const [term, search] = useState("");
  const candidates = rows.filter((r) =>
    r.name.toLowerCase().includes(term.toLowerCase()),
  );
  candidates.sort(
    (a, b) =>
      Number(a.verdict === Verdict.Current) -
        Number(b.verdict === Verdict.Current) ||
      Number(!a.hits.length) - Number(!b.hits.length) ||
      Number(b.hits.some((h) => h.depth === 3)) -
        Number(a.hits.some((h) => h.depth === 3)) ||
      a.kind.localeCompare(b.kind) ||
      a.name.localeCompare(b.name),
  );
  const [id, pick] = useState<string | null>(null);
  const current = id ?? candidates[0]?.name;
  return (
    <>
      <div className="search">
        <label>
          <Search size={15} />
          <input
            type="search"
            aria-label="Search resources"
            placeholder="Search resources"
            value={term}
            onChange={(e) => {
              search(e.target.value);
              pick(null);
            }}
          />
        </label>
      </div>
      <div className="list">
        <div className="row head">
          <b>Resource</b>
          <b>Latest Binding</b>
          <b>Decision</b>
        </div>
        {candidates.map((r) => {
          const Icon = icons[r.kind],
            open = current === r.name,
            Toggle = open ? ChevronDown : ChevronRight;
          return (
            <React.Fragment key={r.kind + r.name}>
              <button
                className="row"
                aria-expanded={open}
                onClick={() => pick(open ? "" : r.name)}
              >
                <span>
                  <Toggle size={14} />
                  <Icon size={17} />
                  <code>{r.name}</code>
                  <small>{r.kind}</small>
                </span>
                <code>{r.hits[0]?.target ?? "—"}</code>
                <span className={"state " + r.verdict}>{r.verdict}</span>
              </button>
              {open && <Trail data={data} row={r} />}
            </React.Fragment>
          );
        })}
        {!candidates.length && <p>No resources match your search.</p>}
      </div>
    </>
  );
}
