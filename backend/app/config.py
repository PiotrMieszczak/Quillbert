from pydantic import field_validator
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Runtime settings, read from the environment."""

    # postgresql+psycopg://user:password@host:5432/dbname. Unset: in-memory storage.
    database_url: str | None = None

    # https://<project-ref>.supabase.co. Unset: every authenticated route returns 401.
    supabase_url: str | None = None

    # Serve Swagger UI (/docs) and ReDoc (/redoc). Off unless set: private in prod.
    enable_api_docs: bool = False

    # Where uploaded files live (the local-disk FileStore). Mount a volume here.
    file_store_path: str = "./data/files"

    # Largest accepted upload, in MB.
    max_upload_mb: int = 200

    # OpenRouter key (OPEN_ROUTER_API_KEY). Unset: a fake embedder, no network.
    open_router_api_key: str | None = None

    # The one embedding model for every user and campaign (ADR-0021). Changing it is a
    # re-embed migration, not a setting: the startup check refuses a mismatch.
    embedding_model: str = "google/gemini-embedding-2"

    # OpenRouter endpoint tag; must be a zero-retention one. google-vertex/eu is
    # nearest the Supabase region.
    embedding_provider: str = "google-vertex/eu"

    # Run the ingestion worker inside the API process (INGESTION_WORKER).
    ingestion_worker: bool = True

    # Tesseract language data for scanned pages; both must be installed.
    ocr_languages: str = "eng+pol"

    # Chunks the Research mode is shown per question.
    retrieval_top_k: int = 6

    # Cosine similarity a chunk must reach to count as a vector match; below it a
    # question has no result and Research refuses (AC-003). Untuned: set it from
    # real queries, not from the test vectors.
    retrieval_floor: float = 0.5

    # The chat model for every turn (ADR-0019, ADR-0026). Must be served zero-retention
    # by `chat_provider`; the Gateway refuses a provider outside its allowlist. Picked
    # 2026-12-15 over flash-lite, which was shallow on plot holes.
    chat_model: str = "openai/gpt-6-luna"

    # OpenRouter endpoint tag for chat: Azure's is luna's zero-retention one.
    chat_provider: str = "azure"

    # How hard the model thinks before it answers: "minimal", "low", "medium" or "high".
    # Empty sends nothing. Some endpoints reject "none" ("reasoning is mandatory").
    chat_reasoning_effort: str = "low"

    # Sampling temperature (CHAT_TEMPERATURE). Unset sends none: some models reject it.
    chat_temperature: float | None = None

    @field_validator("chat_temperature", mode="before")
    @classmethod
    def _blank_is_unset(cls, value: object) -> object:
        # `CHAT_TEMPERATURE=` in an env file means unset, as for the reasoning effort.
        return None if isinstance(value, str) and not value.strip() else value

    # Ceiling on the reply, in tokens, reasoning included. It stops a runaway reply;
    # the prompt sets length. A reply it cuts is flagged (docs/assistant-prompts.md).
    # An adventure's outline is one tool call, the longest thing it must hold.
    chat_max_tokens: int = 8000

    # A review of a whole adventure (ADR-0053): its own ceiling, as the reply lists
    # every finding, and more thought than a chat reply, as low effort misses holes.
    review_max_tokens: int = 24000
    review_reasoning_effort: str = "medium"

    # Most recent messages replayed to the model, the new question included.
    history_messages: int = 6

    # The image model for generated portraits (ADR-0036). Must be served zero-retention
    # by `image_provider`; the Gateway refuses a provider outside its allowlist.
    image_model: str = "google/gemini-3.1-flash-lite-image"

    # OpenRouter endpoint tag for images. Google's image models are on global only.
    image_provider: str = "google-vertex/global"

    # Generated images one user may make per UTC day.
    image_daily_per_user: int = 20

    # Total spend on images per UTC day, in USD; past it, generation pauses for all.
    image_daily_usd: float = 5.0

    # Fernet key that seals MCP connection tokens at rest (ADR-0031); make one with
    # Fernet.generate_key() (docs/setup-guide.md). Unset: connections save without a
    # token. Changing it makes saved tokens unreadable; GMs then enter them again.
    connection_token_key: str | None = None
