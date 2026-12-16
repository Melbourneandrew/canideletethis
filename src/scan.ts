import { Context, Effect, Schema as S, Layer } from "effect";
import { Kind, Snapshot } from "./domain.ts";
export class ScanError extends S.TaggedError<ScanError>()("ScanError", {
  stage: S.String,
}) {}
export class Api extends Context.Service<
  Api,
  { get: (path: string) => Effect.Effect<unknown, ScanError> }
>()("retirement/Api") {
  static live(account: string, token: string, timeoutMs = 20000) {
    return Layer.succeed(
      Api,
      Api.of({
        get: (path) =>
          Effect.tryPromise({
            try: async (signal) => {
              const res = await fetch(
                "https://api.cloudflare.com/client/v4/accounts/" +
                  encodeURIComponent(account) +
                  "/" +
                  path,
                {
                  headers: { Authorization: "Bearer " + token },
                  signal,
                  redirect: "error",
                },
              );
              if (!res.ok) throw new Error();
              return await res.json();
            },
            catch: () => new ScanError({ stage: "Cloudflare read" }),
          }).pipe(
            Effect.timeout(timeoutMs),
            Effect.mapError(() => new ScanError({ stage: "Cloudflare read" })),
          ),
      }),
    );
  }
}
const str = S.String;
const info = S.Struct({
  total_pages: S.optional(S.Number),
  total_count: S.optional(S.Number),
  cursor: S.optional(S.NullOr(str)),
});
const binding = S.Struct({
  type: str,
  id: S.optional(str),
  namespace_id: S.optional(str),
  database_id: S.optional(str),
  bucket_name: S.optional(str),
});
const deployed = S.Struct({
  created_on: str,
  versions: S.Array(S.Struct({ version_id: str })),
});
const version = S.Struct({
  number: S.Int,
  resources: S.Struct({ bindings: S.Array(binding) }),
});
const read = Effect.fn("read")(function* <A>(
  path: string,
  schema: S.Codec<A, unknown, never>,
) {
  const api = yield* Api;
  const raw = yield* api.get(path);
  const envelope = yield* S.decodeUnknownEffect(
    S.Struct({
      success: S.Literal(true),
      result: schema,
      result_info: S.optional(info),
    }),
  )(raw);
  const i = envelope.result_info;
  if (
    i?.cursor ||
    (i?.total_pages ?? 1) > 1 ||
    (Array.isArray(envelope.result) &&
      (i?.total_count ?? 0) > envelope.result.length)
  )
    return yield* new ScanError({ stage: "Incomplete page" });
  return envelope.result;
});
function ref(b: typeof binding.Type) {
  switch (b.type) {
    case "kv_namespace":
      return (b.namespace_id || b.id) && "KV:" + (b.namespace_id || b.id);
    case "d1":
      return (b.database_id || b.id) && "D1:" + (b.database_id || b.id);
    case "r2_bucket":
      return b.bucket_name && "R2:" + b.bucket_name;
    default:
      return null;
  }
}
const history = Effect.fn("history")(function* (worker: string) {
  const prefix = "workers/scripts/" + encodeURIComponent(worker) + "/";
  const list = yield* read(
    prefix + "deployments?per_page=100",
    S.Struct({ deployments: S.Array(deployed) }),
  );
  const latest = [...list.deployments]
    .sort((a, b) => Date.parse(b.created_on) - Date.parse(a.created_on))
    .slice(0, 4);
  if (
    !latest.length ||
    latest.some(
      (d) => !d.versions.length || !Number.isFinite(Date.parse(d.created_on)),
    )
  )
    return yield* new ScanError({ stage: "Missing deployment" });
  return yield* Effect.forEach(
    latest.flatMap((d, depth) => d.versions.map((v) => ({ ...v, depth }))),
    ({ version_id, depth }) =>
      Effect.gen(function* () {
        const v = yield* read(
          prefix + "versions/" + encodeURIComponent(version_id),
          version,
        );
        const refs = v.resources.bindings.map(ref);
        if (refs.some((id) => id === undefined || id === ""))
          return yield* new ScanError({ stage: "Missing binding ID" });
        return {
          worker,
          version: v.number,
          depth,
          refs: refs.filter((id): id is string => !!id),
        };
      }),
  );
});
export const scan = Effect.fn("scan")(function* () {
  const workers = yield* read(
    "workers/scripts",
    S.Array(S.Struct({ id: str })),
  );
  const kv = yield* read(
    "storage/kv/namespaces?per_page=100",
    S.Array(S.Struct({ id: str, title: str })),
  );
  const d1 = yield* read(
    "d1/database?per_page=100",
    S.Array(S.Struct({ uuid: str, name: str })),
  );
  const r2 = yield* read(
    "r2/buckets?per_page=100",
    S.Struct({ buckets: S.Array(S.Struct({ name: str })) }),
  );
  const inventory = yield* Effect.forEach(
    workers,
    ({ id }) =>
      history(id).pipe(
        Effect.map((releases) => ({ releases, gaps: [] as string[] })),
        Effect.catch(() => Effect.succeed({ releases: [], gaps: [id] })),
      ),
    { concurrency: 4 },
  );
  return yield* S.decodeUnknownEffect(Snapshot)({
    asOf: new Date().toISOString(),
    gaps: inventory.flatMap((x) => x.gaps),
    releases: inventory.flatMap((x) => x.releases),
    resources: [
      ...kv.map((x) => ({ kind: Kind.KV, name: x.title, id: "KV:" + x.id })),
      ...d1.map((x) => ({ kind: Kind.D1, name: x.name, id: "D1:" + x.uuid })),
      ...r2.buckets.map((x) => ({
        kind: Kind.R2,
        name: x.name,
        id: "R2:" + x.name,
      })),
    ],
  });
});
