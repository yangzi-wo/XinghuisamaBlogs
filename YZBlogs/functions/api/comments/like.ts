import { Env, getSessionUser, isValidSameOrigin, jsonResponse } from "../../_shared/auth";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!isValidSameOrigin(request)) {
    return jsonResponse({ error: "非法请求来源" }, 403);
  }

  const user = await getSessionUser(env, request);
  if (!user) {
    return jsonResponse({ error: "请先登录后再点赞" }, 401);
  }

  let body: { commentId?: number };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "请求格式错误" }, 400);
  }

  const commentId = Number(body.commentId);
  if (!Number.isInteger(commentId) || commentId <= 0) {
    return jsonResponse({ error: "无效的评论 ID" }, 400);
  }

  const comment = await env.DB.prepare(
    "SELECT id, user_id, page_path, content FROM comments WHERE id = ? AND is_hidden = 0"
  )
    .bind(commentId)
    .first<{ id: number; user_id: number; page_path: string; content: string }>();

  if (!comment) {
    return jsonResponse({ error: "评论不存在或已被删除" }, 404);
  }

  const existing = await env.DB.prepare(
    "SELECT 1 AS ok FROM comment_likes WHERE comment_id = ? AND user_id = ?"
  )
    .bind(commentId, user.id)
    .first<{ ok: number }>();

  let liked = false;
  if (existing) {
    await env.DB.prepare("DELETE FROM comment_likes WHERE comment_id = ? AND user_id = ?")
      .bind(commentId, user.id)
      .run();
    liked = false;
  } else {
    await env.DB.prepare(
      "INSERT OR IGNORE INTO comment_likes (comment_id, user_id) VALUES (?, ?)"
    )
      .bind(commentId, user.id)
      .run();
    liked = true;

    // 首次点赞他人评论时发送通知（同一个赞取消再点不会重复刷通知）
    if (comment.user_id !== user.id) {
      const dupNotice = await env.DB.prepare(
        `SELECT id FROM notifications
         WHERE recipient_id = ? AND actor_id = ? AND type = 'like' AND comment_id = ?`
      )
        .bind(comment.user_id, user.id, commentId)
        .first<{ id: number }>();

      if (!dupNotice) {
        const excerpt = (comment.content || "").replace(/\s+/g, " ").slice(0, 80);
        await env.DB.prepare(
          `INSERT INTO notifications (recipient_id, actor_id, type, comment_id, target_comment_id, page_path, excerpt)
           VALUES (?, ?, 'like', ?, ?, ?, ?)`
        )
          .bind(comment.user_id, user.id, commentId, commentId, comment.page_path, excerpt)
          .run();
      }
    }
  }

  const countRow = await env.DB.prepare(
    "SELECT COUNT(*) AS cnt FROM comment_likes WHERE comment_id = ?"
  )
    .bind(commentId)
    .first<{ cnt: number }>();

  return jsonResponse({
    ok: true,
    liked,
    like_count: Number(countRow?.cnt || 0),
  });
};
