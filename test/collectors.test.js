import test from "node:test";
import assert from "node:assert/strict";
import { parseXmlFeed, collectSource } from "../src/collectors.js";

test("parseXmlFeed parses RSS items", () => {
  const xml = `<?xml version="1.0"?><rss><channel><item><title><![CDATA[AI &amp; commerce]]></title><link>https://example.com/a</link><description><![CDATA[<p>Useful summary</p>]]></description><pubDate>Sun, 12 Jul 2026 07:00:00 GMT</pubDate></item></channel></rss>`;
  const items = parseXmlFeed(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "AI & commerce");
  assert.equal(items[0].url, "https://example.com/a");
  assert.equal(items[0].summary, "Useful summary");
  assert.match(items[0].publishedAt, /^2026-07-12T07:00:00/);
});

test("parseXmlFeed parses Atom entries and alternate links", () => {
  const xml = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><id>abc</id><title>Agent release</title><link rel="alternate" href="https://example.com/agent"/><summary>Release notes</summary><updated>2026-07-12T08:00:00Z</updated></entry></feed>`;
  const items = parseXmlFeed(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].id, "abc");
  assert.equal(items[0].url, "https://example.com/agent");
});

test("parseXmlFeed accepts RSS links wrapped in CDATA", () => {
  const xml = `<?xml version="1.0"?><rss><channel><item><title>CDATA link</title><link><![CDATA[https://example.com/cdata?x=1&amp;y=2]]></link></item></channel></rss>`;
  const items = parseXmlFeed(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].url, "https://example.com/cdata?x=1&y=2");
});

test("parseXmlFeed prefers Atom alternate links regardless of attribute order", () => {
  const xml = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><id>abc</id><title>Ordered attributes</title><link href="https://example.com/self" rel="self"/><link href="https://example.com/article" rel="alternate"/></entry></feed>`;
  const items = parseXmlFeed(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].url, "https://example.com/article");
});

test("collectSource uses a configured fallback feed after a primary failure", async () => {
  const xml = `<?xml version="1.0"?><rss><channel><item><title>Fallback item</title><link>https://example.com/item</link></item></channel></rss>`;
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(String(url));
    if (String(url).includes("primary")) throw new TypeError("fetch failed", { cause: { code: "TEST_TIMEOUT" } });
    return new Response(xml, { status: 200, headers: { "content-type": "application/rss+xml" } });
  };
  const items = await collectSource({
    id: "feed",
    label: "Feed",
    type: "rss",
    url: "https://primary.example/feed",
    fallbackUrls: ["https://fallback.example/feed"],
    headers: {},
    tags: [],
    weight: 1,
    limit: 10,
  }, { fetchImpl, timeoutMs: 1000 });

  assert.deepEqual(calls, ["https://primary.example/feed", "https://fallback.example/feed"]);
  assert.equal(items.length, 1);
  assert.equal(items[0].collectedFrom, "https://fallback.example/feed");
});
