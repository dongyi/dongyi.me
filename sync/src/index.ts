import { env } from "cloudflare:workers";
import { CorosClient, sportName, type CorosActivity, type CorosRegion } from "./coros.ts";
import { trackFromFit } from "./track.ts";

type ActivityRecord = {
	id: string;
	source: "coros" | "local";
	labelId: string | null;
	sportType: number | null;
	sport: string;
	name: string | null;
	startTime: string | null;
	date: string | null;
	distanceM: number | null;
	durationS: number | null;
	workoutS: number | null;
	avgHr: number | null;
	ascentM: number | null;
	calories: number | null;
	trainingLoad: number | null;
	device: string | null;
	r2Key: string;
	bytes: number;
	sha256: string;
	syncedAt: string;
	best?: Record<string, number>;
};

type Catalog = {
	updatedAt: string;
	activityCount: number;
	activities: ActivityRecord[];
};

type SyncStatus = {
	ok: boolean;
	startedAt: string;
	finishedAt: string;
	listed: number;
	downloaded: number;
	skipped: number;
	failed: number;
	remaining: number;
	error?: string;
};

const CATALOG_KEY = "index/activities.json";
const TRACKS_KEY = "index/tracks.json";
const STATUS_KEY = "index/sync.json";
const TOKEN_KEY = "coros_access_token";

type TrackIndex = {
	updatedAt: string;
	trackCount: number;
	tracks: Record<string, number[][][]>;
};

function json(data: unknown, status = 200, headers?: HeadersInit): Response {
	return Response.json(data, { status, headers });
}

function publicSummary(catalog: Catalog, tracks: Record<string, number[][][]> = {}) {
	const activities = catalog.activities
		.filter((item) => item.startTime && item.date)
		.map((item) => {
			const start = item.startTime as string;
			const parts = new Intl.DateTimeFormat("en-CA", {
				timeZone: "Asia/Shanghai",
				hour: "2-digit",
				minute: "2-digit",
				hourCycle: "h23",
			}).formatToParts(new Date(start));
			const hour = parts.find((part) => part.type === "hour")?.value ?? "00";
			const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
			const distanceKm = item.distanceM != null ? Number((item.distanceM / 1000).toFixed(3)) : 0;
			const durationSec = Math.round(item.workoutS ?? item.durationS ?? 0);
			const activity: Record<string, unknown> = {
				start,
				date: item.date,
				time: `${hour}:${minute}`,
				hour: Number(hour),
				sport: item.sport || "training",
				distanceKm,
				durationSec,
				elapsedSec: Math.round(item.durationS ?? durationSec),
				paceSec: distanceKm > 0.05 ? Math.round(durationSec / distanceKm) : null,
				heartRate: item.avgHr,
				ascentM: item.ascentM,
			};
			if (item.sport === "running" && item.best && Object.keys(item.best).length) activity.best = item.best;
			if (item.sport === "running" && tracks[start]?.length) activity.track = tracks[start];
			return activity;
		})
		.sort((a, b) => String(a.start).localeCompare(String(b.start)));
	const unique: typeof activities = [];
	const seen = new Map<string, number>();
	for (const activity of activities) {
		const key = `${activity.start}|${activity.sport}`;
		const index = seen.get(key);
		if (index == null) {
			seen.set(key, unique.length);
			unique.push(activity);
			continue;
		}
		const current = unique[index];
		if (!current.best && activity.best) current.best = activity.best;
		if (!current.track && activity.track) current.track = activity.track;
	}
	return {
		generatedAt: catalog.updatedAt,
		timezone: "Asia/Shanghai",
		source: "cloudflare-r2",
		activityCount: unique.length,
		firstDate: unique[0]?.date ?? null,
		lastDate: unique.at(-1)?.date ?? null,
		activities: unique,
	};
}

function secret(name: "COROS_ACCOUNT" | "COROS_PASSWORD" | "SYNC_TOKEN"): string | undefined {
	const value = (env as unknown as Record<string, string | undefined>)[name];
	return value || undefined;
}

function authorized(request: Request): boolean {
	const header = request.headers.get("Authorization") || "";
	const token = header.startsWith("Bearer ") ? header.slice(7) : "";
	const expected = secret("SYNC_TOKEN");
	if (!token || !expected) return false;
	const left = new TextEncoder().encode(token);
	const right = new TextEncoder().encode(expected);
	if (left.byteLength !== right.byteLength) return false;
	return crypto.subtle.timingSafeEqual(left, right);
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
}

async function readJson<T>(key: string): Promise<T | null> {
	const object = await env.COROS_BUCKET.get(key);
	if (!object) return null;
	return (await object.json()) as T;
}

async function writeJson(key: string, value: unknown): Promise<void> {
	await env.COROS_BUCKET.put(key, JSON.stringify(value), {
		httpMetadata: { contentType: "application/json; charset=utf-8" },
	});
}

async function loadCatalog(): Promise<Catalog> {
	return (await readJson<Catalog>(CATALOG_KEY)) ?? { updatedAt: new Date().toISOString(), activityCount: 0, activities: [] };
}

async function loadTracks(): Promise<TrackIndex> {
	return (await readJson<TrackIndex>(TRACKS_KEY)) ?? { updatedAt: new Date().toISOString(), trackCount: 0, tracks: {} };
}

async function saveTracks(tracks: Record<string, number[][][]>): Promise<void> {
	await writeJson(TRACKS_KEY, {
		updatedAt: new Date().toISOString(),
		trackCount: Object.keys(tracks).length,
		tracks,
	});
}

async function saveCatalog(activities: ActivityRecord[]): Promise<Catalog> {
	const catalog = {
		updatedAt: new Date().toISOString(),
		activityCount: activities.length,
		activities: activities.sort((a, b) => String(b.startTime).localeCompare(String(a.startTime))),
	};
	await writeJson(CATALOG_KEY, catalog);
	return catalog;
}

function region(): CorosRegion {
	const value = String(env.COROS_REGION);
	return value === "eu" || value === "en" ? value : "cn";
}

function toIso(epochSeconds?: number): string | null {
	if (!epochSeconds) return null;
	return new Date(epochSeconds * 1000).toISOString();
}

function localDate(iso: string | null): string | null {
	if (!iso) return null;
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Shanghai",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(new Date(iso));
}

function fromCoros(activity: CorosActivity, file: { key: string; bytes: number; sha256: string }): ActivityRecord {
	const startTime = toIso(activity.startTime);
	return {
		id: activity.labelId,
		source: "coros",
		labelId: activity.labelId,
		sportType: activity.sportType,
		sport: sportName(activity.sportType),
		name: activity.name ?? null,
		startTime,
		date: localDate(startTime),
		distanceM: activity.distance ?? null,
		durationS: activity.totalTime ?? null,
		workoutS: activity.workoutTime ?? null,
		avgHr: activity.avgHr ?? null,
		ascentM: activity.ascent ?? null,
		calories: activity.calorie ?? null,
		trainingLoad: activity.trainingLoad ?? null,
		device: activity.device ?? null,
		r2Key: file.key,
		bytes: file.bytes,
		sha256: file.sha256,
		syncedAt: new Date().toISOString(),
	};
}

async function loginClient(): Promise<CorosClient> {
	const account = secret("COROS_ACCOUNT");
	const password = secret("COROS_PASSWORD");
	if (!account || !password) {
		throw new Error("COROS_ACCOUNT and COROS_PASSWORD secrets are not set");
	}
	const client = new CorosClient(region(), account, password);
	const cached = await env.COROS_KV.get(TOKEN_KEY);
	if (cached) {
		client.setToken(cached);
		return client;
	}
	const token = await client.login();
	await env.COROS_KV.put(TOKEN_KEY, token, { expirationTtl: 60 * 60 * 24 * 7 });
	return client;
}

async function listFitKeys(): Promise<Set<string>> {
	const keys = new Set<string>();
	let cursor: string | undefined;
	do {
		const page = await env.COROS_BUCKET.list({ prefix: "fit/", cursor, limit: 1000 });
		for (const object of page.objects) keys.add(object.key);
		cursor = page.truncated ? page.cursor : undefined;
	} while (cursor);
	return keys;
}

function matchLocal(activity: CorosActivity, locals: ActivityRecord[]): ActivityRecord | undefined {
	const start = activity.startTime ? activity.startTime * 1000 : null;
	if (!start) return undefined;
	const candidates = locals.filter((item) => {
		if (item.source !== "local" || !item.startTime) return false;
		return Math.abs(new Date(item.startTime).getTime() - start) <= 5000;
	});
	candidates.sort((a, b) => Math.abs((a.distanceM ?? 0) - (activity.distance ?? 0)) - Math.abs((b.distanceM ?? 0) - (activity.distance ?? 0)));
	return candidates[0];
}

async function syncOnce(): Promise<SyncStatus> {
	const startedAt = new Date().toISOString();
	const limit = Math.max(1, Number(env.SYNC_LIMIT) || 20);
	let downloaded = 0;
	let skipped = 0;
	let failed = 0;
	try {
		const client = await loginClient();
		let remote;
		try {
			remote = await client.listActivities();
		} catch (error) {
			await env.COROS_KV.delete(TOKEN_KEY);
			const token = await client.login();
			await env.COROS_KV.put(TOKEN_KEY, token, { expirationTtl: 60 * 60 * 24 * 7 });
			remote = await client.listActivities();
		}
		const catalog = await loadCatalog();
		const trackIndex = await loadTracks();
		const tracks = { ...trackIndex.tracks };
		let tracksChanged = false;
		const byId = new Map(catalog.activities.map((item) => [item.id, item]));
		const locals = catalog.activities.filter((item) => item.source === "local");
		const fitKeys = await listFitKeys();
		const missing: CorosActivity[] = [];

		for (const activity of remote) {
			if (byId.has(activity.labelId)) {
				skipped += 1;
				continue;
			}
			const local = matchLocal(activity, locals);
			if (local) {
				const movedKey = `fit/${activity.labelId}.fit`;
				const key = fitKeys.has(movedKey) ? movedKey : local.r2Key;
				const record = fromCoros(activity, { key, bytes: local.bytes, sha256: local.sha256 });
				if (local.best) record.best = local.best;
				byId.delete(local.id);
				byId.set(record.id, record);
				locals.splice(locals.indexOf(local), 1);
				skipped += 1;
				continue;
			}
			missing.push(activity);
		}

		for (const activity of missing.slice(0, limit)) {
			try {
				const bytes = await client.downloadFit(activity.labelId, activity.sportType);
				const key = `fit/${activity.labelId}.fit`;
				const digest = await sha256Hex(bytes);
				await env.COROS_BUCKET.put(key, bytes, {
					httpMetadata: { contentType: "application/octet-stream" },
				});
				const record = fromCoros(activity, { key, bytes: bytes.byteLength, sha256: digest });
				if (record.sport === "running" && record.startTime) {
					const shape = trackFromFit(bytes);
					if (shape) {
						tracks[record.startTime] = shape;
						tracksChanged = true;
					}
				}
				byId.set(record.id, record);
				downloaded += 1;
			} catch (error) {
				failed += 1;
				console.error(JSON.stringify({ event: "fit_download_failed", labelId: activity.labelId, error: String(error) }));
			}
		}

		const saved = await saveCatalog([...byId.values()]);
		if (tracksChanged) await saveTracks(tracks);
		const status: SyncStatus = {
			ok: failed === 0,
			startedAt,
			finishedAt: new Date().toISOString(),
			listed: remote.length,
			downloaded,
			skipped,
			failed,
			remaining: Math.max(0, missing.length - downloaded),
		};
		await writeJson(STATUS_KEY, status);
		console.log(JSON.stringify({ event: "coros_sync", ...status, catalog: saved.activityCount }));
		return status;
	} catch (error) {
		const status: SyncStatus = {
			ok: false,
			startedAt,
			finishedAt: new Date().toISOString(),
			listed: 0,
			downloaded,
			skipped,
			failed,
			remaining: 0,
			error: error instanceof Error ? error.message : String(error),
		};
		await writeJson(STATUS_KEY, status);
		console.error(JSON.stringify({ event: "coros_sync_failed", error: status.error }));
		return status;
	}
}

export default {
	async fetch(request: Request): Promise<Response> {
		const url = new URL(request.url);
		if (url.pathname === "/health") return json({ ok: true });
		if (request.method === "GET" && (url.pathname === "/summary" || url.pathname === "/running/activities.json")) {
			const [catalog, trackIndex] = await Promise.all([loadCatalog(), loadTracks()]);
			return json(publicSummary(catalog, trackIndex.tracks), 200, {
				"Cache-Control": "public, max-age=300",
				"Access-Control-Allow-Origin": "*",
			});
		}
		if (!authorized(request)) return json({ error: "unauthorized" }, 401);

		if (url.pathname === "/status" && request.method === "GET") {
			const [status, catalog] = await Promise.all([readJson<SyncStatus>(STATUS_KEY), loadCatalog()]);
			return json({ status, activityCount: catalog.activityCount, updatedAt: catalog.updatedAt });
		}
		if (url.pathname === "/sync" && request.method === "POST") {
			return json(await syncOnce());
		}
		if (url.pathname === "/activities" && request.method === "GET") {
			return json(await loadCatalog());
		}
		if (url.pathname.startsWith("/fit/") && request.method === "GET") {
			const id = decodeURIComponent(url.pathname.slice("/fit/".length));
			const catalog = await loadCatalog();
			const activity = catalog.activities.find((item) => item.id === id);
			if (!activity) return json({ error: "not found" }, 404);
			const object = (await env.COROS_BUCKET.get(activity.r2Key))
				?? (activity.labelId ? await env.COROS_BUCKET.get(`fit/${activity.labelId}.fit`) : null)
				?? (activity.sha256 ? await env.COROS_BUCKET.get(`fit/local/${activity.sha256}.fit`) : null);
			if (!object) return json({ error: "missing file" }, 404);
			return new Response(object.body, {
				headers: {
					"Content-Type": "application/octet-stream",
					"Content-Disposition": `attachment; filename="${activity.id}.fit"`,
				},
			});
		}
		return json({ error: "not found" }, 404);
	},

	async scheduled(): Promise<void> {
		await syncOnce();
	},
} satisfies ExportedHandler<Env>;
