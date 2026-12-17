import { pageInventory } from "./session.ts";
import { tool, jsonSchema } from "ai";
import { demo, review, compare, type Inventory } from "./domain.ts";
import { deletionSummary } from "./decisions.ts";
type Input = { name?: string; depth?: number; pin?: string };
export function registerActions(
  actions: {
    register: (definition: object) => void;
  },
  data: Inventory = demo,
) {
  function add(
    name: string,
    description: string,
    properties: Record<string, object>,
    required: string[],
    read: (a: Input) => unknown,
  ) {
    const inputSchema = {
      type: "object" as const,
      properties,
      required,
      additionalProperties: false,
    };
    const spec = tool({
      description,
      inputSchema: jsonSchema<Input>(inputSchema),
      execute: async (a: Input) => read(a),
    });
    actions.register({
      name,
      description: spec.description,
      effect: "read",
      inputSchema,
      callerOrigins: [],
      execute: async (args: Input) => {
        const result = await spec.execute!(args, {
          toolCallId: name,
          messages: [],
          context: {},
        });
        if (typeof window !== "undefined")
          window.dispatchEvent(
            new CustomEvent("evidence", { detail: { name, args, result } }),
          );
        return result;
      },
    });
  }
  add(
    "inventory",
    "List snapshot Cloudflare resources and their current and historical binding references. Use to resolve names.",
    {},
    [],
    () => ({ ok: true, resources: review(data), asOf: data.asOf }),
  );
  add(
    "inspect_resource",
    "Check a specific exact resource name for all binding paths. Depth zero means active.",
    { name: { type: "string" } },
    ["name"],
    ({ name }) => {
      const item = review(data).find((r) => r.name === name);
      return item
        ? { ok: true, ...item, limits: compare(data, 3).limits }
        : { ok: false, reason: "Unknown resource. Call inventory." };
    },
  );
  add(
    "compare_policy",
    "Simulate protecting a number of PRIOR deployments per Worker. Current is always protected. Optionally also pin one exact version e.g. auth-api v42. Changes list rollback losses relative to keeping three. No changes are applied.",
    {
      depth: {
        type: "integer",
        minimum: 0,
        maximum: 3,
        description:
          "Number of prior deployments to protect per Worker. Preserve the previous count when adding a pin.",
      },
      pin: {
        type: "string",
        description:
          "Exact extra Worker version to preserve, e.g. auth-api v42. Pass it together with depth for an exception. Empty string means no pin.",
      },
    },
    ["depth"],
    ({ depth, pin }) => {
      const answer = compare(data, depth ?? -1, pin);
      if (!answer.ok) return answer;
      return {
        ...answer,
        decision: [
          ...answer.changes!.map(
            (x) =>
              "Review " +
              x.name +
              ". Deleting it would block rollback to " +
              x.lostRollback.join(", ") +
              ".",
          ),
          ...answer.keep!.map(
            (x) => "Keep " + x.name + " for " + x.protects.join(", ") + ".",
          ),
          deletionSummary(answer.candidates!),
        ].join(" "),
      };
    },
  );
}

export function registerPageActions(
  actions: Parameters<typeof registerActions>[0],
) {
  registerActions(actions, pageInventory());
}
