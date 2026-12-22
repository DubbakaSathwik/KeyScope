# Deployment

One free Render web service. You press Deploy; nothing deploys by itself.

## Before you start
1. The latest `main` on GitHub shows a green CI run.
2. The live test with real keys (T-304) has passed.
3. Have your NVIDIA key ready, and choose an access code: at least 12 characters, random, not used anywhere else.

## Set up Render (once)
1. Sign in to https://dashboard.render.com and connect your GitHub account.
2. Choose **New > Blueprint** and pick the `KeyScope` repository. Render reads `render.yaml`.
3. Enter `NVIDIA_API_KEY` and `ACCESS_CODE` when asked, then apply. The first build takes a few minutes.
4. Check that the service shows the **Free** plan and that auto-deploy is **off**.

If Render reports a problem in `render.yaml`, choose **New > Web Service** instead: Docker, Free plan, health check path `/health`, auto-deploy off, and the settings listed in `render.yaml`.

## Check it (after every deploy)
In GitHub, open **Actions > Check the live site > Run workflow** and enter the site's address. It uses no AI provider. Or run:
```bash
python3 scripts/check_live.py https://your-site.onrender.com
```
**If "a made-up address does not avoid the limits" fails,** clear `TRUSTED_IP_HEADER` in Render and redeploy. Limits then count all visitors together, which is safe but tighter.

**If the Render log says "TRUSTED_IP_HEADER is set but a request came without it",** Render does not send that header, so everyone already shares one set of limits.

Then open the site on a computer and a phone, scan with your own key, and try the judge.

## Update, undo, change settings
- **Update:** merge to `main`, wait for green CI, then **Manual Deploy > Deploy latest commit**.
- **Undo:** in the service's deploy list, choose the last good deploy and **Rollback**.
- **New access code or judge model:** change it under **Environment**, then redeploy. NVIDIA retires models, so if the judge stops working, try another `JUDGE_MODEL` first.

## Free plan
The server sleeps after about 15 quiet minutes. The next visitor waits about a minute, so open the site shortly before a demo. A paid instance removes the wait with no code change. Keep one instance only, because limits live in its memory.

## GitHub settings
- **Settings > Rules:** protect `main` and require the checks `backend`, `frontend`, `repository` and `image`.
- **Settings > Advanced Security:** turn on Dependabot alerts, secret scanning with push protection, and private vulnerability reporting.
- Leave CodeQL "default setup" off, because the weekly scan already runs CodeQL and the two conflict.
