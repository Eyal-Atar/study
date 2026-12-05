import { WnPlusIcon } from '../ui/icons/wn'
import { useT } from '../i18n/LocaleProvider'
import { IconButton, Wordmark } from '../wn'

// Where "add something" leads until the add screen is built (W05): the exams, in the old shell.
const ADD_PATH = '/exams'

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
