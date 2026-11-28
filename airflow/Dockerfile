# Airflow image + a separate Python environment for OUR pipeline code.
#
# Why separate: Airflow 3.0.2 pins SQLAlchemy 1.4, but our models use SQLAlchemy 2.0.
# Installing both in one environment is impossible. So Airflow keeps its own packages,
# and our code runs with /opt/airflow/atlas-venv/bin/python, which has backend/requirements.txt.
FROM apache/airflow:3.0.2-python3.11

COPY requirements.txt /tmp/atlas-requirements.txt
# PIP_USER=false: the base image may tell pip to install into the user folder,
# which doesn't work inside a virtual environment.
RUN python -m venv /opt/airflow/atlas-venv \
    && PIP_USER=false /opt/airflow/atlas-venv/bin/pip install --no-cache-dir -r /tmp/atlas-requirements.txt
