import test from "node:test";
import assert from "node:assert/strict";
import { pushWebhook } from "../src/notifier.js";

const webhookUrl = "https://hooks.example/private/path?token=do-not-leak";

function notificationConfig(overrides = {}) {
  return {
    notification: {
      enabled: true,
      webhookUrlEnv: "TEST_WEBHOOK_URL",
      timeoutMs: 20,
      ...overrides,
    },
  };
}

test("pushWebhook skips delivery when notifications are disabled", async () => {
  const result = await pushWebhook(
    { title: "Brief" },
    notificationConfig({ enabled: false }),
    { TEST_WEBHOOK_URL: webhookUrl },
    async () => assert.fail("disabled webhook must not call fetch"),
  );

  assert.deepEqual(result, { attempted: false, ok: false, reason: "disabled" });
});

test("pushWebhook reports a missing configured environment variable", async () => {
  const result = await pushWebhook(
    { title: "Brief" },
    notificationConfig(),
    {},
    async () => assert.fail("webhook without a URL must not call fetch"),
  );

  assert.deepEqual(result, {
    attempted: false,
    ok: false,
    reason: "missing TEST_WEBHOOK_URL",
  });
});

test("pushWebhook posts JSON and reports a successful response", async () => {
  const payload = { title: "Brief", mustRead: 2 };
  let request;
  const result = await pushWebhook(payload, notificationConfig(), { TEST_WEBHOOK_URL: webhookUrl }, async (url, options) => {
    request = { url, options };
    return new Response(null, { status: 204 });
  });

  assert.deepEqual(result, { attempted: true, ok: true, status: 204 });
  assert.equal(request.url, webhookUrl);
  assert.equal(request.options.method, "POST");
  assert.equal(request.options.headers["content-type"], "application/json");
  assert.deepEqual(JSON.parse(request.options.body), payload);
  assert.equal(request.options.signal.aborted, false);
});

test("pushWebhook reports HTTP failure without exposing the webhook URL", async () => {
  const result = await pushWebhook(
    { title: "Brief" },
    notificationConfig(),
    { TEST_WEBHOOK_URL: webhookUrl },
    async () => new Response("no", { status: 503 }),
  );

  assert.deepEqual(result, { attempted: true, ok: false, reason: "Webhook HTTP 503" });
  assert.doesNotMatch(JSON.stringify(result), /hooks\.example|do-not-leak/);
});

test("pushWebhook times out without exposing the webhook URL", async () => {
  const fetchImpl = async (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => {
      reject(Object.assign(new Error(`Timed out while requesting ${webhookUrl}`), { name: "AbortError" }));
    }, { once: true });
  });

  const result = await pushWebhook(
    { title: "Brief" },
    notificationConfig({ timeoutMs: 5 }),
    { TEST_WEBHOOK_URL: webhookUrl },
    fetchImpl,
  );

  assert.deepEqual(result, { attempted: true, ok: false, reason: "timeout" });
  assert.doesNotMatch(JSON.stringify(result), /hooks\.example|do-not-leak/);
});

test("pushWebhook redacts URL-bearing transport errors", async () => {
  const result = await pushWebhook(
    { title: "Brief" },
    notificationConfig(),
    { TEST_WEBHOOK_URL: webhookUrl },
    async () => { throw new TypeError(`Unable to fetch ${webhookUrl}`); },
  );

  assert.deepEqual(result, { attempted: true, ok: false, reason: "Webhook request failed" });
  assert.doesNotMatch(JSON.stringify(result), /hooks\.example|do-not-leak/);
});
