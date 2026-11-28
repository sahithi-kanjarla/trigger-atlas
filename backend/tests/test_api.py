"""The HTTP endpoints, called through FastAPI's TestClient (no real server needed)."""
from datetime import date, timedelta

from sqlalchemy import func, select

from app.models import Payout, ReviewItem
from app.pipeline.evaluate_policies import record_day
from conftest import DAY


def new_policy_body(product_id, **overrides):
    body = {
        "holder_name": "Meena", "role": "street vendor", "pincode": "500002",
        "product_id": product_id, "start_date": "2026-06-01", "end_date": "2027-05-31", "premium": "699",
    }
    return {**body, **overrides}


def test_create_and_list_policies(client, make_policy):
    product_id = make_policy().product_id

    created = client.post("/policies", json=new_policy_body(product_id))
    assert created.status_code == 201
    assert created.json()["pincode"] == "500002"

    listed = client.get("/policies").json()
    assert [p["holder_name"] for p in listed] == ["Ravi Kumar", "Meena"]


def test_create_policy_rejects_bad_input(client, make_policy):
    product_id = make_policy().product_id
    bad_dates = new_policy_body(product_id, start_date="2027-01-01", end_date="2026-01-01")
    assert client.post("/policies", json=bad_dates).status_code == 422
    assert client.post("/policies", json=new_policy_body(product_id, pincode="999999")).status_code == 422
    assert client.post("/policies", json=new_policy_body(999)).status_code == 422


def test_payouts_and_review_queue_by_date(client, session, make_policy, add_reading):
    make_policy(pincode="500081")
    make_policy(pincode="500032", holder_name="Sravani")
    add_reading("500081", 125.0)
    record_day(session, DAY)
    session.commit()

    [payout] = client.get("/payouts", params={"date": DAY.isoformat()}).json()
    assert payout["amount"] == "600.00" and payout["holder_name"] == "Ravi Kumar"
    [item] = client.get("/review-queue", params={"date": DAY.isoformat()}).json()
    assert item["holder_name"] == "Sravani"
    assert client.get("/payouts", params={"date": "2026-10-15"}).json() == []


def test_replay_endpoint_is_a_dry_run(client, session, make_policy, add_reading):
    make_policy(pincode="500081")
    make_policy(pincode="500032")
    add_reading("500081", 160.0)

    body = client.get("/replay", params={"date": DAY.isoformat()}).json()

    assert body["dry_run"] is True
    assert body["summary"] == {
        "policies": 2, "would_pay": 1, "total_amount": "1000", "no_payout": 0, "needs_review": 1,
    }
    assert "08:30 IST on 2026-10-13" in body["rain_window"]
    assert session.scalar(select(func.count()).select_from(Payout)) == 0
    assert session.scalar(select(func.count()).select_from(ReviewItem)) == 0


def test_replay_rejects_future_dates(client):
    tomorrow = (date.today() + timedelta(days=1)).isoformat()
    assert client.get("/replay", params={"date": tomorrow}).status_code == 422


def test_products_and_pincodes(client, make_policy):
    make_policy()
    [product] = client.get("/products").json()
    assert product["tiers"][0]["min_rain_mm"] == 80

    pins = {p["pincode"]: p for p in client.get("/pincodes").json()}
    assert len(pins) == 15
    assert pins["500081"]["area"] == "Madhapur"
    # Madhapur and Ameerpet are ~8 km apart and fall in the same 25 km IMD cell.
    same_cell = lambda p: (p["cell_lat"], p["cell_lon"])
    assert same_cell(pins["500081"]) == same_cell(pins["500038"]) == (17.5, 78.5)
