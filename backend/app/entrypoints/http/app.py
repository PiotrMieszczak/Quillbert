from collections.abc import Callable
from contextlib import AbstractAsyncContextManager

from fastapi import FastAPI

from app.entrypoints.http.errors import register_error_handlers
from app.entrypoints.http.routers.adventures import router as adventures_router
from app.entrypoints.http.routers.assistant import router as assistant_router
from app.entrypoints.http.routers.campaigns import router as campaigns_router
from app.entrypoints.http.routers.characters import router as characters_router
from app.entrypoints.http.routers.connections import catalog_router
from app.entrypoints.http.routers.connections import router as connections_router
from app.entrypoints.http.routers.crucible import router as crucible_router
from app.entrypoints.http.routers.documents import library_router
from app.entrypoints.http.routers.documents import router as documents_router
from app.entrypoints.http.routers.factions import router as factions_router
from app.entrypoints.http.routers.maps import router as maps_router
from app.entrypoints.http.routers.notes import router as notes_router
from app.entrypoints.http.routers.quests import router as quests_router
from app.entrypoints.http.routers.regions import router as regions_router
from app.entrypoints.http.routers.relationships import (
    router as relationships_router,
)
from app.entrypoints.http.routers.sessions import router as sessions_router
from app.entrypoints.http.routers.settings import router as settings_router
from app.entrypoints.http.routers.sheets import router as sheets_router
from app.entrypoints.http.routers.version import router as version_router


def create_http_app(
    *,
    api_docs: bool = False,
    lifespan: Callable[[FastAPI], AbstractAsyncContextManager[None]] | None = None,
) -> FastAPI:
    app = FastAPI(
        title="Quillbert",
        lifespan=lifespan,
        docs_url="/docs" if api_docs else None,
        redoc_url="/redoc" if api_docs else None,
    )
    register_error_handlers(app)
    app.include_router(campaigns_router)
    app.include_router(assistant_router)
    app.include_router(documents_router)
    app.include_router(notes_router)
    app.include_router(library_router)
    app.include_router(characters_router)
    app.include_router(factions_router)
    app.include_router(quests_router)
    app.include_router(adventures_router)
    app.include_router(crucible_router)
    app.include_router(regions_router)
    app.include_router(relationships_router)
    app.include_router(sessions_router)
    app.include_router(maps_router)
    app.include_router(sheets_router)
    app.include_router(connections_router)
    app.include_router(catalog_router)
    app.include_router(settings_router)
    app.include_router(version_router)
    return app
