# Putting the live demo online (free)

Do these steps **in order**. Each one says what to click or type and how to check that it worked.
Total time: about 45 minutes, mostly waiting. Only free plans are used.

What goes where:

| Piece | Service | Free plan notes |
|---|---|---|
| Database | **Neon** (Postgres), Singapore | 0.5 GB; our data is ~75 MB. Sleeps when idle, wakes in about a second. |
| Website **and** API | **Vercel** (Hobby), one project | The React site is static files. The FastAPI backend runs as one Python serverless function (`api/index.py`) in Singapore (`sin1`), next to the database. |
| Daily update | **GitHub Actions** | Free for public repos. Runs at 06:00 UTC (11:30 IST). |

Why Vercel for the API: a serverless function starts in about a second when it has been idle,
instead of the ~1 minute a sleeping free Render server takes. To make that possible the hosted API
uses a slim list of libraries (the root `requirements.txt`, ~55 MB). In demo mode it never needs
numpy or pandas, because the 20-year statistics are pre-computed (step 1).

Commands below are for **PowerShell** on Windows, run in the project folder
(`D:\Company Projects\Plutas AI`), with `docker compose up` already running.

---

## Step 1: Build the demo data on your PC (5 minutes)

The hosted server can't hold the ~500 MB of IMD files, so we pre-compute what the website needs:

```powershell
docker compose exec backend python -m app.demo.build
```

**Check:** the last line says `Map click panel: 4964 cells saved`.

(Airflow's daily `refresh_insights` task keeps the Hyderabad part of this up to date afterwards.)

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

It should print about `10065`. (The doubled `''` quotes are on purpose: that's how PowerShell
passes a `'` through.)

---

## Step 5: Put the website and the API on Vercel (5 minutes)

1. Go to https://vercel.com and click **Sign Up**. Choose the **Hobby** (free) plan and continue
   with GitHub.
2. Click **Add New…** → **Project** → **Import** next to `trigger-atlas`.
3. **Root Directory:** leave it as `./` (the whole repo). **Don't** pick `frontend`: the API in
   `api/` must be included too.
4. **Framework Preset:** `Other`. Leave the build settings alone: `vercel.json` sets them (build the
   React app in `frontend/`, run `api/index.py` as a function in Singapore).
5. Open **Environment Variables** and add one:
   - Key: `DATABASE_URL`
   - Value: your `NEON_URL`
6. Click **Deploy** and wait ~3 minutes.
7. Click the preview to open your site, e.g. `https://trigger-atlas.vercel.app`.

**Check:**
- Open `https://YOUR-SITE.vercel.app/api/demo/status`. You should see `"demo_mode": true`.
- The Start page shows "74%" and "18 → 7".
- In Vercel: project → **Settings** → **Functions** → **Function Region** says
  **Singapore (sin1)**, the same region as Neon.

---

## Step 6: Turn on the daily update (GitHub Actions)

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

## Step 7: Add the link to the README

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
| `/api/...` returns an error about the database | `DATABASE_URL` is missing or wrong in Vercel: project → **Settings** → **Environment Variables**, fix it, then **Deployments** → ⋯ → **Redeploy**. |
| Site loads but the numbers say "no pre-computed answer" | The demo data isn't in Neon. Do steps 1 and 4 again. |
| First request after a quiet hour takes 1–2 s | Normal: the function and Neon wake up. Later requests are fast. |
| GitHub Action fails at "fetch_weather (IMD)" | IMD hadn't published yesterday's file yet. The step already retries 4 times over an hour. Run the workflow again later, or tomorrow. Nothing is paid on a day without data. |
| GitHub Action fails at "Apply database migrations" | The `DATABASE_URL` secret is wrong. Paste the Neon URL again (no spaces, no quotes). |
| The daily run stopped after ~2 months | GitHub pauses scheduled workflows in repos with no activity for 60 days. Open the Actions tab and re-enable it, or push any commit. |
| Vercel build fails | Open the deployment's **Build Logs**. Make sure Root Directory is `./`, not `frontend`. |

### Updating the hosted data later

Once a year, after IMD publishes the previous year's file, the 20-year statistics can move forward
a year. Rebuild locally (step 1) and copy again (step 4). Step 4 **replaces** the hosted database, so
payouts the GitHub Action recorded there are replaced by your local ones. Both come from the same
data and the same rules, so they should match.

### Plan B: the API on Render

If the Vercel function ever can't be used (for example, a future limit change), the previous setup
ran the API on Render's free plan (it sleeps when idle, so the first visit takes ~1 minute). The files
for it are in git history, in commit `7230be5`: `render.yaml` (Render Blueprint, `DEMO_MODE=1`) and
`frontend/vercel.json` (sends `/api/...` from the Vercel site to Render).
