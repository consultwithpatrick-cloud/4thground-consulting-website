/**
 * Growth Multiplier quiz submission handler.
 * Receives form POST from /growth, emails the lead to the admin inbox via Resend.
 *
 * Cloudflare Pages env vars required (set in the Pages dashboard, Production + Preview):
 *   RESEND_API_KEY   secret  Resend API key (https://resend.com/api-keys)
 *   FROM_EMAIL       plain   e.g. "Growth Quiz <quiz@4thground.consulting>"
 *                            The sending domain must be verified in Resend
 *                            (add SPF + DKIM DNS records before going live).
 *   TO_EMAIL         plain   Admin inbox, e.g. "hello@4thground.consulting"
 */

const escapeHtml = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

export async function onRequestPost({ request, env }) {
  let form;
  try {
    form = await request.formData();
  } catch {
    return json(400, { ok: false, error: 'Invalid form data.' });
  }

  const get = (k) => (form.get(k) ?? '').toString().trim();

  const name = get('name');
  const business = get('business');
  const email = get('_replyto') || get('email');
  const phone = get('phone');
  const industry = get('industry');
  const revenue = get('revenue');
  const currency = get('currency');
  const challenges = get('challenges');
  const phase = get('recommended_phase');
  const subject = get('_subject') ||
    `Growth Multiplier Quiz: ${name || 'New lead'}${phase ? ` (${phase})` : ''}`;

  if (!name || !business || !email) {
    return json(400, { ok: false, error: 'Missing required fields.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json(400, { ok: false, error: 'Invalid email address.' });
  }

  const apiKey = env.RESEND_API_KEY;
  const fromEmail = env.FROM_EMAIL || 'Growth Quiz <onboarding@resend.dev>';
  const toEmail = env.TO_EMAIL || 'hello@4thground.consulting';

  if (!apiKey) {
    return json(500, { ok: false, error: 'Email service not configured.' });
  }

  const rows = [
    ['Name', name],
    ['Business', business],
    ['Email', email],
    ['Phone', phone || '(not provided)'],
    ['Industry', industry],
    ['Revenue', revenue + (currency ? ` (${currency})` : '')],
    ['Recommended phase', phase],
    ['Challenges', challenges],
  ];

  const html = `
<!doctype html>
<html><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:32px 16px;background:#FAF9F6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#3A3A3B;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid rgba(58,58,59,0.06);border-radius:14px;overflow:hidden;">
    <tr><td style="padding:24px 28px;border-bottom:2.5px solid #586B55;">
      <div style="font-size:10px;font-weight:800;letter-spacing:0.32em;text-transform:uppercase;color:#586B55;">New Growth Plan Request</div>
      <div style="margin-top:6px;font-size:18px;color:#3A3A3B;">${escapeHtml(name)} &middot; ${escapeHtml(business)}</div>
    </td></tr>
    <tr><td style="padding:24px 28px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="font-size:14px;line-height:1.6;">
        ${rows
          .map(
            ([k, v]) => `
        <tr>
          <td style="padding:8px 0;width:38%;color:rgba(58,58,59,0.55);font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;vertical-align:top;">${escapeHtml(k)}</td>
          <td style="padding:8px 0;color:#3A3A3B;vertical-align:top;">${escapeHtml(v) || '&mdash;'}</td>
        </tr>`,
          )
          .join('')}
      </table>
    </td></tr>
    <tr><td style="padding:18px 28px 24px;background:#FAF9F6;color:rgba(58,58,59,0.55);font-size:12px;">
      Reply directly to this email to reach ${escapeHtml(name.split(' ')[0] || 'the lead')}.
    </td></tr>
  </table>
</body></html>`;

  const text = rows.map(([k, v]) => `${k}: ${v || '-'}`).join('\n');

  const resendRes = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [toEmail],
      reply_to: email,
      subject,
      html,
      text,
    }),
  });

  if (!resendRes.ok) {
    const detail = await resendRes.text().catch(() => '');
    console.error('Resend error', resendRes.status, detail);
    return json(502, { ok: false, error: 'Email delivery failed.' });
  }

  return json(200, { ok: true });
}

export async function onRequest({ request }) {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': new URL(request.url).origin,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Accept',
      },
    });
  }
  return json(405, { ok: false, error: 'Method not allowed.' });
}
