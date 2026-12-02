import { Env, SESSION_COOKIE_NAME, extractGeo, jsonResponse, randomHex } from "../../../_shared/auth";

interface DiscordUser {
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
  discriminator?: string;
}

function buildDiscordAvatarUrl(u: DiscordUser): string {
  if (u.avatar) {
    const ext = u.avatar.startsWith("a_") ? "gif" : "png";
    return `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.${ext}?size=128`;
  }
  const lastDigits = Number(u.id.slice(-6)) || 0;
  const idx = lastDigits % 6;
  return `https://cdn.discordapp.com/embed/avatars/${idx}.png`;
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET) {
    return jsonResponse({ error: "Discord OAuth2 密钥尚未配置完整" }, 503);
  }

  const url = new URL(request.url);
  const errorParam = url.searchParams.get("error");
  if (errorParam) {
    // 用户在 Discord 授权页点击了“取消”，直接跳回首页
    return Response.redirect(`${url.origin}/`, 302);
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) {
    return jsonResponse({ error: "缺少 Discord OAuth2 回调参数 code 或 state" }, 400);
  }

  const stateRow = await env.DB.prepare(
    "SELECT code_verifier, redirect_to FROM oauth_states WHERE state = ? AND expires_at > datetime('now')"
  )
    .bind(state)
    .first<{ code_verifier: string; redirect_to: string }>();

  if (!stateRow) {
    return jsonResponse({ error: "登录状态已过期或校验失败，请返回网站重新点击登录" }, 400);
  }

  // 单次有效 state
  await env.DB.prepare("DELETE FROM oauth_states WHERE state = ?").bind(state).run();

  const callbackUrl = `${url.origin}/api/auth/discord/callback`;
  const form = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: env.DISCORD_CLIENT_ID,
    client_secret: env.DISCORD_CLIENT_SECRET,
    code,
    redirect_uri: callbackUrl,
    code_verifier: stateRow.code_verifier,
  });

  const tokenRes = await fetch("https://discord.com/api/v10/oauth2/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: form.toString(),
  });

  const rawText = await tokenRes.text();
  let tokenData: { access_token?: string; error?: string; error_description?: string } = {};
  try {
    tokenData = JSON.parse(rawText);
  } catch {
    return jsonResponse(
      { error: `Discord Token 接口返回异常 (${tokenRes.status}): ${rawText.slice(0, 120)}` },
      502
    );
  }

  if (!tokenRes.ok || !tokenData.access_token) {
    const detail = [tokenData.error, tokenData.error_description].filter(Boolean).join(" - ");
    return jsonResponse(
      { error: detail || `换取 Discord Access Token 失败 (HTTP ${tokenRes.status})` },
      401
    );
  }

  const userRes = await fetch("https://discord.com/api/v10/users/@me", {
    headers: {
      Authorization: `Bearer ${tokenData.access_token}`,
      Accept: "application/json",
    },
  });

  if (!userRes.ok) {
    return jsonResponse({ error: "读取 Discord 用户资料失败" }, 502);
  }

  const dcUser = (await userRes.json()) as DiscordUser;
  const providerKey = `discord:${dcUser.id}`;
  const displayName = (dcUser.global_name || dcUser.username || "Discord 访客").trim().slice(0, 32);
  const avatarUrl = buildDiscordAvatarUrl(dcUser);

  const geo = extractGeo(request);

  // 安全铁律：所有 Discord 登录账号 is_admin 永远为 0，仅站长 GitHub 账号拥有管理权限
  await env.DB.prepare(
    `INSERT INTO users (github_id, username, avatar_url, is_admin, last_ip, last_ip_country, last_ip_region, last_ip_city, last_login_at)
     VALUES (?, ?, ?, 0, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(github_id) DO UPDATE SET
       username = CASE WHEN users.username IS NULL OR TRIM(users.username) = '' THEN excluded.username ELSE users.username END,
       avatar_url = excluded.avatar_url,
       last_ip = excluded.last_ip,
       last_ip_country = excluded.last_ip_country,
       last_ip_region = excluded.last_ip_region,
       last_ip_city = excluded.last_ip_city,
       last_login_at = datetime('now'),
       updated_at = datetime('now')`
  )
    .bind(providerKey, displayName, avatarUrl, geo.ip, geo.country, geo.region, geo.city)
    .run();

  const userRow = await env.DB.prepare("SELECT id, is_banned, ban_reason FROM users WHERE github_id = ?")
    .bind(providerKey)
    .first<{ id: number; is_banned?: number; ban_reason?: string }>();

  if (!userRow) {
    return jsonResponse({ error: "创建 Discord 用户记录失败" }, 500);
  }
  if (userRow.is_banned === 1) {
    return jsonResponse({ error: `该账号已被站长封禁${userRow.ban_reason ? `（原因：${userRow.ban_reason}）` : ""}` }, 403);
  }

  const sessionId = randomHex(32);
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')").run();
  await env.DB.prepare(
    "INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, datetime('now', '+7 days'))"
  )
    .bind(sessionId, userRow.id)
    .run();

  const redirectTarget = stateRow.redirect_to.startsWith("/") ? stateRow.redirect_to : "/";
  const headers = new Headers({ Location: `${url.origin}${redirectTarget}` });
  headers.append(
    "Set-Cookie",
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800`
  );
  return new Response(null, { status: 302, headers });
};
