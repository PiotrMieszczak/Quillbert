import logging
from concurrent.futures import ThreadPoolExecutor, wait

from app.domain.connections import Connection
from app.ports.mcp import McpClient
from app.ports.repositories import ConnectionRepo
from app.ports.search import Hit
from app.ports.secrets import SecretBox

logger = logging.getLogger(__name__)

# Per connection and turn. shortcut: the first ticked tools win; let the GM order
# them, or the model choose (ADR-0031 phase 2), if three is not enough.
MAX_CALLS = 3
MAX_PASSAGES = 3
# A passage is prompt text from a stranger: keep it short (ADR-0031 CON-002).
MAX_CHARS = 2000


class ExternalSources:
    """A campaign's switched-on connections, asked the GM's question (ADR-0031).

    Only the question leaves Quillbert: no notes, chunks or history (decision 7).
    A connection that fails or runs past `budget_s` is reported, never raised.
    """

    def __init__(
        self,
        repo: ConnectionRepo,
        box: SecretBox | None,
        client: McpClient,
        *,
        budget_s: float = 10,
    ) -> None:
        self._repo = repo
        self._box = box
        self._client = client
        self._budget_s = budget_s

    def search(
        self, owner_id: str, campaign_id: str, question: str
    ) -> tuple[list[list[Hit]], list[str]]:
        """Hits per reached connection, best first, and the names not reached."""
        # The campaign's owner's connections only, and only those switched on here.
        connections = [
            connection
            for connection in self._repo.list(owner_id)
            if campaign_id in connection.campaign_ids and connection.tools
        ]
        if not connections:
            return [], []
        pool = ThreadPoolExecutor(max_workers=len(connections))
        try:
            futures = {
                pool.submit(self._ask, connection, question): connection
                for connection in connections
            }
            done, _ = wait(futures, timeout=self._budget_s)
        finally:
            # A late server finishes in the background, bounded by the client's own
            # deadline; the turn does not wait for it.
            pool.shutdown(wait=False, cancel_futures=True)
        reached: list[list[Hit]] = []
        missed: list[str] = []
        for future, connection in futures.items():
            if future in done and future.exception() is None:
                if hits := future.result():
                    reached.append(hits)
            else:
                if future in done:
                    logger.warning(
                        "connection %s not reached: %s",
                        connection.id,
                        type(future.exception()).__name__,
                    )
                missed.append(connection.name)
        return reached, missed

    def _ask(self, connection: Connection, question: str) -> list[Hit]:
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
        for name in connection.tools[:MAX_CALLS]:
            tool = tools.get(name)
            if tool is None or tool.read_only is False or tool.query_arg is None:
                continue
            for text in self._client.call_tool(
                connection.url, token, name, {tool.query_arg: question}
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
