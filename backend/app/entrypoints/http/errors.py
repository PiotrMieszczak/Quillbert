from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.domain.campaigns import UnknownSystem
from app.domain.connections import ToolNotAllowed
from app.domain.shared import (
    DomainError,
    FileTooLarge,
    NotFound,
    RateLimited,
    UnsupportedFileType,
    ValidationFailed,
)
from app.domain.sheets import StatsInvalid
from app.ports.mcp import AddressRefused, McpError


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

    @app.exception_handler(RateLimited)
    async def limited(_request: Request, exc: RateLimited) -> JSONResponse:
        return JSONResponse(
            status_code=429, content={"detail": str(exc)}, headers={"Retry-After": "60"}
        )

    @app.exception_handler(NotFound)
    async def not_found(_request: Request, exc: NotFound) -> JSONResponse:
        return JSONResponse(status_code=404, content={"detail": str(exc)})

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
