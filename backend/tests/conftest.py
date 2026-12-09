from pathlib import Path
from typing import Generator

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import Session, sessionmaker

from app.database.connection import build_sqlite_engine, get_db, init_db
from app.main import app


@pytest.fixture()
def isolated_db_session(tmp_path: Path) -> Generator[Session, None, None]:
    """Provide an isolated temporary SQLite database for each test."""
    db_file = tmp_path / "test_aarogyapod.db"
    test_engine = build_sqlite_engine(f"sqlite:///{db_file.as_posix()}", is_file_backed=False)
    init_db(target_engine=test_engine)
    TestingSessionLocal = sessionmaker(
        autocommit=False, autoflush=False, bind=test_engine, class_=Session
    )
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        test_engine.dispose()


@pytest.fixture()
def client(isolated_db_session: Session) -> Generator[TestClient, None, None]:
    """FastAPI TestClient wired to the isolated temporary SQLite session."""

    def _override_get_db() -> Generator[Session, None, None]:
        yield isolated_db_session

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
