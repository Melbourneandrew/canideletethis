import React, { useEffect, useId, useState } from "react";
import {
  Box,
  Database,
  Layers3,
  Search,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import type { Inventory } from "./domain.ts";
import {
  decisionHint,
  decisionLabel,
  decisionOrder,
  latestBinding,
  type Row,
} from "./decisions.ts";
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
  const query = term.trim().toLowerCase();
  const visible = rows
    .filter((r) => r.name.toLowerCase().includes(query))
    .sort(decisionOrder);
  const [id, pick] = useState<string | null>(null);
  const prefix = useId();
  const [tip, setTip] = useState<{ id: string; below: boolean } | null>(null);
  function showTip(id: string, target: HTMLElement) {
    // Leave room for the app header when the list has been scrolled.
    setTip({ id, below: target.getBoundingClientRect().top < 164 });
  }
  useEffect(() => {
    if (!tip) return;
    const close = () => setTip(null);
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", dismiss);
    document.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("keydown", dismiss);
      document.removeEventListener("scroll", close, true);
    };
  }, [tip]);
  return (
    <>
      <div className="search">
        <label>
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            name="resource"
            autoComplete="off"
            spellCheck={false}
            aria-label="Search resources"
            placeholder="Search resources"
            value={term}
            onChange={(e) => {
              search(e.target.value);
              pick(null);
              setTip(null);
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
        {visible.map((r, index) => {
          const key = r.kind + ":" + r.name;
          const hintId = prefix + "-decision-" + index;
          const Icon = icons[r.kind],
            open = id === key,
            Toggle = open ? ChevronDown : ChevronRight;
          return (
            <React.Fragment key={key}>
              <div
                className="resource"
                onPointerLeave={() => {
                  if (tip?.id === key) setTip(null);
                }}
              >
                <button
                  className="row"
                  aria-expanded={open}
                  aria-describedby={hintId}
                  onFocus={(event) => {
                    if (event.currentTarget.matches(":focus-visible"))
                      showTip(key, event.currentTarget);
                  }}
                  onBlur={() => setTip(null)}
                  onClick={() => {
                    setTip(null);
                    pick(open ? null : key);
                  }}
                >
                  <span>
                    <Toggle size={14} aria-hidden="true" />
                    <Icon size={17} aria-hidden="true" />
                    <code>{r.name}</code>
                    <small>{r.kind}</small>
                  </span>
                  <code>{latestBinding(r.hits) ?? "—"}</code>
                  <span
                    className="state"
                    data-decision={decisionLabel(r.verdict)}
                    onPointerEnter={(event) => {
                      if (event.pointerType !== "touch")
                        showTip(key, event.currentTarget);
                    }}
                  >
                    {decisionLabel(r.verdict)}
                  </span>
                </button>
                <div
                  id={hintId}
                  role="tooltip"
                  className="decision-tip"
                  data-below={tip?.below}
                  hidden={tip?.id !== key}
                >
                  {decisionHint(r)}
                </div>
              </div>
              {open && <Trail data={data} row={r} />}
            </React.Fragment>
          );
        })}
        {!visible.length && <p>No resources match your search.</p>}
      </div>
    </>
  );
}
