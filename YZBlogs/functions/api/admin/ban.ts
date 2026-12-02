import { Env, jsonResponse, requireAdminOrToken } from "../../_shared/auth";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdminOrToken(env, request);
  if ("error" in auth) return auth.error;

  let body: { userId?: number; banned?: boolean; reason?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: "请求格式不正确" }, 400);
  }

  const userId = Number(body.userId);
  const banned = Boolean(body.banned);
  const reason = String(body.reason || "").trim().slice(0, 120);

  if (!Number.isInteger(userId) || userId <= 0) {
    return jsonResponse({ error: "无效的用户 ID" }, 400);
  }

  const target = await env.DB.prepare("SELECT id, is_admin FROM users WHERE id = ?")
    .bind(userId)
    .first<{ id: number; is_admin: number }>();

  if (!target) {
    return jsonResponse({ error: "用户不存在" }, 404);
  }
  if (target.is_admin === 1) {
    return jsonResponse({ error: "无法封禁站长本人账号" }, 400);
  }

  await env.DB.prepare(
    "UPDATE users SET is_banned = ?, ban_reason = ?, updated_at = datetime('now') WHERE id = ?"
  )
    .bind(banned ? 1 : 0, banned ? reason : "", userId)
    .run();

  if (banned) {
    // 封禁后立即销毁该用户的所有活跃会话，使其立刻下线
    await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId).run();
  }

  return jsonResponse({ ok: true, userId, is_banned: banned ? 1 : 0 });
};
