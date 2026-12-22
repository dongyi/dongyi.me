import { createHash } from "node:crypto";

const BASE_URL = {
	cn: "https://teamcnapi.coros.com",
	eu: "https://teameuapi.coros.com",
	en: "https://teamapi.coros.com",
} as const;

export type CorosRegion = keyof typeof BASE_URL;

export type CorosActivity = {
	labelId: string;
	sportType: number;
	name?: string | null;
	date?: number;
	distance?: number;
	totalTime?: number;
	workoutTime?: number;
	startTime?: number;
	endTime?: number;
	avgHr?: number;
	ascent?: number;
	calorie?: number;
	trainingLoad?: number;
	device?: string;
};

type Envelope<T> = { result?: string; message?: string; data?: T };

function md5Hex(value: string): string {
	return createHash("md5").update(value).digest("hex");
}

async function readEnvelope<T>(response: Response): Promise<T> {
	const text = await response.text();
	let body: Envelope<T>;
	try {
		body = JSON.parse(text) as Envelope<T>;
	} catch {
		throw new Error(`COROS returned non-JSON (${response.status})`);
	}
	if (body.result !== "0000" || body.data === undefined) {
		throw new Error(body.message || `COROS request failed (${body.result || response.status})`);
	}
	return body.data;
}

export class CorosClient {
	private token: string | undefined;

	constructor(
		private readonly region: CorosRegion,
		private readonly account: string,
		private readonly password: string,
	) {}

	get baseUrl(): string {
		return BASE_URL[this.region];
	}

	setToken(token: string | undefined): void {
		this.token = token;
	}

	getToken(): string | undefined {
		return this.token;
	}

	async login(): Promise<string> {
		const response = await fetch(`${this.baseUrl}/account/login`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				account: this.account,
				accountType: 2,
				pwd: md5Hex(this.password),
			}),
		});
		const data = await readEnvelope<{ accessToken?: string }>(response);
		if (!data.accessToken) throw new Error("COROS login did not return an access token");
		this.token = data.accessToken;
		return data.accessToken;
	}

	async listActivities(): Promise<CorosActivity[]> {
		if (!this.token) throw new Error("COROS client is not logged in");
		const activities: CorosActivity[] = [];
		for (let page = 1; page < 100; page++) {
			const url = new URL("/activity/query", this.baseUrl);
			url.searchParams.set("pageNumber", String(page));
			url.searchParams.set("size", "100");
			const response = await fetch(url, { headers: { accessToken: this.token } });
			const data = await readEnvelope<{ dataList?: CorosActivity[]; totalPage?: number }>(response);
			const batch = data.dataList ?? [];
			activities.push(...batch.filter((item) => item.labelId));
			if (!batch.length || batch.length < 100 || page >= (data.totalPage ?? page)) break;
		}
		return activities;
	}

	async downloadFit(labelId: string, sportType: number): Promise<Uint8Array> {
		if (!this.token) throw new Error("COROS client is not logged in");
		const url = new URL("/activity/detail/download", this.baseUrl);
		url.searchParams.set("labelId", labelId);
		url.searchParams.set("sportType", String(sportType));
		url.searchParams.set("fileType", "4");
		const response = await fetch(url, {
			method: "POST",
			headers: { accessToken: this.token },
		});
		const data = await readEnvelope<{ fileUrl?: string }>(response);
		if (!data.fileUrl) throw new Error(`No FIT URL for ${labelId}`);
		const file = await fetch(data.fileUrl);
		if (!file.ok) throw new Error(`FIT download failed for ${labelId}: ${file.status}`);
		return new Uint8Array(await file.arrayBuffer());
	}
}

export function sportName(sportType: number): string {
	if ([100, 101, 102, 103].includes(sportType)) return "running";
	if (sportType >= 200 && sportType < 300) return "cycling";
	if (sportType >= 300 && sportType < 400) return "swimming";
	if ([104, 105, 900].includes(sportType)) return "hiking";
	return "training";
}
