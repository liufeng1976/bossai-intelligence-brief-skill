export async function pushWebhook(payload, config, env = process.env, fetchImpl = fetch) {
  if (!config.notification.enabled) {
    return { attempted: false, ok: false, reason: "disabled" };
  }

  const url = env[config.notification.webhookUrlEnv];
  if (!url) {
    return { attempted: false, ok: false, reason: `missing ${config.notification.webhookUrlEnv}` };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.notification.timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!response.ok) {
      return { attempted: true, ok: false, reason: `Webhook HTTP ${response.status}` };
    }
    return { attempted: true, ok: true, status: response.status };
  } catch (error) {
    return {
      attempted: true,
      ok: false,
      // Transport errors can contain the full webhook URL, which is a secret.
      reason: error.name === "AbortError" ? "timeout" : "Webhook request failed",
    };
  } finally {
    clearTimeout(timeout);
  }
}
