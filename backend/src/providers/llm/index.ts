import { withProviderResilience } from "../../monitoring/telemetry";
import { MockLlmProvider } from "./mock";
import {
  buildExplainSystemPrompt,
  serializeExplainContext,
  type ExplainContext,
  type LlmProvider,
} from "./types";

export type { ExplainContext, LlmProvider };

export class AddisLlmProvider implements LlmProvider {
  readonly name = "addis-llm";

  async explainPlot(ctx: ExplainContext): Promise<string> {
    const apiKey = process.env.ADDIS_API_KEY;
    if (!apiKey) throw new Error("ADDIS_API_KEY missing");
    const base = (process.env.ADDIS_BASE_URL || "https://api.addisassistant.com").replace(/\/$/, "");

    const system = buildExplainSystemPrompt(ctx.language);
    const contextBlock = serializeExplainContext(ctx);
    const prompt = `${system}\n\nContext:\n${contextBlock}\n\nFarmer question: ${ctx.question}`;

    const res = await fetch(`${base}/api/v1/chat_generate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
      },
      body: JSON.stringify({
        prompt,
        target_language: ctx.language,
      }),
      signal: AbortSignal.timeout(25_000),
    });

    if (!res.ok) throw new Error(`Addis LLM failed (${res.status})`);
    const json = (await res.json()) as {
      response_text?: string;
      text?: string;
      data?: { response_text?: string };
      choices?: Array<{ message?: { content?: string } }>;
    };
    const answer =
      json.response_text ||
      json.data?.response_text ||
      json.text ||
      json.choices?.[0]?.message?.content;
    if (!answer) throw new Error("Addis LLM returned empty response");
    return answer.trim();
  }
}

export class OpenAiLlmProvider implements LlmProvider {
  readonly name = "openai-llm";

  async explainPlot(ctx: ExplainContext): Promise<string> {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) throw new Error("OPENAI_API_KEY missing");
    const baseUrl = process.env.OPENAI_BASE_URL || "https://api.openai.com/v1";
    const model = process.env.OPENAI_MODEL || "gpt-4o-mini";

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: buildExplainSystemPrompt(ctx.language) },
          {
            role: "user",
            content: `Context:\n${serializeExplainContext(ctx)}\n\nQuestion: ${ctx.question}`,
          },
        ],
        max_tokens: 220,
      }),
      signal: AbortSignal.timeout(20_000),
    });

    if (!res.ok) throw new Error(`OpenAI LLM failed (${res.status})`);
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content;
    if (!content) throw new Error("OpenAI LLM returned empty response");
    return content.trim();
  }
}

export function createLlmProvider(): LlmProvider {
  const mode = (process.env.LLM_PROVIDER || "mock").toLowerCase();
  const fallback = new MockLlmProvider();
  let primary: LlmProvider = fallback;
  if (mode === "addis" && process.env.ADDIS_API_KEY) {
    primary = new AddisLlmProvider();
  } else if (mode === "openai" && process.env.OPENAI_API_KEY) {
    primary = new OpenAiLlmProvider();
  }

  return {
    name: primary.name,
    explainPlot: (ctx) =>
      withProviderResilience({
        category: "llm",
        provider: primary.name,
        retries: primary === fallback ? 0 : 1,
        fn: () => primary.explainPlot(ctx),
        fallbackFn: primary === fallback ? undefined : () => fallback.explainPlot(ctx),
      }),
  };
}


