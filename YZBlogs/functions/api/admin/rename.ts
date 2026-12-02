import { jsonResponse, requireAdminOrToken, type Env } from "../../_shared/auth";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DB) {
    return jsonResponse({ error: "数据库未配置" }, 500);
  }

  const auth = await requireAdminOrToken(env, request);
  if ("error" in auth) return auth.error;

  let body: { userId?: number; username?: string } = {};
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "请求体必须为 JSON" }, 400);
  }

  const userId = Number(body.userId || 0);
  const nextUsername = String(body.username || "")
    .replace(/[\r\n\t\0]/g, " ")
    .trim()
    .slice(0, 32);
  if (!Number.isInteger(userId) || userId <= 0) {
    return jsonResponse({ error: "无效的用户 ID" }, 400);
  }
  if (!nextUsername) {
    return jsonResponse({ error: "新昵称不能为空" }, 400);
  }

  const target = await env.DB.prepare("SELECT id FROM users WHERE id = ?")
    .bind(userId)
    .first<{ id: number }>();
  if (!target) {
    return jsonResponse({ error: "目标用户不存在" }, 404);
  }

  await env.DB.prepare(
    "UPDATE users SET username = ?, updated_at = datetime('now') WHERE id = ?"
  )
    .bind(nextUsername, userId)
    .run();

  return jsonResponse({ ok: true, userId, username: nextUsername });
};
