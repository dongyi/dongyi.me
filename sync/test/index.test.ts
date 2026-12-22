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
	expect(JSON.stringify(body)).not.toMatch(/r2Key|sha256|fit\//);
});
