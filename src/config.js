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

  const topics = Array.isArray(input.topics)
    ? input.topics.map((value) => String(value).trim()).filter(Boolean)
    : [];
  if (topics.length === 0) {
    throw new Error(`Configuration at ${sourcePath} must include at least one topic.`);
  }

  if (!Array.isArray(input.sources) || input.sources.length === 0) {
    throw new Error(`Configuration at ${sourcePath} must include at least one source.`);
  }

  const ids = new Set();
  const sources = input.sources.map((source, index) => normalizeSource(source, index, ids));

  return {
    name: String(input.name || "BossAI Daily Intelligence Brief"),
    language: input.language === "en" ? "en" : "zh-CN",
    timezone: String(input.timezone || "Asia/Shanghai"),
    lookbackHours: clampNumber(input.lookbackHours, 24, 1, 168),
    maxItems: clampNumber(input.maxItems, 60, 5, 500),
    mustReadCount: clampNumber(input.mustReadCount, 5, 1, 30),
    quickReadCount: clampNumber(input.quickReadCount, 12, 1, 100),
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

  const url = String(source.url || "").trim();
  if (type !== "hackernews" && !url) {
    throw new Error(`Source ${id} requires url.`);
  }

  return {
    id,
    label: String(source.label || id),
    type,
    url,
    enabled: source.enabled !== false,
    weight: clampNumber(source.weight, 1, 0.1, 5),
    limit: clampNumber(source.limit, type === "hackernews" ? 30 : 20, 1, 100),
    tags: Array.isArray(source.tags)
      ? source.tags.map((value) => String(value).trim()).filter(Boolean)
      : [],
    fallbackUrls: Array.isArray(source.fallbackUrls)
      ? source.fallbackUrls.map((value) => String(value).trim()).filter(Boolean)
      : [],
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
    timeoutMs: clampNumber(input.timeoutMs, 45000, 5000, 120000),
  };
}

function normalizeNotification(value) {
  const input = value && typeof value === "object" ? value : {};
  return {
    enabled: input.enabled === true,
    webhookUrlEnv: String(input.webhookUrlEnv || "BOSSAI_BRIEF_WEBHOOK_URL"),
    timeoutMs: clampNumber(input.timeoutMs, 15000, 1000, 60000),
  };
}

function clampNumber(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}
