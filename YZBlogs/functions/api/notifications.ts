import { Env, getSessionUser, isValidSameOrigin, jsonResponse } from "../_shared/auth";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(env, request);
  if (!user) {
    return jsonResponse({
      authenticated: false,
      unread_count: 0,
      notifications: [],
    });
  }

  const rows = await env.DB.prepare(
    `SELECT n.id, n.type, n.comment_id, n.target_comment_id, n.page_path, n.excerpt, n.is_read, n.created_at,
            u.username AS actor_username, u.avatar_url AS actor_avatar
     FROM notifications n
     JOIN users u ON u.id = n.actor_id
     WHERE n.recipient_id = ?
     ORDER BY n.id DESC
     LIMIT 30`
  )
    .bind(user.id)
    .all();

  const list = rows.results || [];
  const unreadRow = await env.DB.prepare(
    "SELECT COUNT(*) AS cnt FROM notifications WHERE recipient_id = ? AND is_read = 0"
  )
    .bind(user.id)
    .first<{ cnt: number }>();

  return jsonResponse({
    authenticated: true,
    unread_count: Number(unreadRow?.cnt || 0),
    notifications: list,
  });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!isValidSameOrigin(request)) {
    return jsonResponse({ error: "非法请求来源" }, 403);
  }

  const user = await getSessionUser(env, request);
  if (!user) {
    return jsonResponse({ error: "请先登录" }, 401);
  }

  let body: { id?: number; markAll?: boolean };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "请求格式错误" }, 400);
  }

  if (body.markAll) {
    await env.DB.prepare("UPDATE notifications SET is_read = 1 WHERE recipient_id = ? AND is_read = 0")
      .bind(user.id)
      .run();
    return jsonResponse({ ok: true });
  }

  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0) {
    return jsonResponse({ error: "无效的通知 ID" }, 400);
  }

  await env.DB.prepare("UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_id = ?")
    .bind(id, user.id)
    .run();

  return jsonResponse({ ok: true });
};
