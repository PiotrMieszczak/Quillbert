"""PostgreSQL schema. Mapped to the domain by mappers.py, not equal to it."""

from datetime import date, datetime
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Identity,
    Index,
    Integer,
    MetaData,
    Numeric,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, TSVECTOR
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

# Stable constraint names, so migrations can refer to them.
NAMING = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING)


class SystemRow(Base):
    """A game system campaigns are played in (DEC-013). Reference data."""

    __tablename__ = "system"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    name: Mapped[str] = mapped_column(Text, unique=True)


class CampaignRow(Base):
    """Owned by one Supabase Auth user (DEC-005). NULL owner_id: a campaign made
    before ownership existed, which nobody sees until it is claimed."""

    __tablename__ = "campaign"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    # The Supabase Auth user id (a JWT `sub`); that table lives in another schema.
    owner_id: Mapped[str | None] = mapped_column(Text, index=True)
    name: Mapped[str] = mapped_column(Text)
    # Exactly one system per campaign; a system in use cannot be deleted.
    system_id: Mapped[str] = mapped_column(
        ForeignKey("system.id", ondelete="RESTRICT"), index=True
    )
    tint: Mapped[str] = mapped_column(Text)
    image_path: Mapped[str | None] = mapped_column(Text)
    last_played_at: Mapped[date | None] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    system: Mapped[SystemRow] = relationship()


class FactionRow(Base):
    """A power in a campaign. See docs/data-model.md `faction`."""

    __tablename__ = "faction"
    __table_args__ = (
        CheckConstraint(
            "relationship IN ('ally', 'enemy', 'family', 'professional', 'neutral')",
            name="relationship",
        ),
    )

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    campaign_id: Mapped[str] = mapped_column(
        ForeignKey("campaign.id", ondelete="CASCADE"), index=True
    )
    # "C" sorts by code point, as Faction.sort_key does in Python.
    name: Mapped[str] = mapped_column(Text(collation="C"))
    relationship: Mapped[str] = mapped_column(Text)
    type: Mapped[str | None] = mapped_column(Text)
    influence: Mapped[str | None] = mapped_column(Text)
    reach: Mapped[str | None] = mapped_column(Text)
    motto: Mapped[str | None] = mapped_column(Text)
    goal: Mapped[str | None] = mapped_column(Text)
    notes: Mapped[str | None] = mapped_column(Text)


class QuestRow(Base):
    """A quest in a campaign's log. See docs/data-model.md `quest`."""

    __tablename__ = "quest"
    __table_args__ = (
        CheckConstraint(
            "status IN ('available', 'inprogress', 'completed', 'failed', 'inactive')",
            name="status",
        ),
        CheckConstraint(
            "steps_total BETWEEN 0 AND 99 AND steps_done BETWEEN 0 AND steps_total",
            name="steps",
        ),
    )

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    campaign_id: Mapped[str] = mapped_column(
        ForeignKey("campaign.id", ondelete="CASCADE"), index=True
    )
    # Safety net only: the repo moves subquests up before a delete (DEC-017).
    parent_quest_id: Mapped[int | None] = mapped_column(
        ForeignKey("quest.id", ondelete="SET NULL"), index=True
    )
    title: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text)
    summary: Mapped[str | None] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)
    reward: Mapped[str | None] = mapped_column(Text)
    notes: Mapped[str | None] = mapped_column(Text)
    steps_done: Mapped[int] = mapped_column(Integer)
    steps_total: Mapped[int] = mapped_column(Integer)
    giver_character_id: Mapped[int | None] = mapped_column(
        ForeignKey("character.id", ondelete="SET NULL"), index=True
    )
    region_id: Mapped[int | None] = mapped_column(
        ForeignKey("region.id", ondelete="SET NULL"), index=True
    )
    adventure_id: Mapped[int | None] = mapped_column(
        ForeignKey("adventure.id", ondelete="SET NULL"), index=True
    )


class AdventureRow(Base):
    """A written adventure. See docs/data-model.md `adventure`."""

    __tablename__ = "adventure"
    __table_args__ = (
        CheckConstraint(
            "status IN ('draft', 'ready', 'running', 'completed', 'abandoned')",
            name="status",
        ),
    )

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    campaign_id: Mapped[str] = mapped_column(
        ForeignKey("campaign.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text)
    premise: Mapped[str | None] = mapped_column(Text)
    background: Mapped[str | None] = mapped_column(Text)
    timeline: Mapped[str | None] = mapped_column(Text)
    endings: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default="{}")
    level_range: Mapped[str | None] = mapped_column(Text)
    region_id: Mapped[int | None] = mapped_column(
        ForeignKey("region.id", ondelete="SET NULL"), index=True
    )
    notes: Mapped[str | None] = mapped_column(Text)
    source_document_id: Mapped[int | None] = mapped_column(
        ForeignKey("document.id", ondelete="SET NULL")
    )

    hooks: Mapped[list["HookRow"]] = relationship(
        order_by="HookRow.ordinal", cascade="all, delete-orphan", lazy="selectin"
    )
    scenes: Mapped[list["SceneRow"]] = relationship(
        order_by="SceneRow.ordinal", cascade="all, delete-orphan", lazy="selectin"
    )
    characters: Mapped[list["AdventureCharacterRow"]] = relationship(
        order_by="AdventureCharacterRow.ordinal",
        cascade="all, delete-orphan",
        lazy="selectin",
    )
    factions: Mapped[list["AdventureFactionRow"]] = relationship(
        order_by="AdventureFactionRow.ordinal",
        cascade="all, delete-orphan",
        lazy="selectin",
    )


class HookRow(Base):
    __tablename__ = "hook"
    __table_args__ = (
        CheckConstraint(
            "kind IN ('combat', 'exploration', 'investigation', 'social')", name="kind"
        ),
    )

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    adventure_id: Mapped[int] = mapped_column(
        ForeignKey("adventure.id", ondelete="CASCADE"), index=True
    )
    ordinal: Mapped[int] = mapped_column(Integer)
    text: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(Text)
    motivation: Mapped[str | None] = mapped_column(Text)
    is_proactive: Mapped[bool] = mapped_column(Boolean)


class SceneRow(Base):
    __tablename__ = "scene"

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    adventure_id: Mapped[int] = mapped_column(
        ForeignKey("adventure.id", ondelete="CASCADE"), index=True
    )
    ordinal: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(Text)
    purpose: Mapped[str | None] = mapped_column(Text)
    summary: Mapped[str | None] = mapped_column(Text)
    read_aloud: Mapped[str | None] = mapped_column(Text)
    gm_notes: Mapped[str | None] = mapped_column(Text)
    region_id: Mapped[int | None] = mapped_column(
        ForeignKey("region.id", ondelete="SET NULL"), index=True
    )
    is_optional: Mapped[bool] = mapped_column(Boolean)


class AdventureCharacterRow(Base):
    __tablename__ = "adventure_character"

    adventure_id: Mapped[int] = mapped_column(
        ForeignKey("adventure.id", ondelete="CASCADE"), primary_key=True
    )
    character_id: Mapped[int] = mapped_column(
        ForeignKey("character.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    ordinal: Mapped[int] = mapped_column(Integer)
    role: Mapped[str | None] = mapped_column(Text)


class AdventureFactionRow(Base):
    __tablename__ = "adventure_faction"

    adventure_id: Mapped[int] = mapped_column(
        ForeignKey("adventure.id", ondelete="CASCADE"), primary_key=True
    )
    faction_id: Mapped[int] = mapped_column(
        ForeignKey("faction.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    ordinal: Mapped[int] = mapped_column(Integer)
    role: Mapped[str | None] = mapped_column(Text)


class RegionRow(Base):
    """A place in a campaign, at any scale. See docs/data-model.md `region`."""

    __tablename__ = "region"
    __table_args__ = (
        CheckConstraint(
            "kind IN ('realm', 'settlement', 'district', 'site', 'building', "
            "'wilderness')",
            name="kind",
        ),
    )

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    campaign_id: Mapped[str] = mapped_column(
        ForeignKey("campaign.id", ondelete="CASCADE"), index=True
    )
    # Safety net only: the repo moves places up before a delete (DEC-006).
    parent_region_id: Mapped[int | None] = mapped_column(
        ForeignKey("region.id", ondelete="SET NULL"), index=True
    )
    name: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(Text)
    is_notable: Mapped[bool] = mapped_column(Boolean, server_default="false")
    summary: Mapped[str | None] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)
    read_aloud: Mapped[str | None] = mapped_column(Text)
    notes: Mapped[str | None] = mapped_column(Text)
    tags: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default="{}")


class RelationshipRow(Base):
    """A connection between two records. See docs/data-model.md `relationship`."""

    __tablename__ = "relationship"
    __table_args__ = (
        CheckConstraint(
            "source_type IN ('character', 'faction', 'quest', 'region') AND "
            "target_type IN ('character', 'faction', 'quest', 'region')",
            name="end_types",
        ),
        # One fixed order, so the unique pair covers both directions (DEC-003).
        CheckConstraint(
            "(source_type, source_id) < (target_type, target_id)", name="end_order"
        ),
        CheckConstraint(
            "kind IN ('ally', 'enemy', 'family', 'professional', 'neutral')",
            name="kind",
        ),
        UniqueConstraint(
            "campaign_id",
            "source_type",
            "source_id",
            "target_type",
            "target_id",
            name="uq_relationship_pair",
        ),
    )

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    campaign_id: Mapped[str] = mapped_column(
        ForeignKey("campaign.id", ondelete="CASCADE")
    )
    source_type: Mapped[str] = mapped_column(Text)
    source_id: Mapped[int] = mapped_column(Integer)
    target_type: Mapped[str] = mapped_column(Text)
    target_id: Mapped[int] = mapped_column(Integer)
    kind: Mapped[str] = mapped_column(Text)
    label: Mapped[str | None] = mapped_column(Text)


class GraphSpotRow(Base):
    """A record's place on the mind map. See docs/data-model.md `graph_spot`."""

    __tablename__ = "graph_spot"
    __table_args__ = (
        CheckConstraint(
            "record_type IN ('character', 'faction', 'quest', 'region')",
            name="record_type",
        ),
    )

    campaign_id: Mapped[str] = mapped_column(
        ForeignKey("campaign.id", ondelete="CASCADE"), primary_key=True
    )
    record_type: Mapped[str] = mapped_column(Text, primary_key=True)
    record_id: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=False
    )
    x: Mapped[float] = mapped_column(Float)
    y: Mapped[float] = mapped_column(Float)


class SessionRow(Base):
    """A played session and the GM's log of it. See docs/data-model.md `session`."""

    __tablename__ = "session"

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    campaign_id: Mapped[str] = mapped_column(
        ForeignKey("campaign.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(Text)
    played_on: Mapped[date] = mapped_column(Date)
    duration: Mapped[str | None] = mapped_column(Text)
    tags: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default="{}")
    summary: Mapped[str | None] = mapped_column(Text)
    log: Mapped[str | None] = mapped_column(Text)
    source_document_id: Mapped[int | None] = mapped_column(
        ForeignKey("document.id", ondelete="SET NULL")
    )


class SheetTemplateRow(Base):
    """A system's one character sheet (ADR-0030); `sheet` is a dumped Sheet model."""

    __tablename__ = "sheet_template"

    system_id: Mapped[str] = mapped_column(
        ForeignKey("system.id", ondelete="CASCADE"), primary_key=True
    )
    sheet: Mapped[dict[str, Any]] = mapped_column(JSONB)
    # The admin's Supabase Auth user id.
    saved_by: Mapped[str] = mapped_column(Text)
    saved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class CharacterRow(Base):
    """An NPC or player character. See docs/data-model.md `character`."""

    __tablename__ = "character"
    __table_args__ = (
        # The list: a campaign's NPCs or players, by name, keyset-paged.
        Index(
            "ix_character_list", "campaign_id", "is_player", text("lower(name)"), "id"
        ),
        # Part-of-a-name search (q=) over many NPCs.
        Index(
            "ix_character_name_trgm",
            text("lower(name) extensions.gin_trgm_ops"),
            postgresql_using="gin",
        ),
        CheckConstraint(
            "relationship IN ('ally', 'enemy', 'family', 'professional', 'neutral')",
            name="relationship",
        ),
    )

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    campaign_id: Mapped[str] = mapped_column(
        ForeignKey("campaign.id", ondelete="CASCADE")
    )
    # "C" sorts by code point, as Character.sort_key does in Python; lower(name)
    # inherits it, so list order and paging agree with the in-memory repo.
    name: Mapped[str] = mapped_column(Text(collation="C"))
    is_player: Mapped[bool] = mapped_column()
    relationship: Mapped[str] = mapped_column(Text)
    role: Mapped[str | None] = mapped_column(Text)
    level: Mapped[int | None] = mapped_column(Integer)
    location: Mapped[str | None] = mapped_column(Text)
    disposition: Mapped[str | None] = mapped_column(Text)
    species: Mapped[str | None] = mapped_column(Text)
    appearance: Mapped[str | None] = mapped_column(Text)
    voice: Mapped[str | None] = mapped_column(Text)
    last_seen: Mapped[str | None] = mapped_column(Text)
    stats: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default="{}")
    tags: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default="{}")
    quote: Mapped[str | None] = mapped_column(Text)
    notes: Mapped[str | None] = mapped_column(Text)
    bio: Mapped[str | None] = mapped_column(Text)
    portrait_path: Mapped[str | None] = mapped_column(Text)
    portrait_generated: Mapped[bool] = mapped_column(server_default=text("false"))
    player_profile: Mapped[dict[str, Any] | None] = mapped_column(JSONB)


class ConversationRow(Base):
    __tablename__ = "conversation"

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    campaign_id: Mapped[str] = mapped_column(
        ForeignKey("campaign.id", ondelete="CASCADE"), index=True
    )
    mode: Mapped[str] = mapped_column(Text)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # An in-character talk's NPC (ADR-0051); deleting the NPC deletes its talks.
    character_id: Mapped[int | None] = mapped_column(
        ForeignKey("character.id", ondelete="CASCADE"), index=True
    )

    messages: Mapped[list["MessageRow"]] = relationship(
        order_by="MessageRow.id", cascade="all, delete-orphan"
    )


class MessageRow(Base):
    __tablename__ = "message"

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    conversation_id: Mapped[int] = mapped_column(
        ForeignKey("conversation.id", ondelete="CASCADE"), index=True
    )
    role: Mapped[str] = mapped_column(Text)
    content: Mapped[str] = mapped_column(Text)
    mode: Mapped[str] = mapped_column(Text)
    tool_label: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # The trace (ADR-0024), on assistant messages only.
    prompt_id: Mapped[str | None] = mapped_column(Text)
    prompt_version: Mapped[str | None] = mapped_column(Text)
    model: Mapped[str | None] = mapped_column(Text)
    ttft_ms: Mapped[int | None] = mapped_column(Integer)
    duration_ms: Mapped[int | None] = mapped_column(Integer)
    prompt_tokens: Mapped[int | None] = mapped_column(Integer)
    completion_tokens: Mapped[int | None] = mapped_column(Integer)
    cost_usd: Mapped[float | None] = mapped_column(Numeric(12, 8, asdecimal=False))
    finish_reason: Mapped[str | None] = mapped_column(Text)

    citations: Mapped[list["CitationRow"]] = relationship(
        order_by="CitationRow.id", cascade="all, delete-orphan"
    )


class DocumentRow(Base):
    """An uploaded or imported file. See docs/data-model.md `document`."""

    __tablename__ = "document"
    __table_args__ = (
        # One copy of a file per shelf (ADR-0021 IMP-003, ADR-0027): per campaign
        # and per GM library.
        Index(
            "uq_document_campaign_sha256",
            "campaign_id",
            "sha256",
            unique=True,
            postgresql_where=text("campaign_id IS NOT NULL"),
        ),
        Index(
            "uq_document_owner_sha256",
            "owner_id",
            "sha256",
            unique=True,
            postgresql_where=text("owner_id IS NOT NULL"),
        ),
        # Exactly one shelf: a campaign, or a GM's library.
        CheckConstraint(
            "(campaign_id IS NULL) <> (owner_id IS NULL)", name="one_shelf"
        ),
        CheckConstraint("progress BETWEEN 0 AND 100", name="progress_range"),
        CheckConstraint(
            "status IN ('queued', 'processing', 'indexed', 'failed', 'awaiting_ocr')",
            name="status",
        ),
    )

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    # Campaign → campaign_id; GM library → owner_id (ADR-0027).
    campaign_id: Mapped[str | None] = mapped_column(
        ForeignKey("campaign.id", ondelete="CASCADE"), index=True
    )
    owner_id: Mapped[str | None] = mapped_column(Text, index=True)
    # Systems a library document applies to; empty means all.
    systems: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default="{}")
    filename: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(Text)
    page_count: Mapped[int | None] = mapped_column(Integer)
    meta: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text)
    progress: Mapped[int] = mapped_column(Integer, server_default="0")
    error: Mapped[str | None] = mapped_column(Text)
    storage_key: Mapped[str] = mapped_column(Text)
    source: Mapped[str] = mapped_column(Text)
    source_ref: Mapped[str | None] = mapped_column(Text)
    # A note's own title (ADR-0061); null for every other document.
    title: Mapped[str | None] = mapped_column(Text)
    sha256: Mapped[str] = mapped_column(Text)
    # tsvector config. 'simple' stems nothing (ADR-0021 IMP-011).
    language: Mapped[str] = mapped_column(
        Text, server_default="simple", default="simple"
    )
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class EmbeddingSpaceRow(Base):
    """The one model that produced every stored vector (ADR-0021)."""

    __tablename__ = "embedding_space"
    __table_args__ = (CheckConstraint("dimensions = 1024", name="dimensions"),)

    model: Mapped[str] = mapped_column(Text, primary_key=True)
    dimensions: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class ChunkRow(Base):
    """Indexed passage. Text, keyword index, and vector are one row (DEC-012)."""

    __tablename__ = "chunk"
    __table_args__ = (
        UniqueConstraint("document_id", "ordinal", name="uq_chunk_document_id_ordinal"),
        Index("ix_chunk_tsv", "tsv", postgresql_using="gin"),
        Index(
            "ix_chunk_embedding",
            "embedding",
            postgresql_using="hnsw",
            postgresql_with={"m": 16, "ef_construction": 64},
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
        # A vector always says which model made it, and only a vector does.
        CheckConstraint(
            "(embedding IS NULL) = (embedding_model IS NULL)",
            name="embedding_model_with_embedding",
        ),
    )

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    document_id: Mapped[int] = mapped_column(
        ForeignKey("document.id", ondelete="CASCADE"), index=True
    )
    # Copied from the document, so search filters chunks alone. A document does not
    # move between shelves.
    campaign_id: Mapped[str | None] = mapped_column(
        ForeignKey("campaign.id", ondelete="CASCADE"), index=True
    )
    owner_id: Mapped[str | None] = mapped_column(Text, index=True)
    systems: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default="{}")
    ordinal: Mapped[int] = mapped_column(Integer)
    page_from: Mapped[int | None] = mapped_column(Integer)
    page_to: Mapped[int | None] = mapped_column(Integer)
    heading: Mapped[str | None] = mapped_column(Text)
    content: Mapped[str] = mapped_column(Text)
    tsv: Mapped[str] = mapped_column(TSVECTOR)
    embedding: Mapped[list[float] | None] = mapped_column(Vector(1024))
    # The model that produced `embedding`. After a model change, rows that do not name
    # the new model are the ones left to re-embed. No ON UPDATE CASCADE: renaming a
    # model in embedding_space must never relabel vectors it did not produce.
    embedding_model: Mapped[str | None] = mapped_column(
        ForeignKey("embedding_space.model")
    )


class CitationRow(Base):
    """An assistant message's source. The chunk is the source of truth; a source
    outside the index (ADR-0031) has no chunk and keeps a snapshot instead."""

    __tablename__ = "citation"

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    message_id: Mapped[int] = mapped_column(
        ForeignKey("message.id", ondelete="CASCADE"), index=True
    )
    chunk_id: Mapped[int | None] = mapped_column(
        ForeignKey("chunk.id", ondelete="CASCADE"), index=True
    )
    # The label the model was shown, such as S1.
    label: Mapped[str] = mapped_column(Text)
    # The snapshot, set only when chunk_id is null: the passage, its source's name
    # and label ("External · Open5e").
    quote: Mapped[str | None] = mapped_column(Text)
    filename: Mapped[str | None] = mapped_column(Text)
    attribution: Mapped[str | None] = mapped_column(Text)


class McpServerRow(Base):
    """A GM's MCP connection (ADR-0031). See docs/data-model.md `mcp_server`."""

    __tablename__ = "mcp_server"

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    # Owned by a GM, not a campaign: the Supabase Auth user id, as on campaign.
    owner_id: Mapped[str] = mapped_column(Text, index=True)
    name: Mapped[str] = mapped_column(Text)
    url: Mapped[str] = mapped_column(Text)
    # Fernet ciphertext of the bearer token; never the token itself.
    sealed_token: Mapped[str | None] = mapped_column(Text)
    tools: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default="{}")
    # The catalog entry it was added from (#195); its allowlist bounds `tools`.
    catalog_id: Mapped[str | None] = mapped_column(Text)
    # The GM's one line on what it holds; the router reads it (ADR-0035).
    description: Mapped[str | None] = mapped_column(Text)
    consented_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class CampaignMcpServerRow(Base):
    """A connection switched on for a campaign. No row: off (ADR-0031 decision 8)."""

    __tablename__ = "campaign_mcp_server"

    mcp_server_id: Mapped[int] = mapped_column(
        ForeignKey("mcp_server.id", ondelete="CASCADE"), primary_key=True
    )
    campaign_id: Mapped[str] = mapped_column(
        ForeignKey("campaign.id", ondelete="CASCADE"), primary_key=True, index=True
    )


class MapRow(Base):
    """A campaign map (ADR-0032). See docs/data-model.md `map`."""

    __tablename__ = "map"

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    campaign_id: Mapped[str] = mapped_column(
        ForeignKey("campaign.id", ondelete="CASCADE"), index=True
    )
    # "C" sorts by code point, as Map.sort_key does in Python.
    name: Mapped[str] = mapped_column(Text(collation="C"))
    image_path: Mapped[str | None] = mapped_column(Text)
    source_document_id: Mapped[int | None] = mapped_column(
        ForeignKey("document.id", ondelete="SET NULL")
    )


class MapMarkerRow(Base):
    """A pin. x and y are fractions of the image, not pixels (ADR-0032)."""

    __tablename__ = "map_marker"
    __table_args__ = (
        CheckConstraint("x BETWEEN 0 AND 1 AND y BETWEEN 0 AND 1", name="position"),
        CheckConstraint(
            "target_type IN ('character', 'faction', 'map', 'region')",
            name="target_type",
        ),
    )

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    campaign_id: Mapped[str] = mapped_column(
        ForeignKey("campaign.id", ondelete="CASCADE"), index=True
    )
    map_id: Mapped[int] = mapped_column(
        ForeignKey("map.id", ondelete="CASCADE"), index=True
    )
    x: Mapped[float] = mapped_column(Float)
    y: Mapped[float] = mapped_column(Float)
    title: Mapped[str] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)
    notes: Mapped[str | None] = mapped_column(Text)
    icon: Mapped[str | None] = mapped_column(Text)
    color: Mapped[str | None] = mapped_column(Text)
    tags: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default="{}")
    # No foreign key: the target is one of several tables (as on `relationship`).
    target_type: Mapped[str | None] = mapped_column(Text)
    target_id: Mapped[int | None] = mapped_column(Integer)


class ProfileRow(Base):
    """A GM's profile (docs/data-model.md § User), keyed by Supabase user id."""

    __tablename__ = "profile"

    user_id: Mapped[str] = mapped_column(Text, primary_key=True)
    display_name: Mapped[str] = mapped_column(Text)
    table_name: Mapped[str | None] = mapped_column(Text)
    # File store key of the re-encoded avatar.
    avatar_key: Mapped[str | None] = mapped_column(Text)
    style_guide: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class EncounterRow(Base):
    """A Crucible encounter. See docs/data-model.md `encounter` (ADR-0038)."""

    __tablename__ = "encounter"
    __table_args__ = (
        CheckConstraint("posture IN ('steady', 'conserve', 'blaze')", name="posture"),
    )

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    campaign_id: Mapped[str] = mapped_column(
        ForeignKey("campaign.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(Text)
    posture: Mapped[str] = mapped_column(Text)
    base_seed: Mapped[int] = mapped_column(BigInteger)
    engine_version: Mapped[str] = mapped_column(Text)
    combatants: Mapped[list[Any]] = mapped_column(JSONB, server_default="[]")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
