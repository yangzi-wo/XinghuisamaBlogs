import { Env, getUtc8DateString, jsonResponse, requireAdminOrToken } from "../../_shared/auth";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdminOrToken(env, request);
  if ("error" in auth) return auth.error;

  const today = getUtc8DateString();

  const [dailyRows, topPagesRows, countryRows, usersRows, summaryRow] = await Promise.all([
    // 最近 14 天 PV 与 UV 趋势
    env.DB.prepare(
      `SELECT d.date,
              COALESCE(SUM(d.pv), 0) AS pv,
              COALESCE((SELECT COUNT(*) FROM traffic_visitors v WHERE v.date = d.date), 0) AS uv
       FROM traffic_daily d
       GROUP BY d.date
       ORDER BY d.date DESC
       LIMIT 14`
    ).all(),
    // 最近 14 天热门页面 Top 15
    env.DB.prepare(
      `SELECT path, SUM(pv) AS pv
       FROM traffic_daily
       WHERE date >= date(?, '-14 days')
       GROUP BY path
       ORDER BY pv DESC
       LIMIT 15`
    )
      .bind(today)
      .all(),
    // 访客归属地国家/地区分布（按独立访客数降序）
    env.DB.prepare(
      `SELECT country, region, city, COUNT(*) AS uv
       FROM traffic_visitors
       WHERE date >= date(?, '-14 days')
       GROUP BY country, region, city
       ORDER BY uv DESC
       LIMIT 20`
    )
      .bind(today)
      .all(),
    // 全部已登录注册用户列表
    env.DB.prepare(
      `SELECT id, github_id, username, avatar_url, exp, level, checkin_streak,
              is_admin, is_banned, ban_reason, last_ip, last_ip_country, last_ip_region, last_ip_city,
              last_login_at, created_at
       FROM users
       ORDER BY is_admin DESC, COALESCE(last_login_at, created_at) DESC, id DESC
       LIMIT 200`
    ).all(),
    // 今日与累计总 PV/UV
    env.DB.prepare(
      `SELECT
         COALESCE((SELECT SUM(pv) FROM traffic_daily WHERE date = ?), 0) AS today_pv,
         COALESCE((SELECT COUNT(*) FROM traffic_visitors WHERE date = ?), 0) AS today_uv,
         COALESCE((SELECT SUM(pv) FROM traffic_daily), 0) AS total_pv,
         COALESCE((SELECT COUNT(*) FROM traffic_visitors), 0) AS total_uv,
         COALESCE((SELECT COUNT(*) FROM users), 0) AS total_users`
    )
      .bind(today, today)
      .first(),
  ]);

  return jsonResponse({
    ok: true,
    today,
    summary: summaryRow || { today_pv: 0, today_uv: 0, total_pv: 0, total_uv: 0, total_users: 0 },
    daily: (dailyRows.results || []).reverse(),
    top_pages: topPagesRows.results || [],
    geo: countryRows.results || [],
    users: usersRows.results || [],
  });
};
