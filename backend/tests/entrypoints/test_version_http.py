"""#330: the server says which version it runs."""

import tomllib
from pathlib import Path

import pytest
from app.entrypoints.http import create_http_app
from app.ports.auth import Identity, InvalidToken
from fastapi.testclient import TestClient

PYPROJECT = Path(__file__).resolve().parents[2] / "pyproject.toml"


class Users:
    def verify(self, token: str) -> Identity:
        if token != "gm-token":
            raise InvalidToken("nope")
        return Identity(user_id="gm", email=None)


@pytest.fixture
def client() -> TestClient:
    app = create_http_app()
    app.state.token_verifier = Users()
    return TestClient(app)


def test_the_version_is_the_released_one(client: TestClient) -> None:
    response = client.get(
        "/api/v1/version", headers={"Authorization": "Bearer gm-token"}
    )
    assert response.status_code == 200
    released = tomllib.loads(PYPROJECT.read_text())["project"]["version"]
    assert response.json() == {"version": released}


def test_the_version_needs_a_token(client: TestClient) -> None:
    assert client.get("/api/v1/version").status_code == 401
