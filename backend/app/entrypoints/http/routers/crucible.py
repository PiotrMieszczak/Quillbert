"""Crucible (#259): saved encounters, and forecasts and replays computed on request.
Forecast and replay routes are plain `def`, so FastAPI runs the engine in a worker
thread (ADR-0039)."""

from fastapi import APIRouter, Depends, Request, Response

from app.application.crucible import (
    CreateEncounter,
    DeleteEncounter,
    ForecastDraft,
    ForecastEncounter,
    GetEncounter,
    ListEncounters,
    ReplayDraftFight,
    ReplayEncounterFight,
    UpdateEncounter,
)
from app.domain.combat import Encounter, Fight, Forecast, Pack, require_pack
from app.entrypoints.http.auth import require_campaign
from app.entrypoints.http.schemas.crucible import (
    CombatantStateOut,
    CountOut,
    CreateEncounterBody,
    CreatureOut,
    DifficultyOut,
    DraftBody,
    DraftReplayBody,
    EncounterOut,
    EventOut,
    FightOut,
    ForecastOut,
    KeptOut,
    OptionOut,
    OrderOut,
    ReplayBody,
    UpdateEncounterBody,
    combatant_out,
)
from app.ports.auth import Identity

router = APIRouter(
    prefix="/api/v1/campaigns/{campaign_id}", dependencies=[Depends(require_campaign)]
)


def _pack(request: Request, _identity: Identity = Depends(require_campaign)) -> Pack:
    """The rules of the campaign's system; a system with none is refused (400)."""
    system = request.state.campaign.system
    return require_pack(system.id, system.name)


def _encounter(e: Encounter) -> EncounterOut:
    return EncounterOut(
        id=e.id,
        name=e.name,
        posture=e.posture,
        base_seed=e.base_seed,
        engine_version=e.engine_version,
        combatants=[combatant_out(c) for c in e.combatants],
    )


def _forecast(f: Forecast, saved_version: str | None = None) -> ForecastOut:
    return ForecastOut(
        base_seed=f.base_seed,
        fights=f.fights,
        engine_version=f.engine_version,
        engine_changed=saved_version is not None and saved_version != f.engine_version,
        pack=f.pack,
        counts={
            o.value: CountOut(n=c.n, low=c.low, high=c.high)
            for o, c in f.counts.items()
        },
        wins=f.wins,
        deaths=f.deaths,
        outcomes=[o.value for o in f.outcomes],
        median_rounds=f.median_rounds,
        rounds_low=f.rounds_low,
        rounds_high=f.rounds_high,
        kept=[
            KeptOut(
                label=k.label,
                index=k.index,
                seed=k.seed,
                outcome=k.outcome.value,
                rounds=k.rounds,
            )
            for k in f.kept
        ],
        not_modelled=f.not_modelled,
        assumptions=f.assumptions,
        left_out=f.left_out,
        spent=f.spent,
    )


def _fight(f: Fight) -> FightOut:
    return FightOut(
        seed=f.seed,
        outcome=f.outcome.value,
        rounds=f.rounds,
        order=[OrderOut(key=k, initiative=i) for k, i in f.order],
        events=[
            EventOut(
                round=e.round,
                actor=e.actor,
                text=e.text,
                dice=e.dice,
                kind=e.kind,
                options=[OptionOut(label=o.label, score=o.score) for o in e.options],
                state=[
                    CombatantStateOut(key=k, hp=hp, status=s) for k, hp, s in e.state
                ],
            )
            for e in f.events
        ],
    )


@router.get("/encounters", response_model=list[EncounterOut])
def list_encounters(campaign_id: str, request: Request) -> list[EncounterOut]:
    cases: ListEncounters = request.app.state.list_encounters
    return [_encounter(e) for e in cases.execute(campaign_id=campaign_id)]


@router.post("/encounters", status_code=201, response_model=EncounterOut)
def create_encounter(
    campaign_id: str,
    body: CreateEncounterBody,
    request: Request,
    pack: Pack = Depends(_pack),
) -> EncounterOut:
    create: CreateEncounter = request.app.state.create_encounter
    return _encounter(
        create.execute(
            campaign_id=campaign_id,
            pack=pack,
            name=body.name,
            posture=body.posture,
            combatants=[c.stored() for c in body.combatants],
            base_seed=body.base_seed,
        )
    )


@router.get("/encounters/{encounter_id}", response_model=EncounterOut)
def get_encounter(
    campaign_id: str, encounter_id: int, request: Request
) -> EncounterOut:
    get: GetEncounter = request.app.state.get_encounter
    return _encounter(get.execute(campaign_id=campaign_id, encounter_id=encounter_id))


@router.patch("/encounters/{encounter_id}", response_model=EncounterOut)
def update_encounter(
    campaign_id: str,
    encounter_id: int,
    body: UpdateEncounterBody,
    request: Request,
    pack: Pack = Depends(_pack),
) -> EncounterOut:
    update: UpdateEncounter = request.app.state.update_encounter
    changes = body.model_dump(exclude_unset=True, by_alias=False)
    if body.combatants is not None:
        changes["combatants"] = [c.stored() for c in body.combatants]
    return _encounter(
        update.execute(
            campaign_id=campaign_id,
            encounter_id=encounter_id,
            changes=changes,
            pack=pack,
        )
    )


@router.delete("/encounters/{encounter_id}", status_code=204)
def delete_encounter(campaign_id: str, encounter_id: int, request: Request) -> Response:
    delete: DeleteEncounter = request.app.state.delete_encounter
    delete.execute(campaign_id=campaign_id, encounter_id=encounter_id)
    return Response(status_code=204)


@router.post("/encounters/{encounter_id}/forecast", response_model=ForecastOut)
def forecast_encounter(
    campaign_id: str,
    encounter_id: int,
    request: Request,
    identity: Identity = Depends(require_campaign),
    pack: Pack = Depends(_pack),
) -> ForecastOut:
    forecast: ForecastEncounter = request.app.state.forecast_encounter
    encounter, result = forecast.execute(
        campaign_id=campaign_id,
        encounter_id=encounter_id,
        owner_id=identity.user_id,
        pack=pack,
    )
    return _forecast(result, encounter.engine_version)


@router.post("/encounters/{encounter_id}/replay", response_model=FightOut)
def replay_encounter(
    campaign_id: str,
    encounter_id: int,
    body: ReplayBody,
    request: Request,
    pack: Pack = Depends(_pack),
) -> FightOut:
    replay: ReplayEncounterFight = request.app.state.replay_encounter
    return _fight(
        replay.execute(
            campaign_id=campaign_id,
            encounter_id=encounter_id,
            index=body.index,
            pack=pack,
        )
    )


@router.get("/crucible/difficulty", response_model=DifficultyOut | None)
def difficulty(campaign_id: str, pack: Pack = Depends(_pack)) -> DifficultyOut | None:
    """How to size a fight here; null where the system's open rules do not say."""
    size = pack.difficulty
    if size is None:
        return None
    return DifficultyOut(
        budget=size.budget,
        creatures=[
            CreatureOut(cr=cr, xp=c.xp, ac=c.ac, hp=c.hp, damage=c.damage)
            for cr, c in size.creatures.items()
        ],
        credit=size.credit,
    )


@router.post("/crucible/forecast", response_model=ForecastOut)
def forecast_draft(
    campaign_id: str,
    body: DraftBody,
    request: Request,
    identity: Identity = Depends(require_campaign),
    pack: Pack = Depends(_pack),
) -> ForecastOut:
    forecast: ForecastDraft = request.app.state.forecast_draft
    return _forecast(
        forecast.execute(
            combatants=[c.stored() for c in body.combatants],
            posture=body.posture,
            seed=body.seed,
            owner_id=identity.user_id,
            pack=pack,
        )
    )


@router.post("/crucible/replay", response_model=FightOut)
def replay_draft(
    campaign_id: str,
    body: DraftReplayBody,
    request: Request,
    pack: Pack = Depends(_pack),
) -> FightOut:
    replay: ReplayDraftFight = request.app.state.replay_draft
    return _fight(
        replay.execute(
            combatants=[c.stored() for c in body.combatants],
            posture=body.posture,
            seed=body.seed,
            index=body.index,
            pack=pack,
        )
    )
