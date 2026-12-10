// Export de la sauvegarde, depuis les réglages comme depuis le rappel de l'accueil.
import { makeBackup, shareBackup } from './backup';
import { getState, updateSettings } from './store';
import { toast } from './toast';

export async function exportNow(): Promise<void> {
  try {
    if (await shareBackup(makeBackup(getState()))) {
      updateSettings({ lastExportAt: Date.now(), backupSnoozedUntil: null });
      toast('Sauvegarde créée');
    }
  } catch {
    toast("L'export a échoué", 'error');
  }
}
