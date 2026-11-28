# Putting the live demo online (free)

Do these steps **in order**. Each one says what to click or type and how to check that it worked.
Total time: about an hour, mostly waiting.

What goes where:

| Piece | Service | Free plan notes |
|---|---|---|
| Database | **Neon** (Postgres) | 0.5 GB; our data is ~75 MB. Sleeps when idle, wakes in about a second. |
| API (FastAPI) | **Render** | Sleeps after 15 min idle; the first visit then takes ~1 minute to wake it. |
| Website (React) | **Vercel** | Always on. Forwards `/api/...` to Render. |
| Daily update | **GitHub Actions** | Free for public repos. Runs at 06:00 UTC (11:30 IST). |

Commands below are for **PowerShell** on Windows, run in the project folder
(`D:\Company Projects\Plutas AI`), with `docker compose up` already running.

---

## Step 1: Build the demo data on your PC (5 minutes)

The hosted server can't hold the ~500 MB of IMD files, so we pre-compute what the website needs:

```powershell
docker compose exec backend python -m app.demo.build
```

**Check:** the last line says `Map click panel: 4964 cells saved`.

---

## Step 2: Put the code on GitHub

1. Go to https://github.com/new
2. Repository name: `trigger-atlas`. Choose **Public** (GitHub Actions is free for public repos).
   **Don't** tick "Add a README", ".gitignore" or "license": the project already has them.
3. Click **Create repository**.
4. In PowerShell (replace `YOUR-USERNAME`):

   ```powershell
   git remote add origin https://github.com/YOUR-USERNAME/trigger-atlas.git
   git push -u origin main
   ```

   If a browser window asks you to sign in to GitHub, do so.

**Check:** refresh the GitHub page and you should see the files and the README with screenshots.
(`.env` and `CLAUDE.md` are git-ignored, so they are not uploaded.)

---

## Step 3: Create the database on Neon

1. Go to https://neon.tech and click **Sign up**. "Continue with GitHub" is easiest.
2. Create a project:
   - Project name: `trigger-atlas`
   - Postgres version: the default is fine
   - Region: **AWS Asia Pacific (Singapore)**, the closest to India
3. On the project dashboard click **Connect**. Make sure **Connection pooling is OFF**, so you get the
   "direct" connection string, then copy it. It looks like:

   ```
   postgresql://neondb_owner:abc123...@ep-cool-name-123456.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require
   ```

4. Paste it into a private note. **This is a password: never commit it or post it anywhere.**
   Below it is called `NEON_URL`.

---

## Step 4: Copy your local database to Neon (2 minutes)

This copies everything (policies, 20 years of PIN-code readings, payouts and the demo data from step 1)
from your Docker database into Neon. Put your `NEON_URL` between the double quotes:

```powershell
docker compose exec -e "TARGET_DATABASE_URL=NEON_URL" postgres sh -c 'pg_dump -U atlas --no-owner --no-privileges --clean --if-exists trigger_atlas | psql -q -v ON_ERROR_STOP=1 $TARGET_DATABASE_URL > /dev/null'
```

It prints nothing when it works (errors would show).

`--clean` means "replace what is in the target". Only ever run this with the **Neon** URL.

**Check:**

```powershell
docker compose exec -e "TARGET_DATABASE_URL=NEON_URL" postgres sh -c 'psql $TARGET_DATABASE_URL -c ''select count(*) from demo_cache'''
```

It should print about `10050`. (The doubled `''` quotes are on purpose: that's how PowerShell
passes a `'` through.)

---

## Step 5: Start the API on Render (10 minutes)

1. Go to https://render.com and click **Get Started**, then sign up with GitHub.
2. Click **New +** → **Blueprint**.
3. Connect your GitHub account if asked, then pick the `trigger-atlas` repo. Render finds `render.yaml`.
4. It asks for **DATABASE_URL**: paste your `NEON_URL`. (`DEMO_MODE=1` is already set by the file.)
5. Click **Apply** / **Deploy Blueprint** and wait for the build (5–10 minutes). The log ends with
   `Uvicorn running on http://0.0.0.0:...`.
6. Open the service and copy its URL at the top, e.g. `https://trigger-atlas-api.onrender.com`.

**Check:** open `https://trigger-atlas-api.onrender.com/demo/status` in your browser. You should see
`"demo_mode": true`.

> **If your URL is different** (Render adds letters when the name is taken, e.g.
> `trigger-atlas-api-x7k2.onrender.com`): open `frontend/vercel.json`, replace
> `trigger-atlas-api.onrender.com` with your address, then run
> `git commit -am "Point Vercel at my Render URL"` and `git push`.

---

## Step 6: Put the website on Vercel (5 minutes)

1. Go to https://vercel.com and click **Sign Up**, then continue with GitHub.
2. Click **Add New…** → **Project** → **Import** next to `trigger-atlas`.
3. **Root Directory:** click **Edit** and choose `frontend`. (Important!)
4. Framework should show **Vite**. Leave the build settings as they are.
5. Click **Deploy** and wait ~2 minutes.
6. Click the preview to open your site, e.g. `https://trigger-atlas.vercel.app`.

**Check:** the Start page shows "74%" and "18 → 7". If the numbers don't load the first time, the
Render server was asleep: wait one minute and refresh.

---

## Step 7: Turn on the daily update (GitHub Actions)

1. On GitHub, open your repo → **Settings** → **Secrets and variables** → **Actions**.
2. Click **New repository secret**:
   - Name: `DATABASE_URL`
   - Secret: your `NEON_URL`
   - Click **Add secret**.
3. Open the **Actions** tab. If GitHub asks, click **I understand my workflows, go ahead and enable them**.
4. Click **Daily pipeline (hosted demo)** on the left → **Run workflow** → leave the date empty →
   **Run workflow**.
5. Wait ~10 minutes (the Open-Meteo step fetches ~1,270 points slowly on purpose, to respect its rate limit).

**Check:** the run gets a green tick. On your website a grey line under the menu now says
"Live demo, updated every morning (last: rain day …)".

From now on it runs by itself every day at 06:00 UTC (11:30 IST).

---

## Step 8: Add the link to the README

In `README.md`, replace `https://<your-project>.vercel.app` with your Vercel URL, then:

```powershell
git commit -am "Add live demo link"
git push
```

Vercel redeploys automatically on every push.

---

## If something goes wrong

| Problem | Fix |
|---|---|
| Website shows errors on first visit | Render's free server was asleep. Wait a minute and refresh. |
| GitHub Action fails at "fetch_weather (IMD)" | IMD hadn't published yesterday's file yet. The step already retries 4 times over an hour. Run the workflow again later, or tomorrow. Nothing is paid on a day without data. |
| GitHub Action fails at "Apply database migrations" | The `DATABASE_URL` secret is wrong. Paste the Neon URL again (no spaces, no quotes). |
| The daily run stopped after ~2 months | GitHub pauses scheduled workflows in repos with no activity for 60 days. Open the Actions tab and re-enable it, or push any commit. |
| Render build fails | Open the Render log. Usually DATABASE_URL is missing: set it under the service's **Environment** tab. |

### Updating the hosted data later

Once a year, after IMD publishes the previous year's file, the 20-year statistics can move forward
a year. Rebuild locally (step 1) and copy again (step 4). Step 4 **replaces** the hosted database, so
payouts the GitHub Action recorded there are replaced by your local ones. Both come from the same
data and the same rules, so they should match.
