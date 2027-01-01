import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { testApiConnection } from "../src/api-test.ts";

describe("testApiConnection (#26)", () => {
	it("returns config error when apiUrl, apiKey, or model is missing", async () => {
		const missingUrl = await testApiConnection({ apiUrl: "", apiKey: "sk-1", model: "gpt-4o-mini" });
		assert.equal(missingUrl.ok, false);

		const missingKey = await testApiConnection({
			apiUrl: "https://api.example.com/v1/chat/completions",
			apiKey: "   ",
			model: "gpt-4o-mini",
		});
		assert.equal(missingKey.ok, false);

		const missingModel = await testApiConnection({
			apiUrl: "https://api.example.com/v1/chat/completions",
			apiKey: "sk-1",
			model: "",
		});
		assert.equal(missingModel.ok, false);
	});

	it("succeeds with latency and reply on valid OpenAI-compatible 200 response", async () => {
		let captured = null;
		const res = await testApiConnection(
			{ apiUrl: "https://api.example.com/v1/chat/completions", apiKey: "sk-test", model: "gpt-4o-mini" },
			async (req) => {
				captured = req;
				return {
					status: 200,
					text: JSON.stringify({ choices: [{ message: { content: "OK" } }] }),
					json: { choices: [{ message: { content: "OK" } }] },
				};
			}
		);
		assert.equal(res.ok, true);
		assert.equal(res.reply, "OK");
		assert.ok(res.latencyMs >= 0);
		assert.equal(captured?.url, "https://api.example.com/v1/chat/completions");
		assert.equal(captured?.headers?.Authorization, "Bearer sk-test");
		assert.equal(captured?.throw, false);
	});

	it("reports HTTP error status and API error message on non-2xx response", async () => {
		const res = await testApiConnection(
			{ apiUrl: "https://api.example.com/v1/chat/completions", apiKey: "sk-bad", model: "gpt-4o-mini" },
			async () => ({
				status: 401,
				text: JSON.stringify({ error: { message: "Incorrect API key provided" } }),
				json: { error: { message: "Incorrect API key provided" } },
			})
		);
		assert.equal(res.ok, false);
		assert.match(res.error, /401/);
		assert.match(res.error, /Incorrect API key provided/);
	});

	it("reports error when response lacks choices[0].message.content", async () => {
		const res = await testApiConnection(
			{ apiUrl: "https://api.example.com/v1/chat/completions", apiKey: "sk-test", model: "gpt-4o-mini" },
			async () => ({
				status: 200,
				text: "{}",
				json: {},
			})
		);
		assert.equal(res.ok, false);
	});

	it("catches network/transport errors cleanly", async () => {
		const res = await testApiConnection(
			{ apiUrl: "https://api.example.com/v1/chat/completions", apiKey: "sk-test", model: "gpt-4o-mini" },
			async () => {
				throw new Error("ECONNREFUSED");
			}
		);
		assert.equal(res.ok, false);
		assert.match(res.error, /ECONNREFUSED/);
	});
});
