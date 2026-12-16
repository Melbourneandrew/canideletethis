import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { Streamdown } from "streamdown";
import { compare, demo, review } from "./domain.ts";
type Evidence = {
  name: string;
  args: { depth?: number; pin?: string; name?: string };
};
function Receipt() {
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
    document.addEventListener("click", reset);
    return () => {
      observe.disconnect();
      document.removeEventListener("click", reset);
    };
  }, []);
  useEffect(() => {
    const read = (e: Event) => set((e as CustomEvent<Evidence>).detail);
    window.addEventListener("evidence", read);
    return () => window.removeEventListener("evidence", read);
  }, []);
  if (started && !call)
    return (
      <>
        <b>No tool result yet</b>
        <p>
          Verify the response against the table if the model skips a fresh
          check.
        </p>
      </>
    );
  if (!call)
    return (
      <>
        <strong>Try a question</strong>
        {[
          "Keep one prior deployment. What changes?",
          "Keep one prior deployment and pin auth-api v42. What can I retire?",
        ].map((q) => (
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
            {q}
          </button>
        ))}
      </>
    );
  const { name, args } = call;
  const policy =
    name === "compare_policy"
      ? compare(demo, args.depth ?? -1, args.pin)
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
      : review(demo)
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
      <strong>Tool result · {name}</strong>
      <Streamdown mode="static">{body || "Resource not found"}</Streamdown>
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
          Preview in table →
        </button>
      )}
    </>
  );
}
export function mount() {
  createRoot(document.querySelector("#receipt")!).render(<Receipt />);
}
