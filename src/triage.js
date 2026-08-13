import crypto from "node:crypto";

export function prepareCandidates(items, config, now = new Date()) {
  const cutoff = now.getTime() - config.lookbackHours * 60 * 60 * 1000;
  const filtered = items.filter((item) => {
    if (!item.publishedAt) return true;
    return new Date(item.publishedAt).getTime() >= cutoff;
  });

  const deduped = deduplicateItems(filtered);
  return deduped
    .map((item) => scoreItem(item, config, now))
    .sort((a, b) => b.score - a.score)
    .slice(0, config.maxItems);
}

export function deduplicateItems(items) {
  const seenUrls = new Set();
  const seenTitles = new Set();
  const output = [];

  for (const item of items) {
    const normalizedUrl = canonicalizeUrl(item.url);
    const normalizedTitle = normalizeTitle(item.title);
    if (normalizedUrl && seenUrls.has(normalizedUrl)) continue;
    if (normalizedTitle && seenTitles.has(normalizedTitle)) continue;
    if (normalizedUrl) seenUrls.add(normalizedUrl);
    if (normalizedTitle) seenTitles.add(normalizedTitle);
    output.push({
      ...item,
      fingerprint: crypto
        .createHash("sha1")
        .update(`${normalizedTitle}|${normalizedUrl}`)
        .digest("hex")
        .slice(0, 16),
    });
  }

  return output;
}

export function scoreItem(item, config, now = new Date()) {
  const contentText = `${item.title} ${item.summary}`;
  const topicMatches = config.topics.filter((topic) => matchesTopic(contentText, topic));
  const topicScore = topicMatches.length === 0
    ? 0
    : Math.min(60, 25 + (topicMatches.length - 1) * 12);
  const sourceAffinity = config.topics.filter((topic) =>
    (item.sourceTags || []).some((tag) => normalizeSearchText(tag) === normalizeSearchText(topic)),
  ).length;

  let freshnessScore = 8;
  if (item.publishedAt) {
    const ageHours = Math.max(0, (now.getTime() - new Date(item.publishedAt).getTime()) / 3600000);
    freshnessScore = Math.max(0, 24 - ageHours) * (20 / 24);
  }

  const engagementRaw = Number(item.engagement?.score || 0) + Number(item.engagement?.comments || 0) * 1.5;
  const engagementScore = Math.min(12, Math.log10(engagementRaw + 1) * 5);
  const sourceScore = Math.min(10, Number(item.sourceWeight || 1) * 5 + Math.min(3, sourceAffinity * 1.5));
  const specificityScore = Math.min(4, Math.max(0, item.title.length - 24) / 15);
  const rawScore = topicScore + freshnessScore + engagementScore + sourceScore + specificityScore;
  const score = round(topicMatches.length === 0 ? rawScore * 0.25 : rawScore);

  return {
    ...item,
    score,
    scoreBreakdown: {
      topic: round(topicScore),
      freshness: round(freshnessScore),
      engagement: round(engagementScore),
      source: round(sourceScore),
      specificity: round(specificityScore),
    },
    matchedTopics: topicMatches,
    reason: buildReason(topicMatches, item, freshnessScore),
  };
}

export function classifyCandidates(candidates, config) {
  const relevant = candidates.filter((item) => item.matchedTopics.length > 0);
  const mustRead = relevant
    .filter((item) => item.score >= 35)
    .slice(0, config.mustReadCount)
    .map((item) => ({ ...item, tier: "MUST_READ" }));
  const mustIds = new Set(mustRead.map((item) => item.fingerprint));
  const quickRead = relevant
    .filter((item) => !mustIds.has(item.fingerprint) && item.score >= 22)
    .slice(0, config.quickReadCount)
    .map((item) => ({ ...item, tier: "QUICK_READ" }));
  const selectedIds = new Set([...mustRead, ...quickRead].map((item) => item.fingerprint));
  const skipped = candidates
    .filter((item) => !selectedIds.has(item.fingerprint))
    .map((item) => ({ ...item, tier: "SKIP" }));

  return { mustRead, quickRead, skipped };
}

export async function applyLlmReview(classified, config, env = process.env, fetchImpl = fetch) {
  if (!config.llm.enabled) {
    return { classified, llm: { used: false, reason: "disabled" } };
  }

  const apiKey = env[config.llm.apiKeyEnv];
  if (!apiKey) {
    return { classified, llm: { used: false, reason: `missing ${config.llm.apiKeyEnv}` } };
  }

  const baseUrl = (env[config.llm.baseUrlEnv] || config.llm.defaultBaseUrl).replace(/\/$/, "");
  const model = env[config.llm.modelEnv] || config.llm.defaultModel;
  const candidates = [...classified.mustRead, ...classified.quickRead, ...classified.skipped]
    .slice(0, config.mustReadCount + config.quickReadCount + 20)
    .map((item) => ({
      fingerprint: item.fingerprint,
      title: item.title,
      summary: item.summary.slice(0, 400),
      source: item.sourceLabel,
      score: item.score,
      matchedTopics: item.matchedTopics,
    }));

  if (candidates.length === 0) {
    return { classified, llm: { used: false, reason: "no candidates" } };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.llm.timeoutMs);
  try {
    const response = await fetchImpl(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: "You are an exacting intelligence editor. Return valid JSON only. Never invent facts not present in the supplied items.",
          },
          {
            role: "user",
            content: JSON.stringify({
              task: "Re-rank the supplied items for a daily brief and assign MUST_READ, QUICK_READ, or SKIP. Keep every supplied fingerprint exactly once. Add a concise why and one actionable contentAngle for MUST_READ items. Respect the requested counts as closely as possible.",
              language: config.language,
              topics: config.topics,
              mustReadCount: config.mustReadCount,
              quickReadCount: config.quickReadCount,
              items: candidates,
              outputSchema: {
                items: [{ fingerprint: "string", tier: "MUST_READ|QUICK_READ|SKIP", why: "string", contentAngle: "string" }],
              },
            }),
          },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return { classified, llm: { used: false, reason: `LLM HTTP ${response.status}` } };
    }

    let payload;
    try {
      payload = await response.json();
    } catch (error) {
      if (error.name === "AbortError") throw error;
      return { classified, llm: { used: false, reason: "invalid LLM response" } };
    }
    const text = payload?.choices?.[0]?.message?.content;
    if (typeof text !== "string") {
      return { classified, llm: { used: false, reason: "invalid LLM response" } };
    }

    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { classified, llm: { used: false, reason: "invalid LLM response" } };
    }
    if (!isCompleteLlmReview(parsed?.items, candidates)) {
      return { classified, llm: { used: false, reason: "invalid LLM review" } };
    }

    const reviewed = mergeLlmReview(classified, parsed.items, config);
    return { classified: reviewed, llm: { used: true, model } };
  } catch (error) {
    return {
      classified,
      // Avoid surfacing transport errors because they can contain the endpoint or credentials.
      llm: { used: false, reason: error.name === "AbortError" ? "timeout" : "LLM request failed" },
    };
  } finally {
    clearTimeout(timeout);
  }
}

function isCompleteLlmReview(reviewItems, candidates) {
  if (!Array.isArray(reviewItems) || reviewItems.length !== candidates.length) return false;
  const expected = new Set(candidates.map((item) => item.fingerprint));
  if (expected.size !== candidates.length) return false;

  const seen = new Set();
  for (const item of reviewItems) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    if (typeof item.fingerprint !== "string" || !expected.has(item.fingerprint) || seen.has(item.fingerprint)) {
      return false;
    }
    if (!["MUST_READ", "QUICK_READ", "SKIP"].includes(item.tier)) return false;
    seen.add(item.fingerprint);
  }
  return seen.size === expected.size;
}

function mergeLlmReview(classified, reviewItems, config) {
  const all = [...classified.mustRead, ...classified.quickRead, ...classified.skipped];
  const reviewMap = new Map(
    reviewItems
      .filter((item) => item && typeof item.fingerprint === "string")
      .map((item) => [item.fingerprint, item]),
  );

  const reviewed = all.map((item) => {
    const review = reviewMap.get(item.fingerprint);
    const tier = ["MUST_READ", "QUICK_READ", "SKIP"].includes(review?.tier) ? review.tier : item.tier;
    return {
      ...item,
      tier,
      reason: String(review?.why || item.reason).trim(),
      contentAngle: String(review?.contentAngle || "").trim(),
    };
  });

  const rank = { MUST_READ: 0, QUICK_READ: 1, SKIP: 2 };
  reviewed.sort((a, b) => rank[a.tier] - rank[b.tier] || b.score - a.score);

  const mustRead = reviewed
    .filter((item) => item.tier === "MUST_READ")
    .slice(0, config.mustReadCount)
    .map((item) => ({ ...item, tier: "MUST_READ" }));
  const mustIds = new Set(mustRead.map((item) => item.fingerprint));
  const quickRead = reviewed
    .filter((item) => item.tier === "QUICK_READ" && !mustIds.has(item.fingerprint))
    .slice(0, config.quickReadCount)
    .map((item) => ({ ...item, tier: "QUICK_READ" }));
  const selectedIds = new Set([...mustRead, ...quickRead].map((item) => item.fingerprint));
  const skipped = reviewed
    .filter((item) => !selectedIds.has(item.fingerprint))
    .map((item) => ({ ...item, tier: "SKIP" }));

  return { mustRead, quickRead, skipped };
}

function canonicalizeUrl(value) {
  try {
    const url = new URL(value);
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|ref$|source$|spm$)/i.test(key)) url.searchParams.delete(key);
    }
    return `${url.hostname.toLowerCase()}${url.pathname.replace(/\/$/, "")}${url.search}`;
  } catch {
    return String(value || "").trim().toLowerCase();
  }
}

function normalizeTitle(value) {
  return normalizeSearchText(value);
}

function matchesTopic(content, topic) {
  const normalizedContent = normalizeSearchText(content);
  const normalizedTopic = normalizeSearchText(topic);
  if (!normalizedTopic) return false;
  if (/[^\x00-\x7F]/.test(normalizedTopic)) return normalizedContent.includes(normalizedTopic);
  if (` ${normalizedContent} `.includes(` ${normalizedTopic} `)) return true;

  const topicTokens = normalizedTopic.split(" ");
  if (topicTokens.length !== 1 || normalizedTopic.length < 4) return false;
  return normalizedContent
    .split(" ")
    .some((token) => token === normalizedTopic || new RegExp(`^${escapeRegex(normalizedTopic)}\\d`).test(token));
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeSearchText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildReason(topicMatches, item, freshnessScore) {
  const parts = [];
  if (topicMatches.length) parts.push(`匹配主题：${topicMatches.join("、")}`);
  if (freshnessScore >= 15) parts.push("时效性高");
  if (Number(item.engagement?.score || 0) > 50 || Number(item.engagement?.comments || 0) > 30) parts.push("公开互动较高");
  if (parts.length === 0) parts.push("来源权重和内容具体度较高");
  return parts.join("；");
}

function round(value) {
  return Math.round(value * 10) / 10;
}
