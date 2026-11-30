DISPATCHDESK: GITHUB PAGES + DISCORD LOGIN

GitHub Pages cannot run server.js. Use worker.js as a Cloudflare Worker for Discord OAuth and sessions.

1) GitHub Pages
- Publish index.html, app.js, style.css, and any image/assets from this folder in your GitHub Pages repository.
- Do not use server.js or package.json on GitHub Pages. They are not needed for this deployment.
- login.html is optional; index.html already contains the login overlay.

2) Cloudflare KV
- In Cloudflare Dashboard, open Workers & Pages > KV.
- Create a namespace named DispatchDeskAuth.
- Create/deploy a Worker and paste the contents of worker.js.
- In Worker Settings > Bindings, add a KV Namespace binding:
    Variable name: AUTH_KV
    KV namespace: DispatchDeskAuth

3) Worker variables
Set these Worker Variables:
    DISCORD_CLIENT_ID = your Discord application Client ID
    DISCORD_REDIRECT_URI = https://YOUR-WORKER-NAME.YOUR-SUBDOMAIN.workers.dev/auth/discord/callback
    FRONTEND_URL = https://YOUR-GITHUB-USERNAME.github.io/YOUR-REPOSITORY/
    ALLOWED_ORIGIN = https://YOUR-GITHUB-USERNAME.github.io

If you use a custom domain for GitHub Pages, use that domain for ALLOWED_ORIGIN instead.

Set this as a Worker Secret (not a plain variable):
    DISCORD_CLIENT_SECRET = your Discord application Client Secret

4) Discord Developer Portal
- Open your Discord application > OAuth2.
- Add the exact DISCORD_REDIRECT_URI above to Redirects.
- OAuth scope used by this setup is identify.

5) Connect the frontend
- Open app.js.
- Replace AUTH_API with your deployed Worker origin, for example:
    const AUTH_API = "https://dispatchdesk-auth.example.workers.dev";
- Commit and push the updated app.js to GitHub Pages.

6) Test
- Open the GitHub Pages website.
- Click Continue with Discord.
- Authorize the application.
- You should return to the dashboard signed in.

SECURITY / LIMITATIONS
- Never put the Discord Client Secret in app.js or any GitHub Pages file.
- The Worker issues a seven-day bearer session token stored in localStorage. Treat it as a credential; logout revokes it.
- This implements authentication only. It does not yet restrict users by Discord server membership or roles.
- Unit and call records are still stored in each browser's localStorage. Login does not yet synchronize records between dispatchers or enforce per-user permissions.
- For production use, add role/server authorization and move unit/call data to a shared database with server-side access checks.
