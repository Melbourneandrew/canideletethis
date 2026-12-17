import test from "node:test";
import assert from "node:assert/strict";
import { Effect, Layer } from "effect";
import { compare, review, demo } from "../src/domain.ts";
import { Api, scan } from "../src/scan.ts";
import worker from "../src/worker.ts";
test("pin restores a single rollback guarantee", () => {
  assert.deepEqual(compare(demo, 1).changes, [
    { name: "legacy-sessions", lostRollback: ["auth-api v42"] },
  ]);
  assert.deepEqual(compare(demo, 1, "auth-api v42").changes, []);
  assert.deepEqual(compare(demo, 3).candidates, [
    "preview-exports",
    "staging-import",
  ]);
  assert.equal(compare(demo, 1, "oops").ok, false);
  assert.equal(compare(demo, -1).ok, false);
  assert.equal(
    review(demo, 0).find((r) => r.name === "edge-flags").verdict,
    "In use",
  );
});
test("partial scans fail closed", () =>
  assert.deepEqual(compare({ ...demo, gaps: ["missing"] }, 1).candidates, []));
const fixtures = {
  "workers/scripts": [{ id: "test" }],
  "storage/kv/namespaces?per_page=100": [{ id: "a", title: "kv" }],
  "d1/database?per_page=100": [{ uuid: "b", name: "db" }],
  "r2/buckets?per_page=100": { buckets: [{ name: "bucket" }] },
  "workers/scripts/test/deployments?per_page=100": {
    deployments: [
      {
        created_on: "2026-12-12",
        versions: [{ version_id: "x" }, { version_id: "y" }],
      },
    ],
  },
  "workers/scripts/test/versions/x": {
    number: 2,
    resources: { bindings: [{ type: "kv_namespace", namespace_id: "a" }] },
  },
  "workers/scripts/test/versions/y": {
    number: 1,
    resources: {
      bindings: [
        { type: "d1", database_id: "b" },
        { type: "r2_bucket", bucket_name: "bucket" },
      ],
    },
  },
};
const run = (overrides = {}) =>
  Effect.runPromise(
    scan().pipe(
      Effect.provide(
        Layer.succeed(
          Api,
          Api.of({
            get: (path) =>
              Effect.succeed({
                success: true,
                result: { ...fixtures, ...overrides }[path],
              }),
          }),
        ),
      ),
    ),
  );
test("split deployments protect both active versions", async () =>
  assert.deepEqual(
    review(await run()).map((r) => r.verdict),
    ["In use", "In use", "In use"],
  ));
test("unreadable deployment blocks clearance", async () =>
  assert.deepEqual(
    (await run({ "workers/scripts/test/versions/x": {} })).gaps,
    ["test"],
  ));
test("cancelling a scan interrupts the adapter", async () => {
  const controller = new AbortController();
  const op = Effect.runPromise(
    scan().pipe(
      Effect.provide(Layer.succeed(Api, Api.of({ get: () => Effect.never }))),
    ),
    { signal: controller.signal },
  );
  controller.abort();
  await assert.rejects(op);
});
test("private inventory refuses absent and forged credentials", async () => {
  for (const value of ["", "fake.jwt.here"]) {
    const res = await worker.fetch(
      new Request("https://example.com/private/snapshot", {
        headers: { "Cf-Access-Jwt-Assertion": value },
      }),
      {
        ACCESS_TEAM: "invalid",
        ACCESS_AUD: "test",
        PRIVATE_STORE: {
          get: () => {
            throw new Error();
          },
        },
      },
    );
    assert.equal(res.status, 403);
  }
});
import { registerActions } from "../src/actions.ts";
test("the three-to-one exception changes only the historical login binding", () => {
  const statuses = (n, p = "") => review(demo, n, p).map((r) => r.verdict);
  assert.equal(statuses(3)[0], "Keep");
  assert.equal(statuses(1)[0], "Review");
  assert.equal(statuses(1)[3], "Keep");
  assert.deepEqual(statuses(1, "auth-api v42"), statuses(3));
  assert.deepEqual(
    compare(demo, 1).candidates,
    compare(demo, 1, "auth-api v42").candidates,
  );
});
test("no public capability can delete a resource", async () => {
  const tools = [];
  registerActions({ register: (a) => tools.push(a) });
  assert.deepEqual(
    tools.map((t) => t.name),
    ["inventory", "inspect_resource", "compare_policy"],
  );
  assert.ok(tools.every((t) => t.effect === "read"));
  const evidence = await tools[1].execute({ name: "accounts-prod" });
  assert.equal(evidence.verdict, "In use");
});
test("provider pagination cannot silently truncate a scan", async () => {
  const layer = Layer.succeed(
    Api,
    Api.of({
      get: (path) =>
        Effect.succeed({
          success: true,
          result: fixtures[path],
          result_info: { total_pages: 2 },
        }),
    }),
  );
  await assert.rejects(Effect.runPromise(scan().pipe(Effect.provide(layer))));
});
test("a hung fetch is interrupted at the deadline", async () => {
  const old = global.fetch;
  let stopped = false;
  try {
    global.fetch = (_, opts) =>
      new Promise((_, reject) =>
        opts.signal.addEventListener("abort", () => {
          stopped = true;
          reject(Error());
        }),
      );
    await assert.rejects(
      Effect.runPromise(
        scan().pipe(Effect.provide(Api.live("fake", "fixture", 10))),
      ),
    );
    assert.ok(stopped);
  } finally {
    global.fetch = old;
  }
});
test("retirement policy preserves evidence and leaves the snapshot unchanged", () => {
  const first = compare(demo, 1),
    after = compare(demo, 1, "auth-api v42");
  assert.deepEqual(
    after.keep.map((r) => r.name),
    ["legacy-sessions", "invoice-archive"],
  );
  assert.deepEqual(
    first.keep.map((r) => r.name),
    ["invoice-archive"],
  );
  assert.deepEqual(compare(demo, 1), first);
});
import { SignJWT, generateKeyPair, exportJWK } from "jose";
test("private snapshot checks the audience and returns only known fields", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const old = global.fetch,
    key = await exportJWK(publicKey);
  let reads = 0;
  try {
    global.fetch = async () => Response.json({ keys: [{ ...key, kid: "k" }] });
    for (const aud of ["other", "authorized"]) {
      const token = await new SignJWT({})
        .setSubject("operator")
        .setIssuer("https://test.cloudflareaccess.com")
        .setAudience(aud)
        .setExpirationTime("5m")
        .setProtectedHeader({ alg: "RS256", kid: "k" })
        .sign(privateKey);
      const res = await worker.fetch(
        new Request("https://example.com/private/snapshot", {
          headers: { "Cf-Access-Jwt-Assertion": token },
        }),
        {
          ACCESS_TEAM: "test",
          ACCESS_AUD: "authorized",
          PRIVATE_STORE: {
            get: async () => {
              reads++;
              return { json: async () => ({ ...demo, secret: "hidden" }) };
            },
          },
        },
      );
      assert.equal(res.status, aud === "other" ? 403 : 200);
      assert.match(res.headers.get("cache-control"), /no-store/);
      if (res.ok) assert.deepEqual(await res.json(), demo);
    }
    assert.equal(reads, 1);
  } finally {
    global.fetch = old;
  }
});

test("public fixtures match a larger account while private tools stay isolated", async () => {
  assert.equal(demo.resources.length, 35);
  assert.equal(new Set(demo.releases.map((r) => r.worker)).size, 47);
  const toolsFor = (data) => {
    const tools = [];
    registerActions({ register: (t) => tools.push(t) }, data);
    return Object.fromEntries(tools.map((t) => [t.name, t.execute]));
  };
  const personal = toolsFor({
    asOf: demo.asOf,
    gaps: [],
    resources: [{ id: "secret", name: "owner-db", kind: "D1" }],
    releases: [],
  });
  const publicTools = toolsFor();
  assert.deepEqual((await personal.compare_policy({ depth: 3 })).candidates, [
    "owner-db",
  ]);
  assert.equal(
    (await personal.inspect_resource({ name: "accounts-prod" })).ok,
    false,
  );
  assert.equal(
    (await publicTools.inspect_resource({ name: "owner-db" })).ok,
    false,
  );
  assert.equal(
    JSON.stringify(await publicTools.inventory({})).includes("owner-db"),
    false,
  );
  assert.equal(
    JSON.stringify(await personal.inventory({})).includes("secret"),
    false,
  );
});
test("every private entry point refuses missing Access credentials", async () => {
  for (const path of [
    "/private",
    "/private/",
    "/private/review",
    "/private/snapshot",
  ]) {
    const r = await worker.fetch(new Request("https://example.com" + path), {
      ACCESS_TEAM: "test",
      ACCESS_AUD: "test",
    });
    assert.equal(r.status, 403);
    assert.match(r.headers.get("cache-control"), /no-store/);
  }
});
