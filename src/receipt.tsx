import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { CornerDownLeft } from "lucide-react";
import { Streamdown } from "streamdown";
import { compare, demo, review, type Inventory } from "./domain.ts";
type Evidence = {
  name: string;
  args: { depth?: number; pin?: string; name?: string };
};
function Receipt({ data }: { data: Inventory }) {
  const [call, set] = useState<Evidence>();
  const [started, start] = useState(false);
  useEffect(() => {
    const observe = new MutationObserver((entries) => {
      for (const e of entries)
        if ((e.target as HTMLElement).dataset.turnActive === "true") {
          set(undefined);
          start(true);
        }
    });
    observe.observe(document.querySelector("#agent-app")!, {
      attributes: true,
      subtree: true,
      attributeFilter: ["data-turn-active"],
    });
    const reset = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.closest("#ns-newchat")) {
        start(false);
        set(undefined);
      }
    };
    const discard = () => set(undefined);
    window.addEventListener("discard-result", discard);
    document.addEventListener("click", reset);
    return () => {
      window.removeEventListener("discard-result", discard);
      observe.disconnect();
      document.removeEventListener("click", reset);
    };
  }, []);
  useEffect(() => {
    const read = (e: Event) => set((e as CustomEvent<Evidence>).detail);
    window.addEventListener("evidence", read);
    return () => window.removeEventListener("evidence", read);
  }, []);
  if (started && !call) return null;
  if (!call)
    return (
      <>
        <h3>What Can I Delete?</h3>
        <p>Check a resource or compare rollback policies.</p>
        {(data === demo
          ? [
              "Why keep legacy-sessions?",
              "What if we keep just one prior deployment?",
              "Keep one prior deployment but pin auth-api v42.",
            ]
          : [
              "Which resources have no Worker bindings?",
              "What if we keep just one prior deployment?",
              ...(data.resources.length
                ? ["Can I delete " + data.resources[0].name + "?"]
                : []),
            ]
        ).map((q) => (
          <button
            key={q}
            onClick={() => {
              const input =
                document.querySelector<HTMLInputElement>("#ns-input");
              if (input) {
                input.value = q;
                input.dispatchEvent(new Event("input", { bubbles: true }));
                input.focus();
              }
            }}
          >
            <CornerDownLeft size={14} />
            {q}
          </button>
        ))}
      </>
    );
  const { name, args } = call;
  const policy =
    name === "compare_policy"
      ? compare(data, args.depth ?? -1, args.pin)
      : null;
  const body = policy?.ok
    ? [
        "**" +
          policy.depth +
          (policy.depth === 1
            ? " prior deployment**"
            : " prior deployments**") +
          (policy.pin ? " + " + policy.pin : ""),
        ...policy.keep!.map(
          (k) => "Keep " + k.name + " for " + k.protects.join(", "),
        ),
        ...policy.changes!.map(
          (c) =>
            "Review " +
            c.name +
            " · rollback to " +
            c.lostRollback.join(", ") +
            " at risk",
        ),
        "Candidates · " + policy.candidates!.join(", "),
      ].join("\n\n")
    : policy
      ? "Invalid policy"
      : review(data)
          .filter((r) => !args.name || r.name === args.name)
          .map(
            (r) =>
              r.name +
              " · **" +
              r.verdict +
              "** " +
              r.hits.map((h) => h.target).join(", "),
          )
          .join("\n\n");
  return (
    <>
      <details>
        <summary>View Evidence · {name.replaceAll("_", " ")}</summary>
        <Streamdown mode="static">{body || "Resource not found"}</Streamdown>
      </details>
      {policy?.ok && (
        <button
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent("apply-policy", {
                detail: { depth: policy.depth, pin: policy.pin },
              }),
            )
          }
        >
          Preview in Table →
        </button>
      )}
    </>
  );
}
export function mount(data: Inventory) {
  createRoot(document.querySelector("#receipt")!).render(
    <Receipt data={data} />,
  );
}
