import dataclasses

from fastapi import APIRouter, Depends, Request, Response

from app.application.quests import (
    CreateQuest,
    DeleteQuest,
    GetQuest,
    ListQuests,
    UpdateQuest,
)
from app.domain.quests import Quest, QuestStatus
from app.entrypoints.http.auth import require_campaign
from app.entrypoints.http.schemas.quests import (
    CreateQuestBody,
    QuestOut,
    UpdateQuestBody,
)

router = APIRouter(
    prefix="/api/v1/campaigns/{campaign_id}", dependencies=[Depends(require_campaign)]
)


def _out(quest: Quest) -> QuestOut:
    # Extra keys (campaign_id) are ignored.
    return QuestOut(**dataclasses.asdict(quest))


@router.post("/quests", status_code=201, response_model=QuestOut)
def create_quest(campaign_id: str, body: CreateQuestBody, request: Request) -> QuestOut:
    create: CreateQuest = request.app.state.create_quest
    return _out(create.execute(campaign_id=campaign_id, **body.model_dump()))


# shortcut: unpaged; a campaign's log holds dozens of quests, not thousands.
@router.get("/quests", response_model=list[QuestOut])
def list_quests(
    campaign_id: str, request: Request, status: QuestStatus | None = None
) -> list[QuestOut]:
    quests: ListQuests = request.app.state.list_quests
    found = quests.execute(campaign_id=campaign_id, status=status)
    return [_out(quest) for quest in found]


@router.get("/quests/{quest_id}", response_model=QuestOut)
def get_quest(campaign_id: str, quest_id: int, request: Request) -> QuestOut:
    get: GetQuest = request.app.state.get_quest
    return _out(get.execute(campaign_id=campaign_id, quest_id=quest_id))


@router.patch("/quests/{quest_id}", response_model=QuestOut)
def update_quest(
    campaign_id: str, quest_id: int, body: UpdateQuestBody, request: Request
) -> QuestOut:
    update: UpdateQuest = request.app.state.update_quest
    # Only what the client sent: an omitted field is kept, null clears it.
    changes = body.model_dump(exclude_unset=True)
    return _out(
        update.execute(campaign_id=campaign_id, quest_id=quest_id, changes=changes)
    )


@router.delete("/quests/{quest_id}", status_code=204)
def delete_quest(campaign_id: str, quest_id: int, request: Request) -> Response:
    delete: DeleteQuest = request.app.state.delete_quest
    delete.execute(campaign_id=campaign_id, quest_id=quest_id)
    return Response(status_code=204)
