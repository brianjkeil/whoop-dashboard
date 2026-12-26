# WHOOP dashboard

Daily WHOOP dashboard, rebuilt every morning from 7 AM Eastern by GitHub Actions, which retries hourly until that day's WHOOP score is in, and published with GitHub Pages.

- `data/Tools/sync_whoop.mjs` pulls the last ~25 days straight from the WHOOP API.
- The WHOOP refresh token is stored encrypted in `data/token.enc`. The key lives only in the `TOKEN_KEY` repository secret. Client ID and secret live in repository secrets too.
- `index.html` is the dashboard; `whoop-sleep-timing.html` is the sleep timing page.
