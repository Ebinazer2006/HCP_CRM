"""
Simple in-memory store standing in for a real database.

Swap this out later for MySQL/Postgres (SQLAlchemy) — the interface
(save_interaction / get_interaction) is kept intentionally DB-shaped so that
swap is a drop-in replacement rather than a rewrite.
"""

_INTERACTIONS: dict[str, dict] = {}


def save_interaction(data: dict) -> dict:
    interaction_id = data.get("id")
    if not interaction_id:
        import uuid
        interaction_id = str(uuid.uuid4())
        data["id"] = interaction_id

    existing = _INTERACTIONS.get(interaction_id, {})
    # Overwrite with every key present in `data`, including empty strings —
    # this is what allows Clear Field / Clear Form to actually persist.
    # (Only skip keys that are None, since None means "field wasn't touched".)
    existing.update({k: v for k, v in data.items() if v is not None})
    existing["id"] = interaction_id
    _INTERACTIONS[interaction_id] = existing
    return existing


def get_interaction(interaction_id: str) -> dict | None:
    return _INTERACTIONS.get(interaction_id)


def list_interactions() -> list[dict]:
    return list(_INTERACTIONS.values())
