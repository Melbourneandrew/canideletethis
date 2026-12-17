import { Schema as S } from "effect";
export const Kind = { KV: "KV", R2: "R2", D1: "D1" } as const;
export const Verdict = {
  Current: "In use",
  Hold: "Keep",
  Check: "Review",
  Candidate: "Candidate",
} as const;
const Resource = S.Struct({ kind: S.Enum(Kind), name: S.String, id: S.String });
export const Snapshot = S.Struct({
  resources: S.Array(Resource),
  releases: S.Array(
    S.Struct({
      worker: S.String,
      version: S.Int,
      depth: S.Int,
      refs: S.Array(S.String),
    }),
  ),
  gaps: S.Array(S.String),
  asOf: S.String,
});
export type Inventory = typeof Snapshot.Type;
// Synthetic deployments. Each product has a database and object store,
// and some also have a consumer Worker and a KV cache.
const products = [
  "catalog",
  "checkout",
  "shipping",
  "returns",
  "metrics",
  "notifications",
  "support",
  "reports",
  "images",
  "orders",
  "search",
  "profiles",
];
const services = products.flatMap((product, index) => {
  const db = product + "-db",
    files = product + "-assets",
    cache = product + "-cache";
  const refs = [db, files, ...(index < 4 ? [cache] : [])];
  const resources = refs.map((name, i) => ({
    name,
    id: name,
    kind: ([Kind.D1, Kind.R2, Kind.KV] as const)[i],
  }));
  const workers = [
    ["api", refs],
    ["sync", [db]],
    ["archive", [files]],
    ...(index < 8 ? [["jobs", [db, files]]] : []),
  ] as [string, string[]][];
  return [
    {
      resources,
      releases: workers.flatMap(([role, bindings], i) =>
        Array.from({ length: 4 }, (_, depth) => ({
          worker: product + "-" + role,
          version: 12 + index * 5 + i - depth,
          depth,
          refs: bindings,
        })),
      ),
    },
  ];
});
export const demo: Inventory = {
  asOf: "2026-12-16T21:00:00Z",
  gaps: [],
  resources: [
    ...[
      ["KV", "legacy-sessions"],
      ["R2", "preview-exports"],
      ["D1", "staging-import"],
      ["R2", "invoice-archive"],
      ["KV", "edge-flags"],
      ["D1", "accounts-prod"],
      ["R2", "media-prod"],
    ].map(([kind, name]) => ({
      kind: Kind[kind as keyof typeof Kind],
      name,
      id: name,
    })),
    ...services.flatMap((s) => s.resources),
  ],
  releases: [
    ...services.flatMap((s) => s.releases),
    ...[45, 44, 43, 42].map((version, depth) => ({
      worker: "auth-api",
      version,
      depth,
      refs: [
        "accounts-prod",
        version === 42 ? "legacy-sessions" : "edge-flags",
      ],
    })),
    ...[18, 17, 16, 15].map((version, depth) => ({
      worker: "billing",
      version,
      depth,
      refs:
        depth === 1 ? ["invoice-archive", "accounts-prod"] : ["accounts-prod"],
    })),
    ...[12, 11, 10, 9].map((version, depth) => ({
      worker: "media",
      version,
      depth,
      refs: ["media-prod"],
    })),
  ],
};
export const review = (data: Inventory, depth = 3, pin = "") =>
  data.resources.map((r) => {
    const hits = data.releases
      .filter((v) => v.refs.includes(r.id))
      .map((v) => ({
        relationship:
          v.depth === 0 ? "active binding" : "historical rollback only",
        target: v.worker + " v" + v.version,
        depth: v.depth,
        protected: v.depth <= depth || v.worker + " v" + v.version === pin,
      }));
    const verdict = hits.some((v) => !v.depth)
      ? Verdict.Current
      : hits.some((v) => v.protected)
        ? Verdict.Hold
        : data.gaps.length || hits.length
          ? Verdict.Check
          : Verdict.Candidate;
    return { name: r.name, kind: r.kind, verdict, hits };
  });
export function compare(data: Inventory, depth: number, pin = "") {
  if (!Number.isInteger(depth) || depth < 0 || depth > 3)
    return { ok: false, reason: "Choose 0 through 3 prior deployments." };
  if (pin && !data.releases.some((v) => v.worker + " v" + v.version === pin))
    return {
      ok: false,
      reason:
        "Unknown version. Use an exact worker and version from the inventory.",
    };
  const rows = review(data, depth, pin);
  return {
    ok: true,
    depth,
    pin,
    gaps: data.gaps,
    candidates: rows
      .filter((r) => r.verdict === Verdict.Candidate)
      .map((r) => r.name),
    changes: rows
      .filter((r) => r.verdict === Verdict.Check && r.hits.length)
      .map((r) => ({
        name: r.name,
        lostRollback: r.hits.map((h) => h.target),
      })),
    keep: rows
      .filter((r) => r.verdict === Verdict.Hold)
      .map((r) => ({
        name: r.name,
        protects: r.hits.filter((h) => h.protected).map((h) => h.target),
      })),
    limits:
      "Current plus three earlier deployments of listed Workers only. Check direct API clients, Pages, older releases, backups and retention before deletion. No usage inference.",
  };
}
