// Checks every listing's link and flags entries nobody has re-verified lately.
// Usage: node scripts/check-links.js [report.md]
// Exit code 0 = nothing to do, 1 = something needs a person.
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export const STALE_DAYS = 60;
const AGENT = "Mozilla/5.0 (compatible; freebie-finder-link-check)";

export function classify(status) {
  if (status >= 200 && status < 400) return "ok";
  if (status === 404 || status === 410) return "dead";
  // Bot blocks, rate limits and server hiccups are not proof the page is gone.
  return "unsure";
}

export function staleEntries(resources, today, days = STALE_DAYS) {
  const cutoff = Date.parse(today) - days * 86_400_000;
  return resources.filter((resource) => Date.parse(resource.lastVerified) < cutoff);
}

export async function checkUrl(url, fetchImpl = fetch) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const response = await fetchImpl(url, {
        headers: { "user-agent": AGENT },
        signal: AbortSignal.timeout(25_000),
      });
      await response.body?.cancel();
      return { state: classify(response.status), detail: `HTTP ${response.status}` };
    } catch (error) {
      if (attempt === 1) {
        return { state: "unsure", detail: error.cause?.code ?? error.name };
      }
    }
  }
}

export function buildReport(dead, unsure, stale) {
  const line = (resource, note) => `- [ ] **${resource.name}** (${note}): ${resource.url}`;
  const section = (title, items) => (items.length ? [`## ${title}`, ...items, ""] : []);
  return [
    ...section("Dead links", dead.map(([r, d]) => line(r, d))),
    ...section(`Not verified in ${STALE_DAYS} days`, stale.map((r) => line(r, `last ${r.lastVerified}`))),
    ...section("Could not check automatically (often just bot blocking)", unsure.map(([r, d]) => line(r, d))),
  ].join("\n");
}

async function main() {
  const { resources } = JSON.parse(await readFile(new URL("../data/resources.json", import.meta.url), "utf8"));
  const queue = [...resources];
  const dead = [];
  const unsure = [];
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let resource; (resource = queue.shift()); ) {
        const { state, detail } = await checkUrl(resource.url);
        if (state === "dead") dead.push([resource, detail]);
        if (state === "unsure") unsure.push([resource, detail]);
      }
    }),
  );
  const stale = staleEntries(resources, new Date().toISOString().slice(0, 10));
  const report = buildReport(dead, unsure, stale);
  console.log(report || "All links loaded and nothing is stale.");
  console.log(`\n${resources.length} checked: ${dead.length} dead, ${stale.length} stale, ${unsure.length} unsure.`);
  if (process.argv[2]) await writeFile(process.argv[2], report);
  // "unsure" alone never raises an issue, or bot-blocking sites would open one every month.
  process.exitCode = dead.length || stale.length ? 1 : 0;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main();
