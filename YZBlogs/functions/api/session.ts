import { Env, calculateLevel, getLevelTitle, getNextLevelExp, getSessionUser, getUtc8DateString, jsonResponse } from "../_shared/auth";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const oauthConfigured = Boolean(env.GITHUB_CLIENT_ID);
  const discordConfigured = Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET);
  const emailConfigured = Boolean(env.RESEND_API_KEY);
  const user = await getSessionUser(env, request);
  if (!user) {
    return jsonResponse({
      authenticated: false,
      oauth_configured: oauthConfigured,
      discord_configured: discordConfigured,
      email_configured: emailConfigured,
      user: null,
    });
  }

  const today = getUtc8DateString();
  const actualLevel = calculateLevel(user.exp);
  return jsonResponse({
    authenticated: true,
    oauth_configured: oauthConfigured,
    discord_configured: discordConfigured,
    email_configured: emailConfigured,
    user: {
      id: user.id,
      username: user.username,
      avatar_url: user.avatar_url,
      exp: user.exp,
      level: actualLevel,
      level_title: getLevelTitle(actualLevel),
      checkin_streak: user.checkin_streak || 0,
      next_level_exp: getNextLevelExp(actualLevel),
      checked_in_today: user.last_checkin_date === today,
      is_admin: user.is_admin === 1,
    },
  });
};
