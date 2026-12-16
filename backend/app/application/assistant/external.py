import logging
import time
from concurrent.futures import ThreadPoolExecutor, wait
from dataclasses import dataclass, field

from app.domain.connections import CATALOG, Connection
from app.ports.llm import LLMError, LLMProvider, SourceCard
from app.ports.mcp import McpClient
from app.ports.repositories import ConnectionRepo
from app.ports.search import Hit
from app.ports.secrets import SecretBox

logger = logging.getLogger(__name__)

# Tool calls per answer, across every source (ADR-0035 decision 5).
MAX_CALLS = 4
MAX_PASSAGES = 3
# A passage is prompt text from a stranger: keep it short (ADR-0031 CON-002).
MAX_CHARS = 2000
# Of the overall budget, the most routing may take.
ROUTE_S = 4.0

# Our own text per catalog entry. Custom's describes the kind of app, not the
# server, so a custom source is described by the GM alone.
_DESCRIBED = {entry.id: entry.description for entry in CATALOG if entry.id != "custom"}


@dataclass
class Asked:
    """What the connections gave one turn."""

    # Hits per reached connection, best first.
    reached: list[list[Hit]] = field(default_factory=list)
    # Names of chosen connections that failed or ran late.
    missed: list[str] = field(default_factory=list)
    # False when routing failed: no connection was asked (ADR-0035 decision 6).
    routed: bool = True


def card(key: str, connection: Connection) -> SourceCard:
    """What the router reads about a connection: never a server's own text."""
    parts = [_DESCRIBED.get(connection.catalog_id or ""), connection.description]
    return SourceCard(key, connection.name, " ".join(p for p in parts if p))


def share(sizes: list[int], budget: int) -> list[int]:
    """Calls per source, dealt one at a time in pick order, at most `sizes[i]` each."""
    calls = [0] * len(sizes)
    while budget > 0:
        dealt = False
        for i, size in enumerate(sizes):
            if budget > 0 and calls[i] < size:
                calls[i] += 1
                budget -= 1
                dealt = True
        if not dealt:
            break
    return calls


class ExternalSources:
    """A campaign's switched-on connections, asked only when routing picks them
    (ADR-0035). Only the question, or a query written from it alone, leaves
    Quillbert (ADR-0031 decision 7). A connection that fails or runs past the budget
    is reported, never raised."""

    def __init__(
        self,
        repo: ConnectionRepo,
        box: SecretBox | None,
        client: McpClient,
        llm: LLMProvider,
        *,
        budget_s: float = 10,
    ) -> None:
        self._repo = repo
        self._box = box
        self._client = client
        self._llm = llm
        self._budget_s = budget_s

    def search(self, owner_id: str, campaign_id: str, question: str) -> Asked:
        # The campaign's owner's connections only, and only those switched on here.
        connections = [
            connection
            for connection in self._repo.list(owner_id)
            if campaign_id in connection.campaign_ids and connection.tools
        ]
        if not connections:
            return Asked()  # no routing call either (ADR-0035 decision 2)
        started = time.monotonic()
        by_key = {f"C{n}": c for n, c in enumerate(connections, 1)}
        try:
            picks = self._llm.route(
                question=question,
                sources=[card(key, c) for key, c in by_key.items()],
                timeout_s=min(ROUTE_S, self._budget_s),
            )
        except LLMError:
            logger.warning("routing failed; no connection asked", exc_info=True)
            return Asked(routed=False)
        chosen = [
            (by_key[p.key], p.query or question) for p in picks if p.key in by_key
        ]
        calls = share([len(c.tools) for c, _ in chosen], MAX_CALLS)
        work = [(c, q, n) for (c, q), n in zip(chosen, calls, strict=True) if n]
        if not work:
            return Asked()
        left = max(0.0, self._budget_s - (time.monotonic() - started))
        pool = ThreadPoolExecutor(max_workers=len(work))
        try:
            futures = {
                pool.submit(self._ask, connection, query, n): connection
                for connection, query, n in work
            }
            done, _ = wait(futures, timeout=left)
        finally:
            # A late server finishes in the background, bounded by the client's own
            # deadline; the turn does not wait for it.
            pool.shutdown(wait=False, cancel_futures=True)
        asked = Asked()
        for future, connection in futures.items():
            if future in done and future.exception() is None:
                if hits := future.result():
                    asked.reached.append(hits)
            else:
                if future in done:
                    logger.warning(
                        "connection %s not reached: %s",
                        connection.id,
                        type(future.exception()).__name__,
                    )
                asked.missed.append(connection.name)
        return asked

    def _ask(self, connection: Connection, query: str, calls: int) -> list[Hit]:
        token = None
        if connection.sealed_token:
            if self._box is None:
                raise ValueError("no key to open the token")
            token = self._box.open(connection.sealed_token)
        # Listed every turn: the query argument, and a read-only claim that may change.
        tools = {
            tool.name: tool for tool in self._client.list_tools(connection.url, token)
        }
        hits: list[Hit] = []
        # The GM's ticked order decides which tools run (ADR-0035 decision 7).
        for name in connection.tools[:calls]:
            tool = tools.get(name)
            if tool is None or tool.read_only is False or tool.query_arg is None:
                continue
            for text in self._client.call_tool(
                connection.url, token, name, {tool.query_arg: query}
            ):
                if passage := text.strip()[:MAX_CHARS]:
                    hits.append(_hit(connection.name, passage))
        return hits[:MAX_PASSAGES]


def _hit(name: str, passage: str) -> Hit:
    return Hit(
        chunk_id=None,
        document_id=None,
        filename=name,
        page_from=None,
        heading=None,
        content=passage,
        score=0,
        attribution=f"External · {name}",
    )
