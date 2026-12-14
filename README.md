# Dayring

A simple, offline-first drag-and-drop daily timetable maker. All data stays private in your browser's `localStorage`—no accounts, no servers, and no API keys.

## Deploy to GitHub Pages

1. Push this repository to GitHub (on the `main` branch).
2. Open your repository on GitHub and go to **Settings → Pages**.
3. Under **Build and deployment → Source**, select **GitHub Actions** (do **not** select "Deploy from a branch" / `main`, because Vite needs to build `dist/` first).
4. Go to the **Actions** tab to confirm **Deploy Dayring to GitHub Pages** succeeds (or click **Run workflow** once), then open your live URL:
   `https://<username>.github.io/<repo-name>/`

## Install on iPhone (Home Screen App)

1. Open your live Dayring URL in **Safari**.
2. Tap **Share → Add to Home Screen**.
3. Note: iOS keeps Home Screen app storage separate from Safari. Use **Settings → Export JSON** / **Import JSON** whenever you want to back up or transfer your history.
