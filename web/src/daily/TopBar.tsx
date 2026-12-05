import { WnPlusIcon } from '../ui/icons/wn'
import { useT } from '../i18n/LocaleProvider'
import { IconButton, Wordmark } from '../wn'
import { ADD_PATH } from './paths'

// The top row of a daily screen: the name at the start, "add" at the far end.
export function TopBar() {
  const t = useT()
  return (
    <div className="flex items-center justify-between px-1">
      <Wordmark />
      <IconButton icon={WnPlusIcon} aria-label={t.common.add} to={ADD_PATH} />
    </div>
  )
}
