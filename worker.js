const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8" };

function corsHeaders(env) {
  return {
    "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Vary": "Origin"
  };
}

function json(data, status, env) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: { ...JSON_HEADERS, ...corsHeaders(env) }
  });
}

function randomToken(bytes = 32) {
  const values = new Uint8Array(bytes);
  crypto.getRandomValues(values);
  return Array.from(values, b => b.toString(16).padStart(2, "0")).join("");
}

function getBearer(request) {
  const header = request.headers.get("Authorization") || "";
  return header.startsWith("Bearer ") ? header.slice(7) : "";
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(env);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    // Reject browser API calls from origins other than the configured GitHub Pages site.
    const origin = request.headers.get("Origin");
    if (origin && origin !== env.ALLOWED_ORIGIN) {
      return json({ error: "Origin not allowed." }, 403, env);
    }

    if (url.pathname === "/auth/discord" && request.method === "GET") {
      const state = randomToken(24);
      await env.AUTH_KV.put(`oauth_state:${state}`, "1", { expirationTtl: 600 });

      const discordURL = new URL("https://discord.com/oauth2/authorize");
      discordURL.search = new URLSearchParams({
        client_id: env.DISCORD_CLIENT_ID,
        redirect_uri: env.DISCORD_REDIRECT_URI,
        response_type: "code",
        scope: "identify",
        state
      }).toString();

      return Response.redirect(discordURL.toString(), 302);
    }

    if (url.pathname === "/auth/discord/callback" && request.method === "GET") {
      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state");
      const oauthError = url.searchParams.get("error");

      if (oauthError) {
        return Response.redirect(`${env.FRONTEND_URL}?login_error=discord_cancelled`, 302);
      }
      if (!code || !state) {
        return new Response("Missing Discord authorization code or state.", { status: 400 });
      }

      const stateKey = `oauth_state:${state}`;
      const savedState = await env.AUTH_KV.get(stateKey);
      if (!savedState) {
        return new Response("Invalid or expired OAuth state. Please try again.", { status: 400 });
      }
      await env.AUTH_KV.delete(stateKey);

      const tokenResponse = await fetch("https://discord.com/api/oauth2/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: env.DISCORD_CLIENT_ID,
          client_secret: env.DISCORD_CLIENT_SECRET,
          grant_type: "authorization_code",
          code,
          redirect_uri: env.DISCORD_REDIRECT_URI
        })
      });

      const tokenData = await tokenResponse.json();
      if (!tokenResponse.ok || !tokenData.access_token) {
        console.error("Discord token exchange failed:", tokenData);
        return new Response("Discord authentication failed. Please try again.", { status: 502 });
      }

      const userResponse = await fetch("https://discord.com/api/users/@me", {
        headers: { Authorization: `Bearer ${tokenData.access_token}` }
      });
      const user = await userResponse.json();
      if (!userResponse.ok) {
        return new Response("Unable to retrieve your Discord profile.", { status: 502 });
      }

      // A short-lived one-time ticket keeps the Discord access token off the website.
      const ticket = randomToken(24);
      const safeUser = {
        id: user.id,
        username: user.username,
        global_name: user.global_name || user.username,
        avatar: user.avatar
      };
      await env.AUTH_KV.put(`login_ticket:${ticket}`, JSON.stringify(safeUser), { expirationTtl: 90 });

      const destination = new URL(env.FRONTEND_URL);
      destination.searchParams.set("login_ticket", ticket);
      return Response.redirect(destination.toString(), 302);
    }

    if (url.pathname === "/auth/exchange" && request.method === "POST") {
      let body;
      try { body = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400, env); }
      if (!body.ticket || typeof body.ticket !== "string") {
        return json({ error: "Missing login ticket." }, 400, env);
      }

      const ticketKey = `login_ticket:${body.ticket}`;
      const userJSON = await env.AUTH_KV.get(ticketKey);
      if (!userJSON) return json({ error: "Login ticket expired or already used." }, 401, env);
      await env.AUTH_KV.delete(ticketKey);

      const sessionToken = randomToken(32);
      await env.AUTH_KV.put(`session:${sessionToken}`, userJSON, { expirationTtl: 60 * 60 * 24 * 7 });
      return json({ authenticated: true, token: sessionToken, user: JSON.parse(userJSON) }, 200, env);
    }

    if (url.pathname === "/auth/me" && request.method === "GET") {
      const token = getBearer(request);
      if (!token) return json({ authenticated: false }, 401, env);
      const userJSON = await env.AUTH_KV.get(`session:${token}`);
      if (!userJSON) return json({ authenticated: false }, 401, env);
      return json({ authenticated: true, user: JSON.parse(userJSON) }, 200, env);
    }

    if (url.pathname === "/auth/logout" && request.method === "POST") {
      const token = getBearer(request);
      if (token) await env.AUTH_KV.delete(`session:${token}`);
      return json({ success: true }, 200, env);
    }

    return json({ error: "Not found." }, 404, env);
  }
};
