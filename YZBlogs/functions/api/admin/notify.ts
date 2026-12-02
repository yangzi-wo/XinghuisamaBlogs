import { Env, jsonResponse, requireAdminOrToken } from "../../_shared/auth";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdminOrToken(env, request);
  if ("error" in auth) return auth.error;

  let body: { userId?: number | "all"; message?: string; linkPath?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: "请求格式不正确" }, 400);
  }

  const message = String(body.message || "").trim().slice(0, 200);
  const rawLink = String(body.linkPath || "/").trim();
  const linkPath = rawLink.startsWith("/") ? rawLink.slice(0, 120) : "/";

  if (!message) {
    return jsonResponse({ error: "通知内容不能为空" }, 400);
  }

  const actorId = auth.actorUserId;
  if (!actorId) {
    return jsonResponse({ error: "未找到站长账号记录" }, 500);
  }

  if (body.userId === "all") {
    const users = await env.DB.prepare("SELECT id FROM users WHERE is_banned = 0").all<{ id: number }>();
    const list = users.results || [];
    for (const u of list) {
      await env.DB.prepare(
        `INSERT INTO notifications (recipient_id, actor_id, type, comment_id, target_comment_id, page_path, excerpt)
         VALUES (?, ?, 'system', 0, 0, ?, ?)`
      )
        .bind(u.id, actorId, linkPath, message)
        .run();
    }
    return jsonResponse({ ok: true, sentCount: list.length });
  }

  const targetId = Number(body.userId);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    return jsonResponse({ error: "无效的接收用户 ID" }, 400);
  }

  await env.DB.prepare(
    `INSERT INTO notifications (recipient_id, actor_id, type, comment_id, target_comment_id, page_path, excerpt)
     VALUES (?, ?, 'system', 0, 0, ?, ?)`
  )
    .bind(targetId, actorId, linkPath, message)
    .run();

  return jsonResponse({ ok: true, sentCount: 1 });
};
