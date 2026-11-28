"""Daily Trigger Atlas pipeline: fetch weather -> validate -> payouts -> insights.

Airflow only ORCHESTRATES here: when to run, in what order, and what to do on failure.
The real work is plain Python commands in backend/app/pipeline/, which you can also run
by hand. They run in their own virtualenv (see airflow/Dockerfile for why).
The hosted demo has no Airflow: .github/workflows/daily-pipeline.yml runs the same
commands on the same schedule with GitHub Actions instead.

Schedule: 06:00 UTC = 11:30 IST. The run on day D processes day D-1 ("yesterday").

Retries: if a task fails (IMD hasn't published yet, network error, API limit) Airflow
waits and tries again: 30 min, then 1 h, 2 h, 3 h. IMD usually publishes within a day,
so a late file is handled by waiting, not by a human.

Idempotency: re-running any task for the same day gives the same end state, because
(1) the date comes from the run, not from "now", and (2) every write is an upsert on a
unique key. That is what makes automatic retries safe.
"""
from datetime import datetime, timedelta

from airflow.providers.standard.operators.bash import BashOperator
from airflow.sdk import Param, TaskGroup, dag

ATLAS_PYTHON = "/opt/airflow/atlas-venv/bin/python"
ATLAS_CODE = "/opt/atlas/backend"

# Jinja template that Airflow fills in when the task runs: the day before the run was
# due, or target_date if a manual run sets it. We use dag_run.run_after, not ds:
# in Airflow 3 a manual run can have NO logical date, and then ds doesn't exist.
# For scheduled runs run_after equals the logical date (06:00 UTC on day D).
TARGET_DATE = "{{ params.target_date or macros.ds_add(dag_run.run_after | ds, -1) }}"


def pipeline_step(task_id: str, command: str, env: dict | None = None) -> BashOperator:
    return BashOperator(
        task_id=task_id,
        bash_command=f"{ATLAS_PYTHON} -m app.pipeline.{command}",
        cwd=ATLAS_CODE,  # so "app" is importable
        env=env,
        append_env=True,  # add `env` to Airflow's own environment instead of replacing it
    )


@dag(
    schedule="0 6 * * *",
    start_date=datetime(2026, 11, 1),
    catchup=False,  # don't run all the missed days since start_date
    max_active_runs=1,  # one day at a time, so runs never compete for the same rows
    params={
        "target_date": Param(
            None,
            type=["null", "string"],
            format="date",
            description="Leave empty for yesterday, or pick a day to re-process.",
        )
    },
    default_args={
        "retries": 4,
        "retry_delay": timedelta(minutes=30),
        "retry_exponential_backoff": True,  # 30 min, 1 h, 2 h, ... (capped below)
        "max_retry_delay": timedelta(hours=3),
        "execution_timeout": timedelta(hours=1),  # a hung download fails instead of blocking
    },
    tags=["trigger-atlas"],
)
def daily_trigger_atlas():
    # Two independent fetch tasks in one group: if IMD is late, only the IMD task
    # waits and retries; the finished Open-Meteo fetch is not repeated.
    with TaskGroup("fetch_weather") as fetch_weather:
        pipeline_step("imd", f"fetch_weather --date {TARGET_DATE} --source imd")
        pipeline_step("open_meteo", f"fetch_weather --date {TARGET_DATE} --source open_meteo")

    validate = pipeline_step("validate", f"validate --date {TARGET_DATE}")

    # Pays on IMD readings marked 'ok'; missing/flagged ones go to the review queue.
    # Safe to retry or re-run: a policy is never paid twice for the same day.
    evaluate_policies = pipeline_step("evaluate_policies", f"evaluate_policies --date {TARGET_DATE}")

    # Recomputes the rule comparison, area mismatch and PIN backtests from the 20-year IMD
    # files (mounted read-only from the backend's cache, see docker-compose.yml) and saves
    # them in demo_cache, ready to be copied to the hosted demo.
    refresh_insights = pipeline_step("refresh_insights", "refresh_insights",
                                     env={"IMDLIB_CACHE": "/imd-cache"})

    # >> sets the order: each step runs only after the previous one succeeds.
    fetch_weather >> validate >> evaluate_policies >> refresh_insights


daily_trigger_atlas()
