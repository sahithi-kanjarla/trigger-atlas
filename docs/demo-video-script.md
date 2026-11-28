# 90-second demo video script

**Setup:** record the live site (or `localhost:4000`) full-screen at 1440×900 in a light browser theme,
with no other tabs or bookmarks visible. Before recording, open each page once so the serverless API is
awake and the data is cached. Speak slowly. The script is about 210 words, which fits in 90 s.
Free tools: OBS Studio or the Windows Snipping Tool's screen recorder.

| # | Time | On screen | Say |
|---|---|---|---|
| 1 | 0:00–0:10 | **Start page.** Hold on the headline "Rain insurance that pays automatically. How fair is it?" | "This is Trigger Atlas: a rain-insurance engine for India, built on twenty years of official IMD rainfall data." |
| 2 | 0:10–0:22 | Click **See the 2020 flood replay**. The Hyderabad page opens on 14 Oct 2020: "190 mm fell… ₹11,500". Hover one red PIN on the map. | "Parametric insurance pays when a measurement crosses a line. No claim form. On the night of the 2020 Hyderabad floods, all fifteen sample policyholders would have been paid automatically." |
| 3 | 0:22–0:35 | Scroll slowly to **Behind the scenes**: the pipeline steps, then the payouts and review queue. | "Every morning a pipeline fetches IMD data, validates it, and records payouts. It is idempotent, so a policy is never paid twice for the same day, and missing or impossible data goes to a review queue instead of paying." |
| 4 | 0:35–0:50 | Go to **Map**. Pick **Key days → 14 Oct 2020**. The storm appears over Telangana. Click near Hyderabad: the panel shows 190 mm, the 30-day chart and the 7-of-20-years backtest. | "The same engine works anywhere in India. Click a spot and you see the rain that day, the last thirty days against the trigger, and how often it would have paid over twenty years." |
| 5 | 0:50–1:08 | Go to **Insights**. Point at **74 %**, then at the Gachibowli 116 mm / Madhapur 15 mm cards. | "But rain is very local. On 74 % of heavy-rain days, only one of two neighbouring areas crossed the line. On 9 October 2022, Gachibowli got 116 millimetres and was paid; Madhapur, next door, got 15 and wasn't. That's basis risk." |
| 6 | 1:08–1:20 | Point at **18 → 7** and the cost bars (1.0× / 2.3× / 4.0×). | "So I tested rules on twenty years of data. Letting a neighbour count from 100 millimetres cuts missed payouts from 18 to 7 for about 2.3 times the cost, versus four times if any neighbour counts." |
| 7 | 1:20–1:30 | Quick cut: GitHub repo **README** architecture diagram, then the green **Actions** run. End on the Start page. | "FastAPI, Postgres, Airflow locally, and a daily GitHub Actions job keeping this live demo current. The weather data is real; the policies are samples." |

**Tips**
- Keep the mouse still while speaking, and move it only to point.
- If the first load is slow (the API and database waking up after a quiet spell), cut that part out in editing.
- Export at 1080p. Add captions: many people watch muted on LinkedIn.
