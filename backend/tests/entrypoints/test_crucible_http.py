import pytest
from app.domain.combat import packs
from fastapi.testclient import TestClient

# The app, gm and rival fixtures are the character suite's.
from tests.entrypoints.test_characters_http import app, gm, rival  # noqa: F401

PARTY = [
    {
        "key": "bram",
        "name": "Bram",
        "side": "party",
        "ac": 18,
        "hp": 44,
        "isPc": True,
        "multiattack": 2,
        "attacks": [{"name": "Longsword", "toHit": 7, "damage": "1d8+4"}],
        "source": "sheet",
        "characterId": 3,
    },
    {
        "key": "maren",
        "name": "Maren",
        "side": "party",
        "ac": 18,
        "hp": 38,
        "isPc": True,
        "level": 5,
        "spellAttack": 7,
        "spellDc": 15,
        "spellMod": 4,
        "spells": ["Sacred Flame", "Healing Word"],
        "slots": {"1": 4},
        "attacks": [{"name": "Mace", "toHit": 5, "damage": "1d6+2"}],
    },
]
FOES = [
    {
        "key": "goblin",
        "name": "Goblin",
        "side": "foes",
        "count": 4,
        "ac": 15,
        "hp": 10,
        "attacks": [{"name": "Scimitar", "toHit": 4, "damage": "1d6+2"}],
        "features": ["Nimble Escape"],
        "source": "idea",
    },
]


@pytest.fixture
def campaign(gm: TestClient) -> str:  # noqa: F811
    response = gm.post(
        "/api/v1/campaigns", json={"name": "Ashfall", "systemId": "dnd-2024"}
    )
    return f"/api/v1/campaigns/{response.json()['id']}"


def _create(gm: TestClient, campaign: str, **body) -> dict:  # noqa: F811
    response = gm.post(
        f"{campaign}/encounters",
        json={"name": "Goblin ambush", "combatants": PARTY + FOES} | body,
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_create_list_rename_delete(gm: TestClient, campaign: str) -> None:  # noqa: F811
    created = _create(gm, campaign, posture="conserve")
    assert created["posture"] == "conserve"
    assert created["engineVersion"] == "0.3"
    assert created["baseSeed"] >= 1
    assert created["combatants"][2]["count"] == 4
    assert created["combatants"][0]["characterId"] == 3
    assert [e["name"] for e in gm.get(f"{campaign}/encounters").json()] == [
        "Goblin ambush"
    ]
    url = f"{campaign}/encounters/{created['id']}"
    renamed = gm.patch(url, json={"name": "Bridge ambush"}).json()
    assert renamed["name"] == "Bridge ambush"
    assert renamed["baseSeed"] == created["baseSeed"]
    assert gm.delete(url).status_code == 204
    assert gm.get(url).status_code == 404
    assert gm.get(f"{campaign}/encounters").json() == []


def test_forecast_recomputes_identically(gm: TestClient, campaign: str) -> None:  # noqa: F811
    created = _create(gm, campaign, baseSeed=417)
    url = f"{campaign}/encounters/{created['id']}"
    first = gm.post(f"{url}/forecast").json()
    second = gm.post(f"{url}/forecast").json()
    assert first == second
    assert first["fights"] == 1000
    assert sum(c["n"] for c in first["counts"].values()) == 1000
    assert len(first["outcomes"]) == 1000
    assert "Goblin 1: Nimble Escape" in first["notModelled"]
    assert first["engineChanged"] is False
    worst = next(k for k in first["kept"] if k["label"] == "Worst")
    fight = gm.post(f"{url}/replay", json={"index": worst["index"]}).json()
    assert fight["outcome"] == worst["outcome"]
    assert fight["seed"] == worst["seed"]
    assert fight["events"][1]["state"]


def test_a_draft_runs_without_saving(gm: TestClient, campaign: str) -> None:  # noqa: F811
    body = {"combatants": PARTY + FOES, "posture": "blaze", "seed": 9}
    draft = gm.post(f"{campaign}/crucible/forecast", json=body)
    assert draft.status_code == 200, draft.text
    replay = gm.post(f"{campaign}/crucible/replay", json=body | {"index": 0})
    assert replay.status_code == 200
    assert gm.get(f"{campaign}/encounters").json() == []


def test_bad_setups_are_refused(gm: TestClient, campaign: str) -> None:  # noqa: F811
    url = f"{campaign}/encounters"
    assert gm.post(url, json={"name": " "}).status_code == 400
    only_party = {"name": "x", "combatants": PARTY}
    assert gm.post(url, json=only_party).status_code == 400
    bad_dice = [FOES[0] | {"attacks": [{"name": "Claw", "toHit": 3, "damage": "lots"}]}]
    assert (
        gm.post(url, json={"name": "x", "combatants": PARTY + bad_dice}).status_code
        == 400
    )
    assert gm.post(url, json={"name": "x", "posture": "reckless"}).status_code == 422


def test_a_caster_with_nothing_to_cast_saves_but_does_not_run(
    gm: TestClient,  # noqa: F811
    campaign: str,
) -> None:
    mira = PARTY[1] | {"name": "Mira", "attacks": [], "spells": ["Życzenie"]}
    created = _create(gm, campaign, combatants=[mira, *FOES])
    refused = gm.post(f"{campaign}/encounters/{created['id']}/forecast")
    assert refused.status_code == 400
    assert "Mira has nothing to fight with" in refused.text


def test_a_forecast_says_who_fought_without_some_spells(
    gm: TestClient,  # noqa: F811
    campaign: str,
) -> None:
    maren = PARTY[1] | {"spells": ["Święty płomień", "Życzenie", "Kula ognia"]}
    body = {"combatants": [PARTY[0], maren, *FOES], "seed": 9}
    ran = gm.post(f"{campaign}/crucible/forecast", json=body).json()
    assert ran["leftOut"] == ["Maren"]
    assert "Maren: Życzenie" in ran["notModelled"]
    assert "Maren: Kula ognia (no slot for it)" in ran["notModelled"]
    assert "Maren: Święty płomień" not in ran["notModelled"]


def test_another_gm_cannot_reach_it(
    gm: TestClient,  # noqa: F811
    rival: TestClient,  # noqa: F811
    campaign: str,
) -> None:
    created = _create(gm, campaign)
    url = f"{campaign}/encounters/{created['id']}"
    assert rival.get(url).status_code in (403, 404)
    assert rival.post(f"{url}/forecast").status_code in (403, 404)


def _campaign(gm: TestClient, system_id: str) -> str:  # noqa: F811
    made = gm.post("/api/v1/campaigns", json={"name": "Paal", "systemId": system_id})
    return f"/api/v1/campaigns/{made.json()['id']}"


def test_each_system_names_the_rules_it_fights_with(gm: TestClient) -> None:  # noqa: F811
    systems = {s["id"]: s["crucible"] for s in gm.get("/api/v1/systems").json()}
    assert systems == {
        "dnd-2014": "dnd5e",
        "dnd-2024": "dnd5e",
        "traveller-2e": "traveller",
    }
    ran = gm.post(
        f"{_campaign(gm, 'dnd-2014')}/crucible/forecast",
        json={"combatants": PARTY + FOES, "seed": 9},
    )
    assert ran.json()["pack"] == "dnd5e-2014-slim"


def _traveller(name: str, side: str, **block) -> dict:
    stats = {"strength": 7, "dexterity": 8, "endurance": 7, "protection": 3} | block
    return {
        "key": name.lower(),
        "name": name,
        "side": side,
        "isPc": side == "party",
        "traveller": stats,
    }


RIFLE = {"name": "Rifle", "skill": 1, "damage": "3D"}


def test_a_traveller_encounter_saves_runs_and_replays(gm: TestClient) -> None:  # noqa: F811
    url = f"{_campaign(gm, 'traveller-2e')}/encounters"
    lena = _traveller("Lena", "party", weapons=[RIFLE])
    raider = _traveller("Raider", "foes") | {"count": 2}
    saved = gm.post(url, json={"name": "Paal", "combatants": [lena, raider]})
    assert saved.status_code == 201, saved.text
    first = saved.json()["combatants"][0]
    assert first["ac"] is None
    assert first["traveller"]["weapons"] == [RIFLE | {"melee": False}]
    one = f"{url}/{saved.json()['id']}"
    forecast = gm.post(f"{one}/forecast").json()
    assert forecast["pack"] == "traveller-2e-slim"
    assert forecast["fights"] == 1000
    fight = gm.post(f"{one}/replay", json={"index": 0}).json()
    assert any("2D " in event["dice"] for event in fight["events"])


def test_another_systems_values_never_run_in_traveller(gm: TestClient) -> None:  # noqa: F811
    url = _campaign(gm, "traveller-2e")
    draft = {"combatants": PARTY + FOES, "seed": 9}
    for path, body in (
        ("/encounters", {"name": "x", "combatants": PARTY + FOES}),
        ("/crucible/forecast", draft),
        ("/crucible/replay", draft | {"index": 0}),
    ):
        refused = gm.post(url + path, json=body)
        assert refused.status_code == 400, path
        assert "Bram has no STR, DEX, END." in refused.text
    bare = _traveller("Lena", "party", weapons=[RIFLE | {"damage": ""}])
    body = {"combatants": [bare, _traveller("Raider", "foes")], "seed": 9}
    refused = gm.post(f"{url}/crucible/forecast", json=body)
    assert "Rifle has no damage" in refused.text


def test_a_system_with_no_rules_pack_is_never_run(
    gm: TestClient,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    url = _campaign(gm, "dnd-2014")
    saved = f"{url}/encounters/{_create(gm, url)['id']}"
    monkeypatch.delitem(packs.PACKS, "dnd-2014")
    draft = {"combatants": PARTY + FOES, "seed": 9}
    for path, body in (
        (f"{url}/encounters", {"name": "x"}),
        (f"{url}/crucible/forecast", draft),
        (f"{url}/crucible/replay", draft | {"index": 0}),
        (f"{saved}/forecast", {}),
        (f"{saved}/replay", {"index": 0}),
    ):
        refused = gm.post(path, json=body)
        assert refused.status_code == 400, path
        assert "D&D 2014" in refused.text
    assert gm.delete(saved).status_code == 204


def test_the_encounter_budget_is_served_for_2024_only(
    gm: TestClient,  # noqa: F811
    rival: TestClient,  # noqa: F811
    campaign: str,
) -> None:
    size = gm.get(f"{campaign}/crucible/difficulty").json()
    assert size["budget"]["17"] == [4500, 7200, 11700]
    assert {"cr": "1/4", "xp": 50}.items() <= size["creatures"][2].items()
    assert "CC BY 4.0" in size["credit"]
    other = gm.get(f"{_campaign(gm, 'dnd-2014')}/crucible/difficulty")
    assert (other.status_code, other.json()) == (200, None)
    assert rival.get(f"{campaign}/crucible/difficulty").status_code == 404


def test_a_foe_keeps_its_challenge_rating(gm: TestClient, campaign: str) -> None:  # noqa: F811
    foe = FOES[0] | {"cr": "1/4"}
    saved = _create(gm, campaign, combatants=[*PARTY, foe])
    assert [c["cr"] for c in saved["combatants"]] == [None, None, "1/4"]
    body = {"name": "Odd", "combatants": [*PARTY, FOES[0] | {"cr": "31"}]}
    assert gm.post(f"{campaign}/encounters", json=body).status_code == 422
