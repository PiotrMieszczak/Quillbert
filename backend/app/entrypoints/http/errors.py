import logging

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.domain.campaigns import UnknownSystem
from app.domain.connections import ToolNotAllowed
from app.domain.shared import (
    Conflict,
    DomainError,
    FileTooLarge,
    NotFound,
    RateLimited,
    UnsupportedFileType,
    ValidationFailed,
)
from app.domain.sheets import StatsInvalid
from app.ports.images import ImageRefused, ImageUnavailable
from app.ports.llm import LLMError
from app.ports.mcp import AddressRefused, McpError

logger = logging.getLogger(__name__)


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AddressRefused)
    async def refused(_request: Request, _exc: AddressRefused) -> JSONResponse:
        # One message for every refused address, so the API cannot map a network.
        return JSONResponse(
            status_code=422, content={"detail": "this address cannot be used"}
        )

    @app.exception_handler(McpError)
    async def unreachable(_request: Request, exc: McpError) -> JSONResponse:
        # The client's messages never carry the token or the URL.
        return JSONResponse(status_code=502, content={"detail": str(exc)})

    @app.exception_handler(ImageRefused)
    async def image_refused(_request: Request, _exc: ImageRefused) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content={
                "detail": "The image model declined this description. "
                "Try different wording."
            },
        )

    @app.exception_handler(ImageUnavailable)
    async def image_unavailable(
        _request: Request, exc: ImageUnavailable
    ) -> JSONResponse:
        # The provider's own message goes to the log, not to the GM.
        logger.warning("image generation failed: %s", exc)
        return JSONResponse(
            status_code=502,
            content={"detail": "Couldn't make an image right now. Try again."},
        )

    @app.exception_handler(LLMError)
    async def model_failed(_request: Request, exc: LLMError) -> JSONResponse:
        logger.warning("model call failed: %s", exc)
        return JSONResponse(
            status_code=502,
            content={"detail": "Quillbert couldn't do that right now. Try again."},
        )

    @app.exception_handler(RateLimited)
    async def limited(_request: Request, exc: RateLimited) -> JSONResponse:
        return JSONResponse(
            status_code=429, content={"detail": str(exc)}, headers={"Retry-After": "60"}
        )

    @app.exception_handler(NotFound)
    async def not_found(_request: Request, exc: NotFound) -> JSONResponse:
        return JSONResponse(status_code=404, content={"detail": str(exc)})

    @app.exception_handler(Conflict)
    async def conflict(_request: Request, exc: Conflict) -> JSONResponse:
        return JSONResponse(status_code=409, content={"detail": str(exc)})

    @app.exception_handler(ValidationFailed)
    async def invalid(_request: Request, exc: ValidationFailed) -> JSONResponse:
        return JSONResponse(status_code=400, content={"detail": str(exc)})

    @app.exception_handler(ToolNotAllowed)
    async def tool_not_allowed(_request: Request, exc: ToolNotAllowed) -> JSONResponse:
        return JSONResponse(status_code=422, content={"detail": str(exc)})

    @app.exception_handler(UnknownSystem)
    async def unknown_system(_request: Request, exc: UnknownSystem) -> JSONResponse:
        return JSONResponse(status_code=422, content={"detail": str(exc)})

    @app.exception_handler(StatsInvalid)
    async def stats_invalid(_request: Request, exc: StatsInvalid) -> JSONResponse:
        return JSONResponse(status_code=422, content={"detail": str(exc)})

    @app.exception_handler(UnsupportedFileType)
    async def unsupported(_request: Request, exc: UnsupportedFileType) -> JSONResponse:
        return JSONResponse(status_code=415, content={"detail": str(exc)})

    @app.exception_handler(FileTooLarge)
    async def too_large(_request: Request, exc: FileTooLarge) -> JSONResponse:
        return JSONResponse(status_code=413, content={"detail": str(exc)})

    @app.exception_handler(DomainError)
    async def domain(_request: Request, exc: DomainError) -> JSONResponse:
        return JSONResponse(status_code=400, content={"detail": str(exc)})
