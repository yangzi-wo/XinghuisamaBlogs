import { Env, getSessionUser, isValidSameOrigin, jsonResponse } from "../_shared/auth";

function normalizePagePath(raw: string | null): string {
  const trimmed = (raw || "/").trim();
  if (!trimmed.startsWith("/") || trimmed.length > 120) return "/";
  return trimmed === "/" ? "/" : trimmed.replace(/\/+$/, "");
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const pagePath = normalizePagePath(url.searchParams.get("path"));
  const viewer = await getSessionUser(env, request);
  const viewerId = viewer?.id ?? -1;

  const rows = await env.DB.prepare(
    `SELECT c.id, c.page_path, c.content, c.created_at,
            c.parent_id, c.reply_to_user_id, c.reply_to_username,
            u.id AS user_id, u.username, u.avatar_url, u.level, u.is_admin,
            (SELECT COUNT(*) FROM comment_likes cl WHERE cl.comment_id = c.id) AS like_count,
            EXISTS(SELECT 1 FROM comment_likes cl2 WHERE cl2.comment_id = c.id AND cl2.user_id = ?) AS liked_by_me
     FROM comments c
     JOIN users u ON u.id = c.user_id
     WHERE c.page_path = ? AND c.is_hidden = 0
     ORDER BY c.created_at DESC, c.id DESC
     LIMIT 200`
  )
    .bind(viewerId, pagePath)
    .all();

  return jsonResponse({ comments: rows.results || [] });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!isValidSameOrigin(request)) {
    return jsonResponse({ error: "非法请求来源" }, 403);
  }

  const user = await getSessionUser(env, request);
  if (!user) {
    return jsonResponse({ error: "请先登录后再发表评论" }, 401);
  }

  let body: { path?: string; content?: string; replyToCommentId?: number | null };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "请求格式错误" }, 400);
  }

  const pagePath = normalizePagePath(body.path || "/");
  const content = (body.content || "").trim();
  if (!content) {
    return jsonResponse({ error: "评论内容不能为空" }, 400);
  }
  if (content.length > 1000) {
    return jsonResponse({ error: "评论内容不能超过 1000 字" }, 400);
  }

  // 防刷屏冷却：同一用户 15 秒内仅允许发表一条评论
  const latestComment = await env.DB.prepare(
    "SELECT created_at FROM comments WHERE user_id = ? ORDER BY id DESC LIMIT 1"
  )
    .bind(user.id)
    .first<{ created_at: string }>();

  if (latestComment?.created_at) {
    const lastMs = Date.parse(latestComment.created_at.replace(" ", "T") + "Z");
    if (!Number.isNaN(lastMs)) {
      const diffSec = Math.floor((Date.now() - lastMs) / 1000);
      if (diffSec >= 0 && diffSec < 15) {
        return jsonResponse({ error: `发言太快啦，请 ${15 - diffSec} 秒后再试` }, 429);
      }
    }
  }

  // 处理回复目标：若回复的是楼中楼子评论，自动归并到顶层主楼 parent_id 下，同时 @ 被回复者
  let rootParentId: number | null = null;
  let replyToUserId: number | null = null;
  let replyToUsername: string | null = null;
  let targetCommentIdForNotice: number | null = null;

  if (body.replyToCommentId !== undefined && body.replyToCommentId !== null) {
    const targetId = Number(body.replyToCommentId);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return jsonResponse({ error: "无效的回复目标" }, 400);
    }

    const targetRow = await env.DB.prepare(
      `SELECT c.id, c.page_path, c.user_id, c.parent_id, u.username
       FROM comments c
       JOIN users u ON u.id = c.user_id
       WHERE c.id = ? AND c.is_hidden = 0`
    )
      .bind(targetId)
      .first<{ id: number; page_path: string; user_id: number; parent_id: number | null; username: string }>();

    if (!targetRow || targetRow.page_path !== pagePath) {
      return jsonResponse({ error: "要回复的评论不存在或已被删除" }, 404);
    }

    rootParentId = targetRow.parent_id ?? targetRow.id;
    replyToUserId = targetRow.user_id;
    replyToUsername = targetRow.username;
    targetCommentIdForNotice = targetRow.id;
  }

  const insertRes = await env.DB.prepare(
    `INSERT INTO comments (page_path, user_id, content, parent_id, reply_to_user_id, reply_to_username)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(pagePath, user.id, content, rootParentId, replyToUserId, replyToUsername)
    .run();

  const newCommentId = Number(insertRes.meta?.last_row_id || 0);

  // 若回复的是他人评论，写入一条站内收件箱通知
  if (newCommentId > 0 && replyToUserId && replyToUserId !== user.id && targetCommentIdForNotice) {
    const excerpt = content.replace(/\s+/g, " ").slice(0, 80);
    await env.DB.prepare(
      `INSERT INTO notifications (recipient_id, actor_id, type, comment_id, target_comment_id, page_path, excerpt)
       VALUES (?, ?, 'reply', ?, ?, ?, ?)`
    )
      .bind(replyToUserId, user.id, newCommentId, targetCommentIdForNotice, pagePath, excerpt)
      .run();
  }

  return jsonResponse(
    {
      success: true,
      comment: {
        id: newCommentId,
        page_path: pagePath,
        content,
        created_at: new Date().toISOString().replace("T", " ").slice(0, 19),
        parent_id: rootParentId,
        reply_to_user_id: replyToUserId,
        reply_to_username: replyToUsername,
        user_id: user.id,
        username: user.username,
        avatar_url: user.avatar_url,
        level: user.level,
        is_admin: user.is_admin,
        like_count: 0,
        liked_by_me: 0,
      },
    },
    201
  );
};

export const onRequestDelete: PagesFunction<Env> = async ({ request, env }) => {
  if (!isValidSameOrigin(request)) {
    return jsonResponse({ error: "非法请求来源" }, 403);
  }

  const user = await getSessionUser(env, request);
  if (!user) {
    return jsonResponse({ error: "未登录" }, 401);
  }

  const url = new URL(request.url);
  const commentId = Number(url.searchParams.get("id"));
  if (!Number.isInteger(commentId) || commentId <= 0) {
    return jsonResponse({ error: "无效的评论 ID" }, 400);
  }

  if (user.is_admin === 1) {
    await env.DB.prepare("UPDATE comments SET is_hidden = 1 WHERE id = ? OR parent_id = ?")
      .bind(commentId, commentId)
      .run();
  } else {
    const res = await env.DB.prepare("UPDATE comments SET is_hidden = 1 WHERE id = ? AND user_id = ?")
      .bind(commentId, user.id)
      .run();
    if (!res.meta || res.meta.changes !== 1) {
      return jsonResponse({ error: "无权删除此评论" }, 403);
    }
    // 若删除的是主楼，同时隐藏其子回复避免前端孤儿回复错乱
    await env.DB.prepare("UPDATE comments SET is_hidden = 1 WHERE parent_id = ?").bind(commentId).run();
  }

  // 清理关联通知，防止收件箱出现指向已删除评论的死链
  await env.DB.prepare(
    "DELETE FROM notifications WHERE comment_id = ? OR target_comment_id = ?"
  )
    .bind(commentId, commentId)
    .run();

  return jsonResponse({ success: true });
};
