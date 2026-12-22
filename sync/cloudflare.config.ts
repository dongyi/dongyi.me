import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "coros-sync",
		compatibilityDate: "2026-12-21",
		compatibilityFlags: ["nodejs_compat"],
		entrypoint,
		workersDev: true,
		domains: ["coros-sync.dongyi.me"],
		triggers: [
			triggers.scheduled({ schedule: "0 4 * * *" }),
			triggers.fetch({ pattern: "dongyi.me/running/activities.json", zone: "dongyi.me" }),
		],
		observability: {
			enabled: true,
			logs: { enabled: true },
			traces: { enabled: true },
		},
		env: {
			COROS_BUCKET: bindings.r2({ name: "dongyi-coros" }),
			COROS_KV: bindings.kv({ id: "be8ec05a11fa464a8f5607c947782df6" }),
			COROS_REGION: bindings.text("cn"),
			SYNC_LIMIT: bindings.text("5"),
		},
	},
});
