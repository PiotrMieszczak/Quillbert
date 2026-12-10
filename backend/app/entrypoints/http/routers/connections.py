"""A GM's MCP connections (ADR-0031, #159). Scoped to the caller, not a campaign."""

from fastapi import APIRouter, Depends, Request, Response

from app.application.connections import (
    AddConnection,
    DeleteConnection,
    ListConnections,
    SwitchConnection,
    TestConnection,
    UpdateConnection,
)
from app.domain.connections import CATALOG, Connection
from app.entrypoints.http.auth import require_identity
from app.entrypoints.http.schemas.connections import (
    AddConnectionBody,
    CatalogEntryOut,
    ConnectionOut,
    ToolOut,
    UpdateConnectionBody,
)
from app.ports.auth import Identity

router = APIRouter(prefix="/api/v1/mcp-servers")
catalog_router = APIRouter(prefix="/api/v1/mcp-catalog")


def _out(connection: Connection) -> ConnectionOut:
    return ConnectionOut(
        id=connection.id,
        name=connection.name,
        url=connection.url,
        has_token=connection.sealed_token is not None,
        tools=connection.tools,
        campaign_ids=connection.campaign_ids,
        consented_at=connection.consented_at,
        catalog_id=connection.catalog_id,
        description=connection.description,
    )


@router.post("", status_code=201, response_model=ConnectionOut)
def add_connection(
    body: AddConnectionBody,
    request: Request,
    identity: Identity = Depends(require_identity),
) -> ConnectionOut:
    add: AddConnection = request.app.state.add_connection
    connection = add.execute(
        owner_id=identity.user_id,
        name=body.name,
        url=body.url,
        token=body.token.get_secret_value() if body.token else None,
        consent=body.consent,
        catalog_id=body.catalog_id,
        description=body.description,
    )
    return _out(connection)


@router.get("", response_model=list[ConnectionOut])
def list_connections(
    request: Request, identity: Identity = Depends(require_identity)
) -> list[ConnectionOut]:
    connections: ListConnections = request.app.state.list_connections
    return [_out(c) for c in connections.execute(owner_id=identity.user_id)]


@router.patch("/{connection_id}", response_model=ConnectionOut)
def update_connection(
    connection_id: int,
    body: UpdateConnectionBody,
    request: Request,
    identity: Identity = Depends(require_identity),
) -> ConnectionOut:
    update: UpdateConnection = request.app.state.update_connection
    # Only what the client sent: an omitted field is kept.
    changes = body.model_dump(exclude_unset=True)
    if "token" in changes:
        changes["token"] = body.token.get_secret_value() if body.token else None
    return _out(
        update.execute(
            owner_id=identity.user_id, connection_id=connection_id, changes=changes
        )
    )


@router.delete("/{connection_id}", status_code=204)
def delete_connection(
    connection_id: int,
    request: Request,
    identity: Identity = Depends(require_identity),
) -> Response:
    delete: DeleteConnection = request.app.state.delete_connection
    delete.execute(owner_id=identity.user_id, connection_id=connection_id)
    return Response(status_code=204)


@router.post("/{connection_id}/test", response_model=list[ToolOut])
def test_connection(
    connection_id: int,
    request: Request,
    identity: Identity = Depends(require_identity),
) -> list[ToolOut]:
    test: TestConnection = request.app.state.test_connection
    tools = test.execute(owner_id=identity.user_id, connection_id=connection_id)
    return [
        ToolOut(
            name=t.name,
            description=t.description,
            read_only=t.read_only,
            query_arg=t.query_arg,
        )
        for t in tools
    ]


@router.put("/{connection_id}/campaigns/{campaign_id}", status_code=204)
def switch_on(
    connection_id: int,
    campaign_id: str,
    request: Request,
    identity: Identity = Depends(require_identity),
) -> Response:
    switch: SwitchConnection = request.app.state.switch_connection
    switch.execute(
        owner_id=identity.user_id,
        connection_id=connection_id,
        campaign_id=campaign_id,
        on=True,
    )
    return Response(status_code=204)


@router.delete("/{connection_id}/campaigns/{campaign_id}", status_code=204)
def switch_off(
    connection_id: int,
    campaign_id: str,
    request: Request,
    identity: Identity = Depends(require_identity),
) -> Response:
    switch: SwitchConnection = request.app.state.switch_connection
    switch.execute(
        owner_id=identity.user_id,
        connection_id=connection_id,
        campaign_id=campaign_id,
        on=False,
    )
    return Response(status_code=204)


@catalog_router.get("", response_model=list[CatalogEntryOut])
def list_catalog(
    _identity: Identity = Depends(require_identity),
) -> list[CatalogEntryOut]:
    """The vetted apps (#195). Signed-in only: it is product data, not public."""
    return [
        CatalogEntryOut(
            id=entry.id,
            name=entry.name,
            category=entry.category,
            connect=entry.connect.value,
            url=entry.url,
            allowed_tools=None
            if entry.allowed_tools is None
            else list(entry.allowed_tools),
            description=entry.description,
            setup_help=entry.setup_help,
        )
        for entry in CATALOG
    ]
