"""One suite, every DocumentRepo. If both pass, swapping them changes nothing."""

from datetime import UTC, datetime

import pytest
from app.domain.documents import Chunk, Document, DocumentKind, DocumentStatus, Shelf
from app.domain.shared import NotFound
from app.ports.repositories import DocumentRepo

T0 = datetime(2026, 10, 17, 12, 0, tzinfo=UTC)


def _document(
    repo: DocumentRepo, campaign_id: str = "ashfall", sha256: str = "a" * 64
) -> Document:
    document = Document(
        id=repo.next_document_id(),
        campaign_id=campaign_id,
        filename="Core Rulebook.pdf",
        kind=DocumentKind.PDF,
        sha256=sha256,
        storage_key="0" * 32,
        uploaded_at=T0,
    )
    repo.add(document)
    return document


def test_ids_are_unique(document_repo: DocumentRepo) -> None:
    assert document_repo.next_document_id() != document_repo.next_document_id()


def test_added_document_reads_back_with_its_defaults(
    document_repo: DocumentRepo,
) -> None:
    added = _document(document_repo)

    read = document_repo.get(Shelf.campaign("ashfall"), added.id)

    assert read == added
    assert read is not None
    assert read.status is DocumentStatus.QUEUED
    assert read.progress == 0
    assert read.page_count is None


def test_a_document_is_invisible_from_another_campaign(
    document_repo: DocumentRepo,
) -> None:
    added = _document(document_repo, campaign_id="ashfall")

    assert document_repo.get(Shelf.campaign("other"), added.id) is None
    assert document_repo.list_shelf(Shelf.campaign("other")) == []
    assert document_repo.find_by_sha256(Shelf.campaign("other"), added.sha256) is None


def test_list_is_oldest_first(document_repo: DocumentRepo) -> None:
    first = _document(document_repo, sha256="1" * 64)
    second = _document(document_repo, sha256="2" * 64)

    assert [d.id for d in document_repo.list_shelf(Shelf.campaign("ashfall"))] == [
        first.id,
        second.id,
    ]


def test_find_by_sha256_finds_the_copy_in_that_campaign(
    document_repo: DocumentRepo,
) -> None:
    added = _document(document_repo, sha256="b" * 64)

    found = document_repo.find_by_sha256(Shelf.campaign("ashfall"), "b" * 64)

    assert found is not None
    assert found.id == added.id
    assert document_repo.find_by_sha256(Shelf.campaign("ashfall"), "c" * 64) is None


def test_the_same_file_may_live_in_two_campaigns(document_repo: DocumentRepo) -> None:
    _document(document_repo, campaign_id="ashfall", sha256="d" * 64)
    _document(document_repo, campaign_id="other", sha256="d" * 64)

    assert len(document_repo.list_shelf(Shelf.campaign("ashfall"))) == 1
    assert len(document_repo.list_shelf(Shelf.campaign("other"))) == 1


def test_unknown_campaign_is_not_found(document_repo: DocumentRepo) -> None:
    with pytest.raises(NotFound):
        _document(document_repo, campaign_id="nowhere")


def test_remove_deletes_and_returns_the_document(document_repo: DocumentRepo) -> None:
    added = _document(document_repo)

    removed = document_repo.remove(Shelf.campaign("ashfall"), added.id)

    assert removed == added
    assert document_repo.get(Shelf.campaign("ashfall"), added.id) is None
    assert document_repo.find_by_sha256(Shelf.campaign("ashfall"), added.sha256) is None


def test_remove_does_not_reach_into_another_campaign(
    document_repo: DocumentRepo,
) -> None:
    added = _document(document_repo, campaign_id="ashfall")

    assert document_repo.remove(Shelf.campaign("other"), added.id) is None
    assert document_repo.get(Shelf.campaign("ashfall"), added.id) is not None


def test_claim_takes_the_oldest_queued_document_once(
    document_repo: DocumentRepo,
) -> None:
    first = _document(document_repo, sha256="1" * 64)
    second = _document(document_repo, sha256="2" * 64)

    claimed = document_repo.claim_queued()

    assert claimed is not None
    assert claimed.id == first.id
    assert claimed.status is DocumentStatus.PROCESSING
    again = document_repo.claim_queued()
    assert again is not None and again.id == second.id
    assert document_repo.claim_queued() is None


def test_update_persists_progress_fields(document_repo: DocumentRepo) -> None:
    document = _document(document_repo)
    claimed = document_repo.claim_queued()
    assert claimed is not None

    claimed.progress = 40
    claimed.page_count = 312
    document_repo.update(claimed)

    read = document_repo.get(Shelf.campaign("ashfall"), document.id)
    assert read is not None
    assert (read.status, read.progress, read.page_count) == (
        DocumentStatus.PROCESSING,
        40,
        312,
    )


def test_requeue_returns_interrupted_documents_to_the_queue(
    document_repo: DocumentRepo,
) -> None:
    document = _document(document_repo)
    assert document_repo.claim_queued() is not None

    assert document_repo.requeue_processing() == 1

    read = document_repo.get(Shelf.campaign("ashfall"), document.id)
    assert read is not None and read.status is DocumentStatus.QUEUED
    assert document_repo.requeue_processing() == 0


def test_index_saves_the_document_state(document_repo: DocumentRepo) -> None:
    document = _document(document_repo)
    claimed = document_repo.claim_queued()
    assert claimed is not None
    claimed.status = DocumentStatus.INDEXED
    claimed.progress = 100
    claimed.meta = "1 passages"
    chunk = Chunk(0, "Roll 2D.", page_from=1, page_to=1, heading="Skills")
    chunk.embedding = [1.0] + [0.0] * 1023
    chunk.embedding_model = "google/gemini-embedding-2"

    document_repo.index(claimed, [chunk])

    read = document_repo.get(Shelf.campaign("ashfall"), document.id)
    assert read is not None
    assert (read.status, read.progress, read.meta) == (
        DocumentStatus.INDEXED,
        100,
        "1 passages",
    )


def test_index_of_a_deleted_document_is_a_no_op(document_repo: DocumentRepo) -> None:
    document = _document(document_repo)
    claimed = document_repo.claim_queued()
    assert claimed is not None
    document_repo.remove(Shelf.campaign("ashfall"), document.id)
    chunk = Chunk(0, "Roll 2D.", page_from=1, page_to=1, heading=None)
    chunk.embedding = [1.0] + [0.0] * 1023
    chunk.embedding_model = "google/gemini-embedding-2"

    document_repo.index(claimed, [chunk])

    assert document_repo.get(Shelf.campaign("ashfall"), document.id) is None


def _shelved(
    repo: DocumentRepo, shelf: Shelf, sha256: str, systems: tuple[str, ...] = ()
) -> Document:
    document = Document(
        id=repo.next_document_id(),
        campaign_id=shelf.campaign_id,
        owner_id=shelf.owner_id,
        systems=systems,
        filename="SRD.pdf",
        kind=DocumentKind.PDF,
        sha256=sha256,
        storage_key="0" * 32,
        uploaded_at=T0,
    )
    repo.add(document)
    return document


def test_each_shelf_lists_only_its_own_documents(document_repo: DocumentRepo) -> None:
    """ADR-0027: a campaign and each GM's library never see each other."""
    shelves = [Shelf.campaign("ashfall"), Shelf.gm("gm-a"), Shelf.gm("gm-b")]
    added = {shelf: _shelved(document_repo, shelf, "a" * 64) for shelf in shelves}

    for shelf, document in added.items():
        assert [d.id for d in document_repo.list_shelf(shelf)] == [document.id]
        other = next(s for s in shelves if s != shelf)
        assert document_repo.get(other, document.id) is None
        assert document_repo.remove(other, document.id) is None


def test_the_same_file_is_found_per_shelf(document_repo: DocumentRepo) -> None:
    mine = _shelved(document_repo, Shelf.gm("gm-a"), "b" * 64)

    assert document_repo.find_by_sha256(Shelf.gm("gm-a"), "b" * 64).id == mine.id
    assert document_repo.find_by_sha256(Shelf.gm("gm-b"), "b" * 64) is None


def test_systems_read_back(document_repo: DocumentRepo) -> None:
    shelf = Shelf.gm("gm-a")
    added = _shelved(document_repo, shelf, "c" * 64, ("dnd-2014", "dnd-2024"))

    read = document_repo.get(shelf, added.id)
    assert read.systems == ("dnd-2014", "dnd-2024")
    assert read.shelf == shelf


def test_a_documents_text_reads_back_in_order_from_its_own_shelf(
    document_repo: DocumentRepo,
) -> None:
    shelf = Shelf.campaign("ashfall")
    document = _document(document_repo)
    chunks = [
        Chunk(
            n,
            f"Part {n}",
            n + 1,
            n + 2,
            "The stair",
            [1.0] + [0.0] * 1023,
            "google/gemini-embedding-2",
        )
        for n in (2, 0, 1)
    ]
    document_repo.index(document, chunks)

    read = document_repo.read_chunks(shelf, document.id)

    assert [c.content for c in read] == ["Part 0", "Part 1", "Part 2"]
    assert (read[0].page_from, read[0].page_to) == (1, 2)
    assert (read[0].heading, read[0].embedding) == ("The stair", None)
    assert document_repo.read_chunks(Shelf.gm("gm-a"), document.id) == []
    assert document_repo.read_chunks(shelf, document.id + 99) == []
