import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { readdir, readFile, stat, writeFile, mkdir, appendFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { promisify } from "node:util";

const require = createRequire(import.meta.url);
const FitParser = require("/Users/dongyi/work/socratop/workout-data-parser/node_modules/fit-file-parser").default;
const execFileAsync = promisify(execFile);

const bucket = "dongyi-coros";
const concurrency = 4;
const sources = process.argv.slice(2);
if (!sources.length) {
	console.error("Usage: node scripts/backfill-local.mjs <fit-dir-or-file> [...]");
	process.exit(1);
}

async function collectFitFiles(input) {
	const info = await stat(input);
	if (info.isFile() && input.toLowerCase().endsWith(".fit")) return [input];
	if (!info.isDirectory()) return [];
	const names = await readdir(input);
	const files = [];
	for (const name of names) {
		if (!name.toLowerCase().endsWith(".fit")) continue;
		const path = join(input, name);
		if ((await stat(path)).isFile()) files.push(path);
	}
	return files;
}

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

async function putObject(key, filePath, contentType) {
	let lastError;
	for (let attempt = 1; attempt <= 5; attempt += 1) {
		try {
			await execFileAsync("cf", ["r2", "objects", "put", key, "--bucket-name", bucket, "--file", filePath, "--content-type", contentType]);
			return;
		} catch (error) {
			lastError = error;
			const waitMs = attempt * 2000;
			console.error(`retry ${attempt}/5 ${key}: ${error instanceof Error ? error.message.split("\n")[0] : error}`);
			await new Promise((resolve) => setTimeout(resolve, waitMs));
		}
	}
	throw lastError;
}

async function mapPool(items, limit, worker) {
	const results = new Array(items.length);
	let next = 0;
	async function run() {
		while (next < items.length) {
			const index = next;
			next += 1;
			results[index] = await worker(items[index], index);
		}
	}
	await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
	return results;
}

const files = [];
for (const source of sources) files.push(...await collectFitFiles(source));

await mkdir(".backfill", { recursive: true });
const progressPath = join(".backfill", "uploaded.txt");
const uploaded = new Set(
	existsSync(progressPath)
		? readFileSync(progressPath, "utf8").split("\n").map((line) => line.trim()).filter(Boolean)
		: [],
);

const unique = [];
const seen = new Set();
for (const path of files) {
	const bytes = await readFile(path);
	const sha256 = createHash("sha256").update(bytes).digest("hex");
	if (seen.has(sha256)) continue;
	seen.add(sha256);
	unique.push({ path, bytes, sha256 });
}

const activities = [];
let finished = 0;

await mapPool(unique, concurrency, async ({ bytes, sha256 }) => {
	let session = {};
	try {
		const data = await parseFit(bytes);
		session = (data.sessions || [])[0] || {};
	} catch {
		session = {};
	}
	const start = session.start_time ? new Date(session.start_time).toISOString() : null;
	const record = {
		id: sha256,
		source: "local",
		labelId: null,
		sportType: null,
		sport: session.sport || "training",
		name: null,
		startTime: start,
		date: start
			? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(start))
			: null,
		distanceM: session.total_distance != null ? Math.round(Number(session.total_distance) * 1000) : null,
		durationS: session.total_elapsed_time != null ? Math.round(Number(session.total_elapsed_time)) : null,
		workoutS: session.total_timer_time != null ? Math.round(Number(session.total_timer_time)) : null,
		avgHr: session.avg_heart_rate != null ? Math.round(Number(session.avg_heart_rate)) : null,
		ascentM: session.total_ascent != null ? Math.round(Number(session.total_ascent) * 1000) : null,
		calories: session.total_calories != null ? Math.round(Number(session.total_calories)) : null,
		trainingLoad: null,
		device: null,
		r2Key: `fit/local/${sha256}.fit`,
		bytes: bytes.byteLength,
		sha256,
		syncedAt: new Date().toISOString(),
	};

	const fitCopy = join(".backfill", `${sha256}.fit`);
	const metaCopy = join(".backfill", `${sha256}.json`);
	await writeFile(fitCopy, bytes);
	await writeFile(metaCopy, JSON.stringify(record));
	if (!uploaded.has(sha256)) {
		await putObject(record.r2Key, fitCopy, "application/octet-stream");
		await putObject(`meta/${record.id}.json`, metaCopy, "application/json; charset=utf-8");
		await appendFile(progressPath, `${sha256}\n`);
		uploaded.add(sha256);
	}
	activities.push(record);
	finished += 1;
	if (finished % 25 === 0 || finished === unique.length) {
		console.log(`uploaded ${finished}/${unique.length}`);
	}
});

activities.sort((a, b) => String(b.startTime).localeCompare(String(a.startTime)));
const catalog = { updatedAt: new Date().toISOString(), activityCount: activities.length, activities };
const catalogPath = join(".backfill", "activities.json");
await writeFile(catalogPath, JSON.stringify(catalog));
await putObject("index/activities.json", catalogPath, "application/json; charset=utf-8");
console.log(JSON.stringify({ uploaded: activities.length, first: activities.at(-1)?.date, last: activities[0]?.date }, null, 2));
