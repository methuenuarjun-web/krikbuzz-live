import { config } from '../config.js';

export function isLLMConfigured() {
  return Boolean(config.llm.provider && config.llm.apiKey);
}

/**
 * Provider-agnostic LLM text generator using native fetch (Node 20+).
 * Supports: gemini | groq | openrouter | openai
 * Returns null gracefully on timeout, missing key, or provider error so callers
 * can fall back to deterministic grounded logic without crashing or blocking.
 */
export async function generateText({ system, prompt, maxTokens = 160, temperature = 0.2, jsonMode = false }) {
  if (!isLLMConfigured()) return null;

  const { provider, apiKey, model, baseUrl, timeoutMs } = config.llm;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (provider === 'gemini') {
      const targetModel = model || 'gemini-2.0-flash';
      const url = `${baseUrl || 'https://generativelanguage.googleapis.com'}/v1beta/models/${targetModel}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const body = {
        systemInstruction: system ? { parts: [{ text: system }] } : undefined,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          maxOutputTokens: maxTokens,
          temperature,
          ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
        },
      };

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const data = await res.json();
      return data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
    }

    // OpenAI-compatible providers: groq, openrouter, openai
    let url = baseUrl;
    let defaultModel = model;
    if (provider === 'groq') {
      url = url || 'https://api.groq.com/openai/v1/chat/completions';
      defaultModel = defaultModel || 'llama-3.1-8b-instant';
    } else if (provider === 'openrouter') {
      url = url || 'https://openrouter.ai/api/v1/chat/completions';
      defaultModel = defaultModel || 'google/gemini-2.0-flash-001';
    } else if (provider === 'openai') {
      url = url || 'https://api.openai.com/v1/chat/completions';
      defaultModel = defaultModel || 'gpt-4o-mini';
    } else {
      return null;
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: defaultModel,
        messages: [
          ...(system ? [{ role: 'system', content: system }] : []),
          { role: 'user', content: prompt },
        ],
        max_tokens: maxTokens,
        temperature,
        ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal: controller.signal,
    });

    if (!res.ok) return null;
    const data = await res.json();
    return data?.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
