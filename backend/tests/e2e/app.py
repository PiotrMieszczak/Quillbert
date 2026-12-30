"""The app the Playwright tests drive (ADR-0059): the real one, on a local Postgres,
with stand-ins for Supabase Auth, the chat model, the embedder and the image model.

Playwright starts it: `uvicorn tests.e2e.app:make --factory`, from backend/.
"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from alembic import command
from alembic.config import Config
from app.adapters.llm.fake_images import FakeImages
from app.composition import build_app, build_use_cases
from app.config import Settings
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.engine import make_url

from tests.e2e.auth import FakeSupabaseAuth
from tests.e2e.model import Script, ScriptedLLM, WordEmbedder

BACKEND = Path(__file__).resolve().parents[2]


def _local(url: str | None) -> str:
    """The tests migrate and fill this database, so it is never a shared one."""
    if url is None or make_url(url).host not in {"localhost", "127.0.0.1"}:
        raise RuntimeError("The end-to-end tests need DATABASE_URL on this machine.")
    return url


def _migrate(url: str) -> None:
    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option(
        "script_location", str(BACKEND / config.get_main_option("script_location"))
    )
    config.set_main_option("sqlalchemy.url", url.replace("%", "%%"))
    command.upgrade(config, "head")


def make() -> FastAPI:
    settings = Settings()
    if settings.supabase_url is None:
        raise RuntimeError("Set SUPABASE_URL to this server's own address.")
    _migrate(_local(settings.database_url))

    llm = ScriptedLLM()
    cases = build_use_cases(
        llm=llm,
        # Named as the real model: the migrated database expects its vectors.
        embedder=WordEmbedder(settings.embedding_model),
        images=FakeImages(),
    )
    worker = cases.worker
    if worker is None:
        raise RuntimeError("No ingestion worker was built, so no file would index.")
    app = build_app(cases)

    # build_app leaves the worker alone when it is handed its use cases.
    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        worker.start()
        yield
        worker.stop()

    app.router.lifespan_context = lifespan
    app.include_router(FakeSupabaseAuth(settings.supabase_url).router)

    @app.post("/e2e/scripts", status_code=204)
    def add_script(script: Script) -> None:
        if llm.scripts.setdefault(script.question, script) != script:
            raise HTTPException(409, "Another test scripted this question differently.")

    # The browser calls Supabase on its own origin.
    app.add_middleware(
        CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"]
    )
    return app
