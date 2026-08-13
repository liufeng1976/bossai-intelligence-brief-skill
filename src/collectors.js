const DEFAULT_HEADERS = {
  "user-agent": "BossAI-Intelligence-Brief/0.1 (+https://github.com/liufeng1976)",
  accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, application/json, text/plain, */*",
};

export async function collectAll(config, options = {}) {
  const enabled = config.sources.filter((source) => source.enabled);
  const results = await Promise.all(
    enabled.map(async (source) => {
      try {
        const items = options.fixtureItems
          ? collectFixtureSource(source, options.fixtureItems)
          : await collectSource(source, options);
        return { source, ok: true, items, error: null };
      } catch (error) {
        return { source, ok: false, items: [], error: describeError(error) };
      }
    }),
  );

  return {
    items: results.flatMap((result) => result.items),
    sources: results.map((result) => ({
      id: result.source.id,
      label: result.source.label,
      type: result.source.type,
      ok: result.ok,
      itemCount: result.items.length,
      collectedFrom: result.items[0]?.collectedFrom || null,
      error: result.error,
    })),
  };
}

export async function collectSource(source, options = {}) {
  switch (source.type) {
    case "hackernews":
      return collectHackerNews(source, options);
    case "rss":
    case "atom":
    case "reddit":
    case "arxiv":
      return collectXmlFeed(source, options);
    default:
      throw new Error(`Unsupported source type: ${source.type}`);
  }
}

async function collectHackerNews(source, options) {
  const fetchImpl = options.fetchImpl || fetch;
  const listUrl = source.url || "https://hacker-news.firebaseio.com/v0/topstories.json";
  const ids = await fetchJson(fetchImpl, listUrl, source, options.timeoutMs);
  if (!Array.isArray(ids)) throw new Error("Hacker News top stories response is not an array.");

  const selected = ids.slice(0, source.limit);
  const stories = await mapWithConcurrency(selected, 8, async (id) => {
    const item = await fetchJson(
      fetchImpl,
      `https://hacker-news.firebaseio.com/v0/item/${id}.json`,
      source,
      options.timeoutMs,
    );
    if (!item || item.type !== "story" || !item.title) return null;
    return normalizeItem({
      id: `${source.id}:${item.id}`,
      source,
      title: item.title,
      url: item.url || `https://news.ycombinator.com/item?id=${item.id}`,
      summary: item.text || "",
      publishedAt: item.time ? new Date(item.time * 1000).toISOString() : null,
      engagement: {
        score: Number(item.score || 0),
        comments: Number(item.descendants || 0),
      },
    });
  });

  return stories.filter(Boolean);
}

async function collectXmlFeed(source, options) {
  const fetchImpl = options.fetchImpl || fetch;
  const urls = [source.url, ...(source.fallbackUrls || [])];
  const errors = [];

  for (const url of urls) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 20000);
    try {
      const response = await fetchImpl(url, {
        headers: { ...DEFAULT_HEADERS, ...source.headers },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
      const xml = await response.text();
      const entries = parseXmlFeed(xml).slice(0, source.limit);
      return entries.map((entry, index) => normalizeItem({
        id: `${source.id}:${entry.id || index}`,
        source,
        title: entry.title,
        url: entry.url,
        summary: entry.summary,
        publishedAt: entry.publishedAt,
        author: entry.author,
        engagement: {},
        collectedFrom: url,
      }));
    } catch (error) {
      const message = error.name === "AbortError" ? `Timed out fetching ${url}` : describeError(error);
      errors.push(`${url}: ${message}`);
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new Error(errors.join(" || "));
}

async function fetchJson(fetchImpl, url, source, timeoutMs = 20000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      headers: { ...DEFAULT_HEADERS, ...source.headers },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
    return await response.json();
  } catch (error) {
    if (error.name === "AbortError") throw new Error(`Timed out fetching ${url}`);
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export function parseXmlFeed(xml) {
  const itemBlocks = matchBlocks(xml, "item");
  const entryBlocks = itemBlocks.length > 0 ? itemBlocks : matchBlocks(xml, "entry");
  return entryBlocks
    .map((block) => {
      const title = decodeXml(stripTags(firstTag(block, "title"))).trim();
      const url = extractLink(block);
      const summary = decodeXml(
        stripTags(
          firstTag(block, "description") ||
          firstTag(block, "summary") ||
          firstTag(block, "content") ||
          firstTag(block, "content:encoded"),
        ),
      ).trim();
      const publishedAt = firstTag(block, "pubDate") || firstTag(block, "published") || firstTag(block, "updated");
      const author = decodeXml(stripTags(firstTag(block, "author") || firstTag(block, "dc:creator"))).trim();
      const id = decodeXml(stripTags(firstTag(block, "guid") || firstTag(block, "id"))).trim();
      if (!title || !url) return null;
      return {
        id,
        title,
        url: decodeXml(url.trim()),
        summary,
        publishedAt: toIsoDate(publishedAt),
        author,
      };
    })
    .filter(Boolean);
}

function collectFixtureSource(source, fixtureItems) {
  return fixtureItems
    .filter((item) => item.sourceId === source.id)
    .slice(0, source.limit)
    .map((item, index) => normalizeItem({
      id: item.id || `${source.id}:fixture:${index}`,
      source,
      title: item.title,
      url: item.url,
      summary: item.summary || "",
      publishedAt: item.publishedAt || new Date().toISOString(),
      author: item.author || "",
      engagement: item.engagement || {},
    }));
}

function normalizeItem({ id, source, title, url, summary, publishedAt, author, engagement, collectedFrom }) {
  return {
    id,
    sourceId: source.id,
    sourceLabel: source.label,
    sourceType: source.type,
    sourceWeight: source.weight,
    sourceTags: source.tags,
    collectedFrom: collectedFrom || source.url || "hackernews-api",
    title: normalizeWhitespace(decodeXml(stripTags(String(title || "")))),
    url: String(url || "").trim(),
    summary: normalizeWhitespace(decodeXml(stripTags(String(summary || "")))).slice(0, 1200),
    publishedAt: toIsoDate(publishedAt),
    author: normalizeWhitespace(String(author || "")),
    engagement: {
      score: Number(engagement?.score || 0),
      comments: Number(engagement?.comments || 0),
    },
  };
}

function matchBlocks(xml, tag) {
  const escaped = tag.replace(":", "\\:");
  const regex = new RegExp(`<${escaped}\\b[^>]*>([\\s\\S]*?)<\\/${escaped}>`, "gi");
  return [...String(xml || "").matchAll(regex)].map((match) => match[1]);
}

function firstTag(block, tag) {
  const escaped = tag.replace(":", "\\:");
  const regex = new RegExp(`<${escaped}\\b[^>]*>([\\s\\S]*?)<\\/${escaped}>`, "i");
  return block.match(regex)?.[1] || "";
}

function extractLink(block) {
  const rss = firstTag(block, "link");
  const rssUrl = stripCdata(rss).trim();
  if (rssUrl && !rssUrl.includes("<")) return rssUrl;

  const linkTags = [...block.matchAll(/<link\b[^>]*\/?\s*>/gi)].map((match) => match[0]);
  for (const tag of linkTags) {
    const rel = extractAttribute(tag, "rel").toLowerCase().split(/\s+/);
    const href = extractAttribute(tag, "href");
    if (href && rel.includes("alternate")) return href;
  }
  for (const tag of linkTags) {
    const href = extractAttribute(tag, "href");
    if (href) return href;
  }
  return "";
}

function extractAttribute(tag, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = String(tag || "").match(new RegExp(`\\b${escaped}\\s*=\\s*(["'])(.*?)\\1`, "i"));
  return match?.[2] || "";
}

function stripTags(value) {
  return stripCdata(String(value || ""))
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ");
}

function stripCdata(value) {
  return String(value || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
}

function decodeXml(value) {
  return String(value || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)));
}

function normalizeWhitespace(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function describeError(error) {
  const parts = [error?.message || String(error)];
  if (error?.cause?.code) parts.push(error.cause.code);
  if (error?.cause?.message && error.cause.message !== error?.message) parts.push(error.cause.message);
  return [...new Set(parts.filter(Boolean))].join(" | ");
}

function toIsoDate(value) {
  if (!value) return null;
  const date = new Date(String(value).trim());
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

async function mapWithConcurrency(values, concurrency, worker) {
  const results = new Array(values.length);
  let cursor = 0;
  async function run() {
    while (cursor < values.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(values[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, values.length) }, run));
  return results;
}
