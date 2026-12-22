import { exports } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";

it("exposes a public health check", async () => {
	const response = await exports.default.fetch("https://example.com/health");
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ ok: true });
});

it("rejects unauthenticated catalog reads", async () => {
	const response = await exports.default.fetch("https://example.com/activities");
	expect(response.status).toBe(401);
});

it("serves a public running summary without private file keys", async () => {
	const response = await exports.default.fetch("https://example.com/running/activities.json");
	expect(response.status).toBe(200);
	const body = await response.json() as { activities: Array<Record<string, unknown>>; source: string };
	expect(body.source).toBe("cloudflare-r2");
	expect(JSON.stringify(body)).not.toMatch(/r2Key|sha256|fit\/|position_lat|position_long/);
	for (const activity of body.activities) {
		if (!activity.track) continue;
		expect(Array.isArray(activity.track)).toBe(true);
		for (const segment of activity.track as unknown[]) {
			expect(Array.isArray(segment)).toBe(true);
			for (const point of segment as unknown[]) {
				expect(Array.isArray(point)).toBe(true);
				expect((point as unknown[]).length).toBe(2);
				for (const value of point as unknown[]) {
					expect(typeof value).toBe("number");
					expect(value).toBeGreaterThanOrEqual(0);
					expect(value).toBeLessThanOrEqual(100);
				}
			}
		}
	}
});
