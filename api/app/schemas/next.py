import datetime as dt
from typing import Literal, Self

from pydantic import BaseModel

from app.schemas.plan import BlockOut
from app.services.next import NextBlockView, NextView


class NextBlockOut(BlockOut):
    # The block's length, and the days from the local date to its exam.
    minutes: int
    days_to_exam: int


def _next_block(view: NextBlockView | None) -> NextBlockOut | None:
    if view is None:
        return None
    return NextBlockOut.model_validate(
        {
            **BlockOut.model_validate(view.block).model_dump(),
            "minutes": view.minutes,
            "days_to_exam": view.days_to_exam,
        }
    )


class TodayCountOut(BaseModel):
    # Today's planned and done blocks; done of them.
    total: int
    done: int


class WeekDayOut(BaseModel):
    date: dt.date
    done: int


class WeekOut(BaseModel):
    # Sunday to Saturday of today's study day: done blocks by their study day.
    days: list[WeekDayOut]
    done: int


class NextResponse(BaseModel):
    state: Literal["task", "missed", "simulation", "day_done"]
    date: dt.date
    # None only in day_done.
    block: NextBlockOut | None
    # The block after `block` today; None in day_done.
    then: NextBlockOut | None
    # Only in missed: where "move to later today" starts the block; None if it cannot.
    # A later block of the same exam today counts against today's minutes, so it can be
    # None (and the action 409 no_time_today) while the afternoon is open.
    move_to: dt.datetime | None
    today: TodayCountOut
    week: WeekOut

    @classmethod
    def from_view(cls, view: NextView) -> Self:
        return cls(
            state=view.state,
            date=view.date,
            block=_next_block(view.block),
            then=_next_block(view.then),
            move_to=view.move_to,
            today=TodayCountOut(total=view.today_total, done=view.today_done),
            week=WeekOut(
                days=[WeekDayOut(date=day.date, done=day.done) for day in view.week],
                done=sum(day.done for day in view.week),
            ),
        )
