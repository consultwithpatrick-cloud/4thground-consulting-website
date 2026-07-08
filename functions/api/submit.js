/**
 * POST /api/submit
 *
 * Cloudflare Pages Function that receives form submissions from
 * authority.html, clarity.html, power.html, and growth.html, validates them,
 * then forwards them to GoHighLevel via an Inbound Webhook.
 *
 * Required Cloudflare Pages environment variable (Settings -> Environment variables):
 *   GHL_WEBHOOK_URL   GoHighLevel Inbound Webhook URL
 *                     (Workflow -> Trigger: Inbound Webhook -> copy the URL)
 *                     e.g. https://services.leadconnectorhq.com/hooks/...
 */

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function splitName(fullName) {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 0) return { firstName: "", lastName: "" };
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

export async function onRequestPost({ request, env }) {
  if (!env.GHL_WEBHOOK_URL) {
    return jsonResponse({ ok: false, error: "Server is missing GHL_WEBHOOK_URL." }, 500);
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return jsonResponse({ ok: false, error: "Could not parse form data." }, 400);
  }

  const get = (k) => (form.get(k) ?? "").toString().trim();

  if (get("_gotcha")) {
    return jsonResponse({ ok: true });
  }

  const name = get("name");
  const email = get("_replyto") || get("email");
  const phone = get("phone");
  const consent = get("consent");

  // Email is the key field (the GoHighLevel thank-you email is sent to it).
  // Phone is optional: the Growth Multiplier quiz collects it only when offered.
  if (!name || !email) {
    return jsonResponse({ ok: false, error: "Name and email are required." }, 400);
  }
  if (!consent) {
    return jsonResponse({ ok: false, error: "Consent is required." }, 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonResponse({ ok: false, error: "Email address looks invalid." }, 400);
  }

  const source = get("_source") || "Unknown";
  const subject = get("_subject") || "Fourth Ground Consulting, new form submission";
  const referer = request.headers.get("referer") || "";
  const userAgent = request.headers.get("user-agent") || "";
  const country = request.headers.get("cf-ipcountry") || "";
  const { firstName, lastName } = splitName(name);

  const payload = {
    source,
    subject,
    submittedAt: new Date().toISOString(),
    referer,
    userAgent,
    country,
    name,
    firstName,
    lastName,
    email,
    phone,
    businessName: get("business"),
    industry: get("industry"),
    services: get("services"),
    budget: get("budget"),
    monthlyRevenue: get("revenue"),
    annualRevenue: get("annual_revenue"),
    scaleGoal: get("scale_goal"),
    readiness: get("readiness"),
    challenge: get("challenge"),
    challenges: get("challenges"),
    recommendedPhase: get("recommended_phase"),
    currency: get("currency"),
    note: get("note"),
    tags: [`source:${source}`, "form:website"],
  };

  for (const [key, value] of form.entries()) {
    if (key.startsWith("_")) continue;
    if (payload[key] !== undefined) continue;
    payload[key] = value.toString();
  }

  let ghlRes;
  try {
    ghlRes = await fetch(env.GHL_WEBHOOK_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });
  } catch {
    return jsonResponse({ ok: false, error: "CRM webhook unreachable." }, 502);
  }

  if (!ghlRes.ok) {
    let detail = "";
    try {
      detail = (await ghlRes.text()).slice(0, 200);
    } catch {}
    return jsonResponse(
      { ok: false, error: `CRM rejected submission (${ghlRes.status}). ${detail}`.trim() },
      502,
    );
  }

  return jsonResponse({ ok: true });
}

export function onRequest() {
  return jsonResponse({ ok: false, error: "POST only." }, 405);
}
