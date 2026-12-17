import base64
import binascii
import json
import logging

import httpx

from app.adapters.llm.openrouter import ZDR_PROVIDERS
from app.adapters.llm.prompts import portrait
from app.ports.images import GeneratedImage, ImageRefused, ImageUnavailable

logger = logging.getLogger(__name__)

URL = "https://openrouter.ai/api/v1/images"


class OpenRouterImages:
    """Portraits from an image model through OpenRouter (ADR-0036).

    Fails closed as the chat adapter does (ADR-0019 IMP-003): a provider outside the
    allowlist is refused before any request exists, and every request pins that one
    endpoint with zdr and no fallbacks. Under zdr the image comes back inline as
    base64; OpenRouter keeps no copy. `data_collection: deny` is left out, as in the
    embedder: it also excludes Vertex.
    """

    def __init__(
        self,
        *,
        api_key: str,
        model: str,
        provider: str,
        resolution: str = "1K",
        client: httpx.Client | None = None,
        allowed: frozenset[str] = ZDR_PROVIDERS,
    ) -> None:
        if provider not in allowed:
            raise ValueError(f"{provider!r} is not on the zero-retention allowlist")
        self.model = model
        self._resolution = resolution
        self._provider = {"only": [provider], "zdr": True, "allow_fallbacks": False}
        # An image takes seconds to make; the read timeout allows for it.
        self._client = client or httpx.Client(timeout=httpx.Timeout(90, connect=10))
        self._headers = {"Authorization": f"Bearer {api_key}"}

    def portrait(
        self, *, description: str, style: str, setting: str | None = None
    ) -> GeneratedImage:
        body = {
            "model": self.model,
            "prompt": portrait.compose(description, style, setting),
            "aspect_ratio": portrait.ASPECT_RATIO,
            "resolution": self._resolution,
            "n": 1,
            "response_format": "b64_json",
            "provider": self._provider,
        }
        try:
            response = self._client.post(URL, json=body, headers=self._headers)
        except httpx.HTTPError as exc:
            raise ImageUnavailable(f"OpenRouter images: {type(exc).__name__}") from exc
        if response.status_code == 403 and _error_type(response) in {
            "content_policy_violation",
            "refusal",
        }:
            raise ImageRefused("the image model declined this description")
        if response.status_code != 200:
            raise ImageUnavailable(
                f"OpenRouter images: HTTP {response.status_code} "
                f"{_error_message(response)}"
            )
        try:
            payload = response.json()
            first = payload["data"][0]
            data = base64.b64decode(first["b64_json"], validate=True)
        except (ValueError, KeyError, IndexError, TypeError, binascii.Error) as exc:
            raise ImageUnavailable("OpenRouter images: malformed body") from exc
        cost = (payload.get("usage") or {}).get("cost")
        logger.info("portrait from %s", self.model)
        return GeneratedImage(
            data=data,
            media_type=str(first.get("media_type") or ""),
            model=self.model,
            cost_usd=float(cost) if isinstance(cost, int | float) else None,
        )


def _error(response: httpx.Response) -> dict:
    try:
        error = json.loads(response.content)["error"]
    except (ValueError, KeyError, TypeError):
        return {}
    return error if isinstance(error, dict) else {}


def _error_type(response: httpx.Response) -> str:
    error = _error(response)
    return str(
        error.get("error_type") or (error.get("metadata") or {}).get("error_type") or ""
    )


def _error_message(response: httpx.Response) -> str:
    """OpenRouter's error text, for the log; never shown to the GM."""
    return str(_error(response).get("message", ""))[:200]
