import type { RequestUrlParam, RequestUrlResponse } from "obsidian";

export interface ApiTestConfig {
	apiUrl: string;
	apiKey: string;
	model: string;
}

export type ApiRequester = (
	request: RequestUrlParam
) => Promise<Pick<RequestUrlResponse, "status" | "text" | "json">>;

export type ApiTestResult =
	| { ok: true; latencyMs: number; reply: string }
	| { ok: false; latencyMs: number; error: string };

function extractErrorDetail(res: Pick<RequestUrlResponse, "status" | "text" | "json">): string {
	try {
		const data = res.json as { error?: { message?: unknown }; message?: unknown } | undefined;
		if (typeof data?.error?.message === "string" && data.error.message.trim()) {
			return data.error.message.trim();
		}
		if (typeof data?.message === "string" && data.message.trim()) {
			return data.message.trim();
		}
	} catch {
		// Fall back to raw response text
	}
	const raw = (res.text || "").trim();
	return raw.length > 200 ? `${raw.slice(0, 200)}...` : raw;
}

export async function testApiConnection(
	config: ApiTestConfig,
	requester?: ApiRequester
): Promise<ApiTestResult> {
	const startedAt = Date.now();
	const apiUrl = config.apiUrl.trim();
	const apiKey = config.apiKey.trim();
	const model = config.model.trim();

	if (!apiUrl) {
		return { ok: false, latencyMs: 0, error: "API URL 未配置" };
	}
	if (!apiKey) {
		return { ok: false, latencyMs: 0, error: "API Key 未配置" };
	}
	if (!model) {
		return { ok: false, latencyMs: 0, error: "模型名称未配置" };
	}
	if (!requester) {
		return { ok: false, latencyMs: 0, error: "未提供网络请求客户端" };
	}

	try {
		const res = await requester({
			url: apiUrl,
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${apiKey}`,
			},
			body: JSON.stringify({
				model,
				messages: [{ role: "user", content: "Reply with OK." }],
				max_tokens: 16,
				temperature: 0,
				stream: false,
			}),
			throw: false,
		});

		const latencyMs = Date.now() - startedAt;

		if (res.status < 200 || res.status >= 300) {
			const detail = extractErrorDetail(res);
			return {
				ok: false,
				latencyMs,
				error: detail ? `HTTP ${res.status}: ${detail}` : `HTTP ${res.status}`,
			};
		}

		let content: unknown;
		try {
			const data = res.json as { choices?: Array<{ message?: { content?: unknown } }> } | undefined;
			content = data?.choices?.[0]?.message?.content;
		} catch {
			return { ok: false, latencyMs, error: "响应不是有效的 JSON 格式" };
		}

		if (typeof content !== "string") {
			return { ok: false, latencyMs, error: "响应缺少 choices[0].message.content" };
		}

		return { ok: true, latencyMs, reply: content.trim() };
	} catch (err) {
		const latencyMs = Date.now() - startedAt;
		const message = err instanceof Error ? err.message : String(err);
		return { ok: false, latencyMs, error: message };
	}
}
