import { createRemoteJWKSet, jwtVerify } from "jose";
import { Effect, Schema } from "effect";
import { Snapshot } from "./domain.ts";
type Env = {
  ASSETS: { fetch: (url: string) => Promise<Response> };
  PRIVATE_HOST?: string;
  ACCESS_TEAM?: string;
  ACCESS_AUD?: string;
  PRIVATE_STORE?: {
    get: (key: string) => Promise<{ json: () => Promise<unknown> } | null>;
  };
};
const closed = () =>
  new Response("Private review unavailable", {
    status: 403,
    headers: { "cache-control": "no-store" },
  });
const privatePage = Effect.fn("privatePage")(function* (
  req: Request,
  env: Env,
) {
  const url = new URL(req.url),
    token = req.headers.get("Cf-Access-Jwt-Assertion"),
    audience = env.ACCESS_AUD;
  if (
    (env.PRIVATE_HOST && url.hostname !== env.PRIVATE_HOST) ||
    !token ||
    !audience ||
    !env.ACCESS_TEAM ||
    !/^[a-z0-9-]+$/.test(env.ACCESS_TEAM) ||
    !env.PRIVATE_STORE ||
    req.method !== "GET"
  )
    return closed();
  const issuer = "https://" + env.ACCESS_TEAM + ".cloudflareaccess.com";
  const keys = createRemoteJWKSet(new URL(issuer + "/cdn-cgi/access/certs"), {
    timeoutDuration: 4000,
  });
  yield* Effect.tryPromise(() =>
    jwtVerify(token, keys, {
      issuer,
      audience,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "sub"],
    }),
  );
  const headers = {
    "cache-control": "private, no-store",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy":
      "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://api.otari.ai https://eu.api.otari.ai https://openrouter.ai http://127.0.0.1:8111; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'",
  };
  if (["/private", "/private/", "/private/review"].includes(url.pathname)) {
    const index = yield* Effect.tryPromise(() =>
      env.ASSETS.fetch(url.origin + "/"),
    );
    return new Response(index.body, {
      headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
    });
  }
  if (url.pathname !== "/private/snapshot") return closed();
  const store = env.PRIVATE_STORE;
  const raw = yield* Effect.tryPromise(async () =>
    (await store.get("inventory.json"))?.json(),
  );
  const data = yield* Schema.decodeUnknownEffect(Snapshot)(raw);
  return Response.json(data, { headers });
});
export default {
  fetch(req: Request, env: Env) {
    return Effect.runPromise(
      privatePage(req, env).pipe(
        Effect.timeout("10 seconds"),
        Effect.catchCause(() => Effect.succeed(closed())),
      ),
      { signal: req.signal },
    );
  },
};
