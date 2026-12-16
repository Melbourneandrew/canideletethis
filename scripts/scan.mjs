import { Effect } from "effect";
import { scan, Api } from "../src/scan.ts";
import { writeFile } from "node:fs/promises";
const { CLOUDFLARE_API_TOKEN: key, CLOUDFLARE_ACCOUNT_ID: account } =
  process.env;
if (!account || !key)
  throw Error("Provide CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID");
const controller = new AbortController();
process.once("SIGINT", () => controller.abort());
try {
  const data = await Effect.runPromise(
    scan().pipe(Effect.provide(Api.live(account, key))),
    { signal: controller.signal },
  );
  await writeFile("inventory.private.json", JSON.stringify(data), {
    mode: 0o600,
  });
  console.log(
    data.resources.length +
      " resources, " +
      data.releases.length +
      " release records, " +
      data.gaps.length +
      " incomplete Workers. Saved inventory.private.json locally.",
  );
} catch {
  console.error(
    "Scan stopped. Check account, permissions and pagination. No new snapshot written.",
  );
  process.exitCode = 1;
}
