import { Env, jsonResponse, randomHex, sha256Base64Url } from "../../../_shared/auth";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DISCORD_CLIENT_ID) {
    return jsonResponse(
      { error: "尚未配置 DISCORD_CLIENT_ID，请先在 Cloudflare Pages 环境变量中添加 Discord OAuth2 凭证。" },
      503
    );
  }

  const url = new URL(request.url);
  let redirectTo = url.searchParams.get("redirect") || "/";
  if (!redirectTo.startsWith("/") || redirectTo.startsWith("//")) {
    redirectTo = "/";
  }

  const state = randomHex(24);
  const codeVerifier = randomHex(32);
  const codeChallenge = await sha256Base64Url(codeVerifier);

  await env.DB.prepare("DELETE FROM oauth_states WHERE expires_at <= datetime('now')").run();
  await env.DB.prepare(
    "INSERT INTO oauth_states (state, code_verifier, redirect_to, expires_at) VALUES (?, ?, ?, datetime('now', '+10 minutes'))"
  )
    .bind(state, codeVerifier, redirectTo)
    .run();

  const callbackUrl = `${url.origin}/api/auth/discord/callback`;
  const authUrl = new URL("https://discord.com/oauth2/authorize");
  authUrl.searchParams.set("client_id", env.DISCORD_CLIENT_ID);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("redirect_uri", callbackUrl);
  authUrl.searchParams.set("scope", "identify");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");

  return Response.redirect(authUrl.toString(), 302);
};
