import { readFile } from "node:fs/promises";
import path from "node:path";

const ALLOWED_SOURCE_TYPES = new Set(["hackernews", "rss", "atom", "reddit", "arxiv"]);

export async function loadConfig(configPath) {
  const absolute = path.resolve(configPath);
  const raw = await readFile(absolute, "utf8");
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`Invalid JSON in ${absolute}: ${error.message}`);
  }
  return normalizeConfig(parsed, absolute);
}

export function normalizeConfig(input, sourcePath = "<memory>") {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error(`Configuration at ${sourcePath} must be a JSON object.`);
  }

  if (!Array.isArray(input.topics) || input.topics.length === 0) {
    throw new Error(`Configuration at ${sourcePath} must include at least one topic.`);
  }
  const topics = input.topics.map((value, index) => {
    if (typeof value !== "string") {
      throw new Error(`Topic #${index + 1} in configuration at ${sourcePath} must be a string.`);
    }
    const topic = value.trim();
    if (!topic) {
      throw new Error(`Topic #${index + 1} in configuration at ${sourcePath} must not be empty.`);
    }
    return topic;
  });

  if (!Array.isArray(input.sources) || input.sources.length === 0) {
    throw new Error(`Configuration at ${sourcePath} must include at least one source.`);
  }

  const ids = new Set();
  const sources = input.sources.map((source, index) => normalizeSource(source, index, ids));
  if (!sources.some((source) => source.enabled)) {
    throw new Error(`Configuration at ${sourcePath} must include at least one enabled source.`);
  }

  return {
    name: String(input.name || "BossAI Daily Intelligence Brief"),
    language: input.language === "en" ? "en" : "zh-CN",
    timezone: String(input.timezone || "Asia/Shanghai"),
    lookbackHours: normalizeNumber(input.lookbackHours, 24, "lookbackHours", 1, 168, true),
    maxItems: normalizeNumber(input.maxItems, 60, "maxItems", 5, 500, true),
    mustReadCount: normalizeNumber(input.mustReadCount, 5, "mustReadCount", 1, 30, true),
    quickReadCount: normalizeNumber(input.quickReadCount, 12, "quickReadCount", 1, 100, true),
    includeSkipped: input.includeSkipped !== false,
    topics,
    sources,
    llm: normalizeLlm(input.llm),
    notification: normalizeNotification(input.notification),
  };
}

function normalizeSource(source, index, ids) {
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    throw new Error(`Source #${index + 1} must be an object.`);
  }
  const id = String(source.id || "").trim();
  if (!id) throw new Error(`Source #${index + 1} is missing id.`);
  if (ids.has(id)) throw new Error(`Duplicate source id: ${id}`);
  ids.add(id);

  const type = String(source.type || "").toLowerCase();
  if (!ALLOWED_SOURCE_TYPES.has(type)) {
    throw new Error(`Source ${id} has unsupported type: ${type}`);
  }

  const url = normalizeHttpUrl(source.url, `Source ${id} url`, type !== "hackernews");
  const enabled = normalizeBoolean(source.enabled, true, `Source ${id} enabled`);

  return {
    id,
    label: String(source.label || id),
    type,
    url,
    enabled,
    weight: normalizeNumber(source.weight, 1, `Source ${id} weight`, 0.1, 5, false),
    limit: normalizeNumber(source.limit, type === "hackernews" ? 30 : 20, `Source ${id} limit`, 1, 100, true),
    tags: Array.isArray(source.tags)
      ? source.tags.map((value) => String(value).trim()).filter(Boolean)
      : [],
    fallbackUrls: normalizeFallbackUrls(source.fallbackUrls, id),
    headers: normalizeHeaders(source.headers),
  };
}

function normalizeHeaders(headers) {
  if (!headers || typeof headers !== "object" || Array.isArray(headers)) return {};
  return Object.fromEntries(
    Object.entries(headers)
      .filter(([key, value]) => key && value != null)
      .map(([key, value]) => [String(key), String(value)]),
  );
}

function normalizeLlm(value) {
  const input = value && typeof value === "object" ? value : {};
  return {
    enabled: input.enabled === true,
    baseUrlEnv: String(input.baseUrlEnv || "BOSSAI_LLM_BASE_URL"),
    apiKeyEnv: String(input.apiKeyEnv || "BOSSAI_LLM_API_KEY"),
    modelEnv: String(input.modelEnv || "BOSSAI_LLM_MODEL"),
    defaultBaseUrl: String(input.defaultBaseUrl || "https://api.openai.com/v1"),
    defaultModel: String(input.defaultModel || "gpt-4.1-mini"),
    timeoutMs: normalizeNumber(input.timeoutMs, 45000, "llm.timeoutMs", 5000, 120000, true),
  };
}

function normalizeNotification(value) {
  const input = value && typeof value === "object" ? value : {};
  return {
    enabled: input.enabled === true,
    webhookUrlEnv: String(input.webhookUrlEnv || "BOSSAI_BRIEF_WEBHOOK_URL"),
    timeoutMs: normalizeNumber(input.timeoutMs, 15000, "notification.timeoutMs", 1000, 60000, true),
  };
}

function normalizeFallbackUrls(value, sourceId) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new Error(`Source ${sourceId} fallbackUrls must be an array.`);
  }
  return value.map((url, index) => (
    normalizeHttpUrl(url, `Source ${sourceId} fallbackUrls[${index}]`, true)
  ));
}

function normalizeHttpUrl(value, label, required) {
  if (value === undefined) {
    if (required) throw new Error(`${label.replace(/ url$/, "")} requires url.`);
    return "";
  }
  if (typeof value !== "string") {
    throw new Error(`${label} must be an HTTP(S) URL string.`);
  }

  const normalized = value.trim();
  let url;
  try {
    url = new URL(normalized);
  } catch {
    throw new Error(`${label} must be a valid HTTP(S) URL.`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`${label} must use HTTP or HTTPS.`);
  }
  return normalized;
}

function normalizeBoolean(value, fallback, label) {
  if (value === undefined) return fallback;
  if (typeof value !== "boolean") {
    throw new Error(`${label} must be a boolean.`);
  }
  return value;
}

function normalizeNumber(value, fallback, label, min, max, integer) {
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`);
  }
  if (integer && !Number.isInteger(value)) {
    throw new Error(`${label} must be an integer.`);
  }
  if (value < min || value > max) {
    throw new Error(`${label} must be between ${min} and ${max}.`);
  }
  return value;
}
