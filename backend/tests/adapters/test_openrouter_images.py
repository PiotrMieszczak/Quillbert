import base64
import json

import httpx
import pytest
from app.adapters.llm.fake_images import PNG
from app.adapters.llm.openrouter_images import OpenRouterImages
from app.adapters.llm.prompts import portrait
from app.ports.images import PORTRAIT_STYLES, ImageRefused, ImageUnavailable


def _images(handler, provider: str = "google-vertex/global") -> OpenRouterImages:
    return OpenRouterImages(
        api_key="sk-test",
        model="google/gemini-3.1-flash-lite-image",
        provider=provider,
        client=httpx.Client(transport=httpx.MockTransport(handler)),
    )


def _ok(cost: float | None = 0.034) -> httpx.Response:
    return httpx.Response(
        200,
        json={
            "created": 1,
            "data": [
                {"b64_json": base64.b64encode(PNG).decode(), "media_type": "image/png"}
            ],
            "usage": {"cost": cost},
        },
    )


def test_every_request_is_pinned_to_one_zero_retention_endpoint() -> None:
    sent: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == "https://openrouter.ai/api/v1/images"
        sent.append(json.loads(request.content))
        return _ok()

    image = _images(handler).portrait(description="An old abbess", style="ink")

    body = sent[0]
    assert body["provider"] == {
        "only": ["google-vertex/global"],
        "zdr": True,
        "allow_fallbacks": False,
    }
    assert body["response_format"] == "b64_json"
    assert body["n"] == 1
    assert body["resolution"] == "1K"
    assert body["prompt"].endswith("Character: An old abbess")
    assert portrait.STYLES["ink"] in body["prompt"]
    assert image.data == PNG
    assert image.cost_usd == 0.034


def test_a_provider_outside_the_allowlist_is_refused_before_any_request() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise AssertionError("no request may be sent")

    with pytest.raises(ValueError, match="allowlist"):
        _images(handler, provider="google-ai-studio")


@pytest.mark.parametrize("error_type", ["content_policy_violation", "refusal"])
def test_a_content_block_is_a_refusal(error_type: str) -> None:
    response = httpx.Response(
        403, json={"error": {"message": "SAFETY", "error_type": error_type}}
    )
    with pytest.raises(ImageRefused):
        _images(lambda _r: response).portrait(description="x", style="painterly")


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(502, json={"error": {"message": "upstream"}}),
        httpx.Response(403, json={"error": {"message": "key limit"}}),
        httpx.Response(200, json={"data": []}),
        httpx.Response(200, json={"data": [{"b64_json": "not base64!"}]}),
    ],
)
def test_a_failure_is_unavailable(response: httpx.Response) -> None:
    with pytest.raises(ImageUnavailable):
        _images(lambda _r: response).portrait(description="x", style="painterly")


def test_a_dropped_connection_is_unavailable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("down", request=request)

    with pytest.raises(ImageUnavailable):
        _images(handler).portrait(description="x", style="painterly")


def test_every_offered_style_has_a_prompt_line() -> None:
    assert set(portrait.STYLES) == set(PORTRAIT_STYLES)
