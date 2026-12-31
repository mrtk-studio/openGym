// What happens to a backup once it is read (Settings → Data & backup → Import backup, and Restore
// from WebDAV, #582): the server is asked first whether the profile has workouts the backup does
// not, and the person chooses to replace or to merge; with nothing at stake, one confirm. Kept in
// one place so both ways in ask the very same questions.
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { food, splitFood } from '../lib/food/live.ts'
import { goalsStay } from '../lib/goals/live.ts'
import { menuSheet, confirmSheet } from '../sheets.jsx'
import { syncMedia } from '../lib/media-sync.js'
import { limitsFrom } from '../lib/media-limits.js'

/** `read`: what lib/backup-media.js readBackupFile answered. `onDone` after the import. */
export async function confirmBackupImport(read, { onDone } = {}) {
  const toast = m => useUI.getState().toast(m)
  const { importConflict, importBackup } = useStore.getState()
  // The food diary is stored apart from the training. A backup from before it, or of someone who
  // keeps none, says nothing about food: the diary on this device stays, and the question says so.
  const { state, food: eaten } = splitFood(read.state)
  const kept = (!eaten && await food.exported() ? ' ' + t('This backup has no food diary, so yours is kept.') : '') + goalsStay(useStore.getState().user)
  const apply = async mergeWith => {
    if (read.files.length) {
      const { storeBackupMedia } = await import('../lib/backup-media.js')
      await storeBackupMedia(read.files, { limits: limitsFrom(useStore.getState().config) })
    }
    importBackup(state, { mergeWith })
    if (eaten) await food.restore(eaten, { replace: !mergeWith })
    // The photos it brought are pending here and maybe gone from the server (a reset): sent now,
    // not after the ten-minute dedupe of the run before the reset.
    if (read.files.length) syncMedia({ force: true })
    toast(t('Backup imported'))
    onDone?.()
  }
  // Signed in, the server is asked first: a workout logged since the backup was made, or on
  // another device meanwhile, would be deleted from the profile by the replace — said, with the
  // choice to merge those in instead (useStore importConflict / importBackup).
  const conflict = await importConflict(state)
  if (conflict) {
    const n = conflict.workouts
    menuSheet({
      title: t('Import backup?'),
      subtitle: (conflict.device
        ? t(n === 1 ? 'This device has 1 workout that is not in this backup. Replacing deletes it.'
          : 'This device has {0} workouts that are not in this backup. Replacing deletes them.', n)
        : t(n === 1
          ? 'The server has 1 workout that is not in this backup, logged since it was made or on another device. Replacing deletes it.'
          : 'The server has {0} workouts that are not in this backup, logged since it was made or on another device. Replacing deletes them.', n)) + kept,
      items: [
        { icon: 'trash', label: t('Replace anyway'), danger: true, onClick: () => apply(null) },
        { icon: 'merge', label: t('Merge them in'), onClick: () => apply(conflict) },
        { icon: 'xmark', label: t('Cancel'), onClick: () => {} },
      ],
    })
    return
  }
  confirmSheet({
    title: t('Import backup?'), message: t('This replaces all current data with the backup file.') + kept, confirmText: t('Import'), danger: true,
    onConfirm: () => apply(null)
  })
}
