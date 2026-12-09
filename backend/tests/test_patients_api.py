from datetime import date, datetime, timedelta, timezone
import uuid

from sqlalchemy.orm import Session

from app.database.connection import check_db_connection, init_db


def _valid_patient_payload(**overrides):
    payload = {
        "full_name": "Lakshmi Narayana",
        "age_years": 58,
        "date_of_birth": None,
        "gender": "female",
        "mobile_number": "+91 9845012345",
        "village_location": "Mandya",
        "preferred_language": "kn",
        "consent": {
            "consent_given": True,
            "consent_timestamp": datetime.now(timezone.utc).isoformat(),
            "consent_version": "AAROGYAPOD-CONSENT-V1.0",
            "consent_language": "kn",
            "consent_text_snapshot": "Consent confirmed for screening.",
        },
        "submission_key": str(uuid.uuid4()),
    }
    payload.update(overrides)
    return payload


def test_health_endpoint(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["database"]["status"] == "connected"
    assert body["database"]["engine"] == "sqlite"
    assert "service_role" not in str(body).lower()


def test_database_connection_and_repeatable_init(isolated_db_session: Session):
    assert check_db_connection(isolated_db_session) is True
    # Running init_db repeatedly on existing engine must be safe and non-destructive
    init_db(target_engine=isolated_db_session.get_bind())
    assert check_db_connection(isolated_db_session) is True


def test_successful_patient_registration_and_idempotency(client):
    payload = _valid_patient_payload()
    response = client.post("/api/patients", json=payload)
    assert response.status_code == 201
    body = response.json()
    assert body["status"] == "success"
    data = body["data"]
    assert uuid.UUID(data["id"])
    assert data["patient_code"].startswith("AP-")
    assert data["mobile_number"] == "9845012345"
    assert data["storage_source"] == "fastapi_sqlite_api"
    assert data["consent"]["consent_given"] is True

    # Re-sending same submission_key returns existing record safely without duplicate
    replay = client.post("/api/patients", json=payload)
    assert replay.status_code == 201
    assert replay.json()["data"]["id"] == data["id"]


def test_registration_without_consent_rejected(client):
    payload = _valid_patient_payload()
    payload["consent"]["consent_given"] = False

    response = client.post("/api/patients", json=payload)
    assert response.status_code == 422
    assert response.json()["status"] == "error"
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_invalid_age_and_future_dob_rejected(client):
    too_old = _valid_patient_payload(age_years=150)
    resp_old = client.post("/api/patients", json=too_old)
    assert resp_old.status_code == 422

    negative = _valid_patient_payload(age_years=-2)
    resp_neg = client.post("/api/patients", json=negative)
    assert resp_neg.status_code == 422

    tomorrow = (date.today() + timedelta(days=1)).isoformat()
    future_dob = _valid_patient_payload(age_years=None, date_of_birth=tomorrow)
    resp_dob = client.post("/api/patients", json=future_dob)
    assert resp_dob.status_code == 422


def test_invalid_mobile_number_rejected(client):
    payload = _valid_patient_payload(mobile_number="12345")
    response = client.post("/api/patients", json=payload)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_duplicate_patient_code_returns_conflict(client):
    first = _valid_patient_payload(patient_code="AP-TEST-0001")
    resp1 = client.post("/api/patients", json=first)
    assert resp1.status_code == 201

    second = _valid_patient_payload(patient_code="AP-TEST-0001")
    resp2 = client.post("/api/patients", json=second)
    assert resp2.status_code == 409
    assert resp2.json()["error"]["code"] == "CONFLICT"


def test_retrieve_patient_by_uuid(client):
    created = client.post("/api/patients", json=_valid_patient_payload()).json()["data"]
    fetched = client.get(f"/api/patients/{created['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["data"]["id"] == created["id"]

    missing = client.get(f"/api/patients/{uuid.uuid4()}")
    assert missing.status_code == 404

    malformed = client.get("/api/patients/not-a-uuid")
    assert malformed.status_code == 422


def test_retrieve_patient_by_code(client):
    created = client.post("/api/patients", json=_valid_patient_payload()).json()["data"]
    fetched = client.get(f"/api/patients/by-code/{created['patient_code'].lower()}")
    assert fetched.status_code == 200
    assert fetched.json()["data"]["patient_code"] == created["patient_code"]

    missing = client.get("/api/patients/by-code/AP-9999-9999")
    assert missing.status_code == 404


def test_search_by_mobile_number_single_and_multiple(client):
    p1 = _valid_patient_payload(full_name="Anita Devi", mobile_number="9988776655")
    p2 = _valid_patient_payload(full_name="Mohan Kumar", mobile_number="9988776655")
    assert client.post("/api/patients", json=p1).status_code == 201
    assert client.post("/api/patients", json=p2).status_code == 201

    res = client.get("/api/patients/search", params={"query": "9988776655"})
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["kind"] == "multiple"
    assert len(data["matches"]) == 2


def test_search_with_no_matching_patient(client):
    res = client.get("/api/patients/search", params={"query": "9000000000"})
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["kind"] == "none"
    assert data["matches"] == []


def test_invalid_request_payload_rejected(client):
    bad_payload = {"full_name": "X", "unexpected_field": True}
    res = client.post("/api/patients", json=bad_payload)
    assert res.status_code == 422
    body = res.json()
    assert body["status"] == "error"
    assert body["error"]["code"] == "VALIDATION_ERROR"
    assert len(body["error"]["details"]) >= 1
