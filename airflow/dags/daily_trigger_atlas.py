"""Daily pipeline skeleton. For now each task only prints a message.

This shows that Airflow finds and runs our DAG. Real logic arrives in Phase 6.
Schedule: 06:00 UTC = 11:30 IST, after IMD's rain day closes at 08:30 IST.
"""
from datetime import datetime

from airflow.sdk import dag, task


@dag(
    schedule="0 6 * * *",
    start_date=datetime(2026, 11, 1),
    catchup=False,  # don't run all the missed days since start_date
    tags=["trigger-atlas"],
)
def daily_trigger_atlas():
    @task
    def fetch_weather():
        print("TODO: fetch yesterday's rainfall for every policy location")

    @task
    def validate():
        print("TODO: flag missing / out-of-range readings")

    @task
    def evaluate_policies():
        print("TODO: record payouts (idempotent) and queue reviews")

    @task
    def refresh_insights():
        print("TODO: recompute rule-comparison stats")

    # >> sets the order: each task runs only after the previous one succeeds.
    fetch_weather() >> validate() >> evaluate_policies() >> refresh_insights()


daily_trigger_atlas()
