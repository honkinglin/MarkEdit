# Dropbox sync setup

MarkEdit syncs with Dropbox straight from the browser (OAuth 2 with PKCE, no secret, no server). The sync option appears only when the build has an app key.

1. Go to <https://www.dropbox.com/developers/apps> and choose **Create app**.
2. Choose **Scoped access**, then **App folder**. Name it (for example `MarkEdit`); files go to `Apps/<name>` in each user's Dropbox.
3. On the **Permissions** tab, enable `files.metadata.read`, `files.content.read`, `files.content.write`, and `account_info.read`, then **Submit**.
4. On the **Settings** tab, under **OAuth 2 → Redirect URIs**, add each origin you serve the app from, with a trailing slash:
   - your production site, e.g. `https://markedit.example.com/`
   - `http://localhost:5173/` for `npm run dev`
   - `http://localhost:4173/` for `npm run preview`
5. Copy the **App key** (not the secret) and set it as `VITE_DROPBOX_APP_KEY`:
   - locally, in `.env.local`: `VITE_DROPBOX_APP_KEY=your-app-key`
   - on Vercel, under Project → Settings → Environment Variables, then redeploy.
6. A new app is in development status: at first only your own account can connect; choose **Enable additional users** on the Settings tab to let others in (up to 500). Once 50 users have connected, apply for production in the console within two weeks, or new connections are paused until it is approved.

Tokens are kept in the browser's local storage. **Disconnect** revokes the token at Dropbox; the files stay in Dropbox and the documents stay in the browser.
