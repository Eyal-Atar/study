import { useEffect, useRef } from 'react'
import { useT } from '../i18n/LocaleProvider'
import { WnArrowIcon } from '../ui/icons/wn'
import { UserText } from '../ui/UserText'
import { Burst, Label, MutedText, PrimaryButton, Surface, TextButton, Wordmark } from '../wn'
import type { AfterDone } from './afterDone'
import { focusPath, NEXT_PATH } from './paths'
import { Screen } from './Screen'
import { WeekRow } from './WeekRow'

// The screen after "Done" (W04 Task 11, Done.dc.html): the lilac screen with the mark of done, what
// was done and how much is left today, the week, and what comes after. It is a state of the focus
// screen and not an address of its own, and it draws what it is given: `after` is worked out once,
// at the press, from the answer GET /next had then, so it needs no network and does not change when
// the refresh lands under it.
// The motion is the one of the kit (wn/motion.css), in the order of the canvas: the mark at once, the
// title, the sentence, the week and the bottom each a little later, all over within a second and a
// half. A student who asked for less motion sees all of it in place at once.
// The waits are set on the element that rises itself, never on one around the mark: --delay is
// inherited, and the circle of the mark must not wait.
export function DoneView({ title, after, today }: { title: string; after: AfterDone; today: string }) {
  const t = useT()
  const { then } = after
  const heading = useRef<HTMLHeadingElement>(null)

  // The clock that held the focus is gone: the title takes it, so a screen reader says "Done.".
  useEffect(() => {
    heading.current?.focus()
  }, [])

  return (
    <Screen tone="lilac">
      <div className="flex flex-1 flex-col justify-between gap-5">
        <div className="flex h-11 items-center px-1">
          <Wordmark />
        </div>

        <div className="flex flex-col gap-5.5 px-1">
          <Burst />
          <h1 ref={heading} tabIndex={-1} className="wn-rise font-wn-display text-wn-title-lg font-semibold tracking-wn-title">
            {t.done.title}
          </h1>
          <p className="wn-rise text-wn-lead wrap-anywhere [--delay:0.35s]">
            {t.done.name(title)} {t.done.left(after.left)}
          </p>
          <div className="wn-rise [--delay:0.45s]">
            <WeekRow week={after.week} today={today} pop={after.day} />
          </div>
        </div>

        <div className="wn-rise flex flex-col gap-3 [--delay:0.6s]">
          {then === null ? (
            <PrimaryButton to={NEXT_PATH}>{t.done.finish}</PrimaryButton>
          ) : (
            <>
              <Surface tone="white" className="flex flex-col gap-1.5 rounded-wn-row-lg px-5.5 py-4.5">
                <MutedText>
                  <Label>{t.done.then}</Label>
                </MutedText>
                <p className="text-wn-button font-semibold wrap-anywhere">
                  <UserText>{then.task_title}</UserText>
                </p>
                <p className="text-wn-body wrap-anywhere">
                  <MutedText>
                    <UserText>{then.exam_name}</UserText>
                    {' · '}
                    {t.common.duration(then.minutes)}
                  </MutedText>
                </p>
              </Surface>
              <PrimaryButton to={focusPath(then.id)} iconEnd={WnArrowIcon}>
                {t.done.keepGoing}
              </PrimaryButton>
              <TextButton size="medium" to={NEXT_PATH}>{t.done.enough}</TextButton>
            </>
          )}
        </div>
      </div>
    </Screen>
  )
}
