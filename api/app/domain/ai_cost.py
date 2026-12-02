"""A rough dollar estimate of what the Claude calls cost, from the `app.ai_usage` ledger.

Prices are dollars per million tokens, from
https://platform.claude.com/docs/en/about-claude/pricing (checked 2026-12-01). Haiku's
price is the one for prompts up to 100,000 tokens.

The estimate is a floor, not the bill: deleting an account deletes its `ai_usage` rows
(cascade), so spend by users who left is no longer counted. The owner's prepaid credit and
Anthropic's console are the truth; this only says "about this much" early enough to act.
"""

import logging
from dataclasses import dataclass
from datetime import datetime
from typing import Final

import psycopg
from psycopg.rows import tuple_row

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Price:
    input: float
    output: float
    cache_write: float
    cache_read: float


PRICES: Final[dict[str, Price]] = {
    "claude-sonnet-5-5": Price(2.00, 10.00, 2.50, 0.10),
    "claude-haiku-5-5": Price(0.10, 0.50, 0.125, 0.01),
    "claude-opus-5-5": Price(4.00, 20.00, 5.00, 0.20),
}
FALLBACK_MODEL: Final = "claude-opus-5-5"

_warned_models: set[str] = set()


def estimate_usd(
    model: str, input_tokens: int, output_tokens: int, cache_creation: int, cache_read: int
) -> float:
    price = PRICES.get(model)
    if price is None:
        if model not in _warned_models:
            _warned_models.add(model)
            logger.warning("unknown model %s in ai cost estimate; priced like Opus", model)
        price = PRICES[FALLBACK_MODEL]
    return (
        input_tokens * price.input
        + output_tokens * price.output
        + cache_creation * price.cache_write
        + cache_read * price.cache_read
    ) / 1_000_000


def month_to_date_usd(conn: psycopg.Connection, now: datetime) -> float:
    """The estimated spend since the start of `now`'s calendar month in UTC."""
    with conn.cursor(row_factory=tuple_row) as cur:
        cur.execute(
            """
            SELECT model,
                   COALESCE(sum(input_tokens), 0)::bigint,
                   COALESCE(sum(output_tokens), 0)::bigint,
                   COALESCE(sum(cache_creation_input_tokens), 0)::bigint,
                   COALESCE(sum(cache_read_input_tokens), 0)::bigint
            FROM app.ai_usage
            WHERE created_at >= date_trunc('month', %s::timestamptz AT TIME ZONE 'UTC')
                                AT TIME ZONE 'UTC'
            GROUP BY model
            """,
            (now,),
        )
        rows = cur.fetchall()
    return sum(estimate_usd(str(m), int(i), int(o), int(cc), int(cr)) for m, i, o, cc, cr in rows)
