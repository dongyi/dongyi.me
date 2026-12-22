import { execFileSync } from "node:child_process";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const FitParser = require("/Users/dongyi/work/socratop/workout-data-parser/node_modules/fit-file-parser").default;

const PB_TARGETS = [
	{ key: "5k", meters: 5000 },
	{ key: "10k", meters: 10000 },
	{ key: "half", meters: 21097.5 },
	{ key: "marathon", meters: 42195 },
];

function parseFit(buffer) {
	const parser = new FitParser({
		force: true,
		speedUnit: "km/h",
		lengthUnit: "km",
		temperatureUnit: "celsius",
		elapsedRecordField: true,
		mode: "list",
	});
	return new Promise((resolve, reject) => {
		parser.parse(buffer, (error, data) => (error ? reject(error) : resolve(data)));
	});
}

function bestEfforts(records) {
	const points = [];
	for (const record of records || []) {
		if (record.distance == null || record.elapsed_time == null) continue;
		const meters = Number(record.distance) * 1000;
		const seconds = Number(record.elapsed_time);
		if (!Number.isFinite(meters) || !Number.isFinite(seconds)) continue;
		if (points.length && meters < points[points.length - 1].meters) continue;
		points.push({ meters, seconds });
	}
	const best = {};
	if (points.length < 2) return best;
	for (const target of PB_TARGETS) {
		let start = 0;
		let fastest = null;
		for (let end = 0; end < points.length; end++) {
			while (start < end && points[end].meters - points[start + 1].meters >= target.meters) start++;
			if (points[end].meters - points[start].meters >= target.meters) {
				const duration = points[end].seconds - points[start].seconds;
				if (duration > 0 && (fastest == null || duration < fastest)) fastest = duration;
			}
		}
		if (fastest != null) best[target.key] = Math.round(fastest);
	}
	return best;
}

const catalogText = execFileSync("cf", ["r2", "objects", "get", "index/activities.json", "--bucket-name", "dongyi-coros"], { encoding: "utf8" });
const catalog = JSON.parse(catalogText);
let attached = 0;

for (const activity of catalog.activities) {
	if (activity.sport !== "running" || !activity.sha256) continue;
	const fitPath = join(".backfill", `${activity.sha256}.fit`);
	try {
		const data = await parseFit(await readFile(fitPath));
		const best = bestEfforts(data.records);
		if (Object.keys(best).length) {
			activity.best = best;
			attached += 1;
		}
	} catch {
		// Keep the catalog row even if one FIT file cannot be parsed.
	}
}

catalog.updatedAt = new Date().toISOString();
catalog.activityCount = catalog.activities.length;
await mkdir(".backfill", { recursive: true });
const out = join(".backfill", "activities.json");
await writeFile(out, JSON.stringify(catalog));
execFileSync("cf", ["r2", "objects", "put", "index/activities.json", "--bucket-name", "dongyi-coros", "--file", out, "--content-type", "application/json; charset=utf-8"], {
	stdio: "inherit",
});
console.log(JSON.stringify({ attached, activityCount: catalog.activityCount }));
