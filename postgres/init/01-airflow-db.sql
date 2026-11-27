-- Runs once, the first time the Postgres volume is created.
-- Gives Airflow its own user and database so its tables never mix with ours.
-- (Dev-only password. If you change it, also change AIRFLOW__DATABASE__SQL_ALCHEMY_CONN.)
CREATE USER airflow WITH PASSWORD 'airflow';
CREATE DATABASE airflow OWNER airflow;
