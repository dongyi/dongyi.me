import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { trackFromFit } from "../src/track.ts";

const catalog = JSON.parse(execFileSync("cf", ["r2", "objects", "get", "index/activities.json", "--bucket-name", "dongyi-coros"], { encoding: "utf8" }));
const tracks = {};
let extracted = 0;
let missing = 0;
let empty = 0;

await mkdir(".backfill/remote", { recursive: true });

for (const activity of catalog.activities) {
	if (activity.sport !== "running" || !activity.startTime) continue;
	let fitPath = activity.sha256 ? join(".backfill", `${activity.sha256}.fit`) : "";
	if (!fitPath || !existsSync(fitPath)) {
		if (!activity.r2Key) {
			missing += 1;
			continue;
		}
		fitPath = join(".backfill/remote", `${activity.id}.fit`);
		if (!existsSync(fitPath)) {
			const bytes = execFileSync("cf", ["r2", "objects", "get", activity.r2Key, "--bucket-name", "dongyi-coros", "--quiet"], {
				maxBuffer: 20 * 1024 * 1024,
			});
			await writeFile(fitPath, bytes);
		}
	}
	try {
		const bytes = new Uint8Array(await readFile(fitPath));
		const shape = trackFromFit(bytes);
		if (!shape) {
			empty += 1;
			continue;
		}
		tracks[activity.startTime] = shape;
		extracted += 1;
	} catch (error) {
		missing += 1;
		console.error(JSON.stringify({ event: "track_extract_failed", id: activity.id, error: String(error) }));
	}
}

const payload = {
	updatedAt: new Date().toISOString(),
	trackCount: extracted,
	tracks,
};
const out = ".backfill/tracks.json";
await writeFile(out, JSON.stringify(payload));
execFileSync("cf", ["r2", "objects", "put", "index/tracks.json", "--bucket-name", "dongyi-coros", "--file", out, "--content-type", "application/json; charset=utf-8"], {
	stdio: "inherit",
});
console.log(JSON.stringify({ extracted, empty, missing, runs: catalog.activities.filter((item) => item.sport === "running").length }));
