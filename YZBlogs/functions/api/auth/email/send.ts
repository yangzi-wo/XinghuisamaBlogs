import { Env, isValidSameOrigin, jsonResponse, sha256Base64Url } from "../../../_shared/auth";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const COOLDOWN_SECONDS = 60;
const EXPIRES_SECONDS = 600; // 10 分钟有效
const MAX_IP_SENDS_PER_10MIN = 3; // 同 IP 10 分钟严格最多 3 次，保护每日 100 封免费额度

function generateSixDigitCode(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  const num = 100000 + (arr[0] % 900000);
  return String(num);
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!isValidSameOrigin(request)) {
    return jsonResponse({ error: "非法跨站请求" }, 403);
  }
  if (!env.RESEND_API_KEY) {
    return jsonResponse({ error: "服务端尚未配置邮箱发信服务 (RESEND_API_KEY)" }, 503);
  }
  if (!env.DB) {
    return jsonResponse({ error: "数据库尚未绑定" }, 503);
  }

  let body: { email?: string };
  try {
    body = (await request.json()) as { email?: string };
  } catch {
    return jsonResponse({ error: "请求格式不正确" }, 400);
  }

  const email = String(body.email || "").trim().toLowerCase();
  if (!email || email.length > 120 || !EMAIL_REGEX.test(email)) {
    return jsonResponse({ error: "请输入有效的邮箱地址（如 QQ、163、Outlook、Gmail）" }, 400);
  }

  const now = Math.floor(Date.now() / 1000);
  const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
  const ipHash = await sha256Base64Url(`ip:${clientIp}`);

  // 清理过期验证码与超过 10 分钟的 IP 发送流水
  await Promise.all([
    env.DB.prepare("DELETE FROM email_login_codes WHERE expires_at <= ?").bind(now).run(),
    env.DB.prepare("DELETE FROM email_send_logs WHERE sent_at <= ?").bind(now - 600).run(),
  ]);

  // 检查单邮箱 60 秒冷却
  const existing = await env.DB.prepare(
    "SELECT sent_at FROM email_login_codes WHERE email = ?"
  )
    .bind(email)
    .first<{ sent_at: number }>();

  if (existing && now - existing.sent_at < COOLDOWN_SECONDS) {
    const waitSec = COOLDOWN_SECONDS - (now - existing.sent_at);
    return jsonResponse({ error: `发送太频繁啦，请等待 ${waitSec} 秒后再试` }, 429);
  }

  // 检查同 IP 10 分钟内累计真实发送次数（即使中途登录成功也不会重置计数）
  const ipCountRow = await env.DB.prepare(
    "SELECT COUNT(*) as cnt FROM email_send_logs WHERE ip_hash = ? AND sent_at > ?"
  )
    .bind(ipHash, now - 600)
    .first<{ cnt: number }>();

  if ((ipCountRow?.cnt || 0) >= MAX_IP_SENDS_PER_10MIN) {
    return jsonResponse({ error: "10 分钟内最多获取 3 次验证码，请稍后再试" }, 429);
  }

  const code = generateSixDigitCode();
  const codeHash = await sha256Base64Url(`otp:${email}:${code}`);
  const expiresAt = now + EXPIRES_SECONDS;

  await env.DB.prepare(
    `INSERT INTO email_login_codes (email, code_hash, ip_hash, attempts, sent_at, expires_at)
     VALUES (?, ?, ?, 0, ?, ?)
     ON CONFLICT(email) DO UPDATE SET
       code_hash = excluded.code_hash,
       ip_hash = excluded.ip_hash,
       attempts = 0,
       sent_at = excluded.sent_at,
       expires_at = excluded.expires_at`
  )
    .bind(email, codeHash, ipHash, now, expiresAt)
    .run();

  const textBody = `你好！\n\n你正在登录「星轨与巴别塔」(yangziqwq.org)，本次 6 位登录验证码为：\n\n${code}\n\n验证码 10 分钟内有效，请勿泄露给他人。如非本人操作，请忽略此邮件。`;

  const htmlBody = `
  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'PingFang SC', 'Microsoft YaHei', sans-serif; max-width: 480px; margin: 24px auto; padding: 28px; border-radius: 20px; background: #f8fafc; border: 1px solid #e2e8f0; color: #1e293b;">
    <h2 style="margin: 0 0 12px; font-size: 18px; color: #4f46e5;">星轨与巴别塔 · 登录验证</h2>
    <p style="margin: 0 0 18px; font-size: 14px; line-height: 1.6; color: #475569;">
      你好！你正在使用邮箱免密登录 <strong>yangziqwq.org</strong>，请在页面中输入以下 6 位数字验证码：
    </p>
    <div style="text-align: center; margin: 20px 0; padding: 16px; border-radius: 14px; background: #eef2ff; border: 1px dashed #818cf8;">
      <span style="font-size: 30px; font-weight: 800; letter-spacing: 8px; color: #4338ca; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;">${code}</span>
    </div>
    <p style="margin: 0; font-size: 12px; color: #94a3b8; line-height: 1.5;">
      • 验证码 10 分钟内有效，验证成功后立即失效。<br/>
      • 如非你本人发起的登录请求，请直接忽略本邮件。
    </p>
  </div>`;

  try {
    const resendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "星轨与巴别塔 <noreply@yangziqwq.org>",
        to: [email],
        subject: `【星轨与巴别塔】登录验证码：${code}`,
        text: textBody,
        html: htmlBody,
      }),
    });

    if (!resendRes.ok) {
      let errDetail = "";
      let errName = "";
      try {
        const errJson = (await resendRes.json()) as { message?: string; name?: string };
        errDetail = errJson?.message || "";
        errName = errJson?.name || "";
      } catch {
        // ignore
      }
      await env.DB.prepare("DELETE FROM email_login_codes WHERE email = ?").bind(email).run();

      // 命中 Resend 每日 100 封或每月 3000 封免费额度上限时的友好提示
      if (
        resendRes.status === 429 ||
        errName.includes("quota") ||
        errDetail.toLowerCase().includes("quota")
      ) {
        return jsonResponse(
          {
            error: "今日全站免费邮件验证码额度（100 封）已用完，不会产生额外扣费；请明日再试或使用下方 GitHub 登录。",
          },
          429
        );
      }

      if (errDetail.toLowerCase().includes("not verified")) {
        return jsonResponse(
          { error: "发信域名 yangziqwq.org 正在等待 Resend 验证生效，请在 Resend 域名页点击 Verify 后重试。" },
          502
        );
      }
      return jsonResponse({ error: `验证码邮件发送失败：${errDetail || `HTTP ${resendRes.status}`}` }, 502);
    }

    // 邮件确实成功发出后，写入不可销毁的 IP 发送流水用于严格计数
    await env.DB.prepare("INSERT INTO email_send_logs (ip_hash, sent_at) VALUES (?, ?)")
      .bind(ipHash, now)
      .run();
  } catch {
    await env.DB.prepare("DELETE FROM email_login_codes WHERE email = ?").bind(email).run();
    return jsonResponse({ error: "连接邮件服务超时，请稍后再试" }, 502);
  }

  return jsonResponse({
    ok: true,
    cooldown: COOLDOWN_SECONDS,
    message: "验证码已发送至你的邮箱（若未收到请查看垃圾箱）",
  });
};
