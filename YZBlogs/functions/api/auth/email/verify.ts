import {
  Env,
  SESSION_COOKIE_NAME,
  extractGeo,
  isValidSameOrigin,
  jsonResponse,
  randomHex,
  sha256Base64Url,
} from "../../../_shared/auth";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_VERIFY_ATTEMPTS = 5;

function buildDefaultAvatar(email: string, username: string): string {
  // 数字 QQ 邮箱自动使用腾讯官方 HTTPS 头像接口
  const qqMatch = email.match(/^([1-9]\d{4,11})@qq\.com$/);
  if (qqMatch) {
    return `https://q1.qlogo.cn/g?b=qq&nk=${qqMatch[1]}&s=100`;
  }

  // 其余邮箱生成零外部依赖的高颜值渐变 SVG Data URI 头像，永不裂图
  const palettes = [
    ["#6366f1", "#a855f7"],
    ["#ec4899", "#f43f5e"],
    ["#0ea5e9", "#6366f1"],
    ["#10b981", "#06b6d4"],
    ["#f59e0b", "#ef4444"],
  ];
  let hash = 0;
  for (let i = 0; i < email.length; i++) {
    hash = (hash * 31 + email.charCodeAt(i)) >>> 0;
  }
  const [c1, c2] = palettes[hash % palettes.length];
  const initial = Array.from(username.trim())[0]?.toUpperCase() || "U";
  const safeInitial = initial.replace(/[<>&"']/g, "U");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="80" height="80" rx="40" fill="url(#g)"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="36" font-weight="bold">${safeInitial}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!isValidSameOrigin(request)) {
    return jsonResponse({ error: "非法跨站请求" }, 403);
  }
  if (!env.DB) {
    return jsonResponse({ error: "数据库尚未绑定" }, 503);
  }

  let body: { email?: string; code?: string; nickname?: string };
  try {
    body = (await request.json()) as { email?: string; code?: string; nickname?: string };
  } catch {
    return jsonResponse({ error: "请求格式不正确" }, 400);
  }

  const email = String(body.email || "").trim().toLowerCase();
  const code = String(body.code || "").trim();
  const rawNickname = String(body.nickname || "").trim();

  if (!email || email.length > 120 || !EMAIL_REGEX.test(email)) {
    return jsonResponse({ error: "邮箱格式不正确" }, 400);
  }
  if (!/^\d{6}$/.test(code)) {
    return jsonResponse({ error: "请输入 6 位数字验证码" }, 400);
  }

  const now = Math.floor(Date.now() / 1000);
  const record = await env.DB.prepare(
    "SELECT code_hash, attempts, expires_at FROM email_login_codes WHERE email = ?"
  )
    .bind(email)
    .first<{ code_hash: string; attempts: number; expires_at: number }>();

  if (!record || record.expires_at <= now) {
    if (record) {
      await env.DB.prepare("DELETE FROM email_login_codes WHERE email = ?").bind(email).run();
    }
    return jsonResponse({ error: "验证码不存在或已过期，请重新获取" }, 400);
  }

  if (record.attempts >= MAX_VERIFY_ATTEMPTS) {
    await env.DB.prepare("DELETE FROM email_login_codes WHERE email = ?").bind(email).run();
    return jsonResponse({ error: "输错次数过多，验证码已失效，请重新获取" }, 400);
  }

  const inputHash = await sha256Base64Url(`otp:${email}:${code}`);
  if (inputHash !== record.code_hash) {
    const nextAttempts = record.attempts + 1;
    if (nextAttempts >= MAX_VERIFY_ATTEMPTS) {
      await env.DB.prepare("DELETE FROM email_login_codes WHERE email = ?").bind(email).run();
      return jsonResponse({ error: "验证码错误次数达上限，请重新获取" }, 400);
    }
    await env.DB.prepare("UPDATE email_login_codes SET attempts = ? WHERE email = ?")
      .bind(nextAttempts, email)
      .run();
    return jsonResponse(
      { error: `验证码不正确，还剩 ${MAX_VERIFY_ATTEMPTS - nextAttempts} 次机会` },
      400
    );
  }

  // 验证成功，立即销毁单次验证码
  await env.DB.prepare("DELETE FROM email_login_codes WHERE email = ?").bind(email).run();

  const providerKey = `email:${email}`;
  const cleanNickname = rawNickname.replace(/[\x00-\x1f\x7f]/g, "").slice(0, 24);
  const defaultName = email.split("@")[0].slice(0, 20) || "星轨访客";

  const existingUser = await env.DB.prepare(
    "SELECT id, username, avatar_url, is_banned, ban_reason FROM users WHERE github_id = ?"
  )
    .bind(providerKey)
    .first<{ id: number; username: string; avatar_url: string; is_banned?: number; ban_reason?: string }>();

  if (existingUser?.is_banned === 1) {
    return jsonResponse(
      { error: `该账号已被站长封禁${existingUser.ban_reason ? `（原因：${existingUser.ban_reason}）` : ""}` },
      403
    );
  }

  const geo = extractGeo(request);

  let userId: number;
  if (!existingUser) {
    const finalName = cleanNickname || defaultName;
    const avatarUrl = buildDefaultAvatar(email, finalName);
    // 安全铁律：所有邮箱登录用户 is_admin 强制锁死为 0，绝不授予站长云盘/后台权限
    await env.DB.prepare(
      `INSERT INTO users (github_id, username, avatar_url, is_admin, last_ip, last_ip_country, last_ip_region, last_ip_city, last_login_at)
       VALUES (?, ?, ?, 0, ?, ?, ?, ?, datetime('now'))`
    )
      .bind(providerKey, finalName, avatarUrl, geo.ip, geo.country, geo.region, geo.city)
      .run();

    const created = await env.DB.prepare("SELECT id FROM users WHERE github_id = ?")
      .bind(providerKey)
      .first<{ id: number }>();
    if (!created) {
      return jsonResponse({ error: "创建用户档案失败" }, 500);
    }
    userId = created.id;
  } else {
    userId = existingUser.id;
    const nextName = cleanNickname || existingUser.username;
    await env.DB.prepare(
      `UPDATE users
       SET username = ?, last_ip = ?, last_ip_country = ?, last_ip_region = ?, last_ip_city = ?, last_login_at = datetime('now'), updated_at = datetime('now')
       WHERE id = ?`
    )
      .bind(nextName, geo.ip, geo.country, geo.region, geo.city, userId)
      .run();
  }

  const sessionId = randomHex(32);
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')").run();
  await env.DB.prepare(
    "INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, datetime('now', '+7 days'))"
  )
    .bind(sessionId, userId)
    .run();

  return jsonResponse(
    { ok: true },
    200,
    {
      "Set-Cookie": `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800`,
    }
  );
};
