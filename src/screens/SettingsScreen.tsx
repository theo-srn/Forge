// Réglages : récup, alertes, apparence, sauvegarde des données.
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { ConfirmSheet, Screen, Segmented, Stepper, Toggle, TopBar } from '../components/ui';
import { beep, canVibrate, primeAudio } from '../lib/alert';
import { type Backup, parseBackup } from '../lib/backup';
import { exportNow } from '../lib/export';
import { fmtClock, fmtDate, fmtRelative, plural } from '../lib/format';
import { useSheet } from '../lib/router';
import { eraseEverything, restoreBackup, updateSettings, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import type { ThemeSetting } from '../lib/types';

/** Événement Chrome/Android permettant de proposer l'installation de l'appli. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

let installEvent: InstallPromptEvent | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e as InstallPromptEvent;
  });
}

const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as unknown as { standalone?: boolean }).standalone === true;

const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

export function SettingsScreen() {
  const settings = useStore((s) => s.settings);
  const persistent = useStore((s) => s.persistent);
  const guarded = useStore((s) => s.protected);
  const counts = useStore((s) => s.workouts.length);
  const fileInput = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Backup | null>(null);
  const [canInstall, setCanInstall] = useState(installEvent !== null);
  const importSheet = useSheet();
  const eraseSheet = useSheet();

  useEffect(() => {
    const onPrompt = () => setCanInstall(true);
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  const setRest = (seconds: number) => updateSettings({ restSeconds: Math.min(600, Math.max(15, seconds)) });

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPending(parseBackup(await file.text()));
      importSheet.open();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Fichier illisible', 'error');
    }
  };

  return (
    <Screen header={<TopBar title="Réglages" back="/" />}>
      {!persistent && (
        <p className="hint-card is-warning">
          Le stockage local est indisponible (navigation privée ?) : tes données seront perdues à la fermeture.
        </p>
      )}

      <h2 className="group-title">Récupération</h2>
      <div className="card group">
        <div className="row">
          <span className="row-text">
            <strong>Temps de récup par défaut</strong>
            <small>
              Lancé quand tu coches une série. Il vaut pour tous les exercices, sauf ceux réglés sur « Personnalisé ».
            </small>
          </span>
          <Stepper
            display={fmtClock(settings.restSeconds)}
            onMinus={() => setRest(settings.restSeconds - 15)}
            onPlus={() => setRest(settings.restSeconds + 15)}
            minusLabel="Réduire de 15 secondes"
            plusLabel="Allonger de 15 secondes"
          />
        </div>
        <label className="row">
          <span className="row-text">
            <strong>Bip de fin de récup</strong>
            <small>Se mélange à ta musique. Coupé si le téléphone est en silencieux.</small>
          </span>
          <Toggle
            checked={settings.sound}
            label="Bip de fin de récup"
            onChange={(sound) => {
              updateSettings({ sound });
              if (sound) {
                primeAudio();
                beep();
              }
            }}
          />
        </label>
        <label className="row">
          <span className="row-text">
            <strong>Vibration</strong>
            <small>{canVibrate ? 'À la fin de la récup.' : "Non disponible sur cet appareil (limite d'iOS)."}</small>
          </span>
          <Toggle
            checked={settings.vibrate && canVibrate}
            disabled={!canVibrate}
            label="Vibration"
            onChange={(vibrate) => updateSettings({ vibrate })}
          />
        </label>
        <label className="row">
          <span className="row-text">
            <strong>Écran allumé pendant la séance</strong>
            <small>Évite de déverrouiller le téléphone entre deux séries, et garantit le bip.</small>
          </span>
          <Toggle
            checked={settings.keepAwake}
            label="Écran allumé pendant la séance"
            onChange={(keepAwake) => updateSettings({ keepAwake })}
          />
        </label>
      </div>

      <h2 className="group-title">Apparence</h2>
      <Segmented<ThemeSetting>
        label="Thème"
        value={settings.theme}
        onChange={(theme) => updateSettings({ theme })}
        options={[
          { value: 'dark', label: 'Sombre' },
          { value: 'light', label: 'Clair' },
          { value: 'auto', label: 'Automatique' },
        ]}
      />

      <h2 className="group-title">Données</h2>
      <div className="card group">
        <p className="group-note">
          Tout est enregistré sur ce téléphone uniquement. L'export ouvre le menu de partage : choisis Drive (ou
          « Enregistrer dans Fichiers » sur iPhone) pour mettre le fichier à l'abri. L'import le relit au même
          endroit.
        </p>
        {guarded !== null && (
          <p className="group-note">
            {guarded
              ? 'Stockage protégé : le navigateur ne videra pas ces données pour gagner de la place.'
              : "Stockage non protégé : le navigateur peut vider ces données s'il manque de place. Installe l'appli sur l'écran d'accueil, et exporte régulièrement."}
          </p>
        )}
        <button className="row row-btn" onClick={() => void exportNow()}>
          <Icon name="download" size={22} />
          <span className="row-text">
            <strong>Exporter une sauvegarde</strong>
            <small>
              {settings.lastExportAt
                ? `Dernière sauvegarde ${fmtRelative(settings.lastExportAt)}`
                : counts > 0
                  ? 'Aucune sauvegarde pour le moment'
                  : 'Un fichier à garder sur Drive ou ailleurs'}
            </small>
          </span>
        </button>
        <button className="row row-btn" onClick={() => fileInput.current?.click()}>
          <Icon name="upload" size={22} />
          <span className="row-text">
            <strong>Importer une sauvegarde</strong>
            <small>Depuis Drive ou le téléphone. Remplace les données actuelles.</small>
          </span>
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            void onFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <button className="row row-btn is-danger" onClick={eraseSheet.open}>
          <Icon name="trash" size={22} />
          <span className="row-text">
            <strong>Tout effacer</strong>
          </span>
        </button>
      </div>

      {!isStandalone() && (
        <>
          <h2 className="group-title">Installation</h2>
          <div className="card group">
            {canInstall ? (
              <button
                className="row row-btn"
                onClick={() => {
                  void installEvent?.prompt();
                  installEvent = null;
                  setCanInstall(false);
                }}
              >
                <Icon name="download" size={22} />
                <span className="row-text">
                  <strong>Installer l'appli</strong>
                  <small>Ajoute Forge à l'écran d'accueil</small>
                </span>
              </button>
            ) : (
              <p className="group-note">
                {isIOS()
                  ? "Sur iPhone : ouvre cette page dans Safari, touche Partager, puis « Sur l'écran d'accueil ». L'appli s'ouvrira alors en plein écran et tes données seront conservées."
                  : "Sur Android : ouvre le menu ⋮ de Chrome, puis « Ajouter à l'écran d'accueil » ou « Installer l'application »."}
              </p>
            )}
          </div>
        </>
      )}

      <p className="about">Forge · version {__APP_VERSION__}</p>

      <ConfirmSheet
        sheet={importSheet}
        title="Remplacer toutes les données ?"
        confirmLabel="Importer et remplacer"
        danger
        onConfirm={() => {
          if (!pending) return;
          restoreBackup(pending);
          setPending(null);
          toast('Sauvegarde importée');
        }}
      >
        {pending &&
          `Sauvegarde du ${fmtDate(pending.exportedAt)} : ${plural(pending.workouts.length, 'séance')}, ${plural(pending.exercises.length, 'exercice')}, ${plural(pending.bodyweights.length, 'pesée')}, ${plural(pending.days.length, 'jour', 'jours')} de journal. Les données actuelles de ce téléphone seront remplacées.`}
      </ConfirmSheet>

      <ConfirmSheet
        sheet={eraseSheet}
        title="Tout effacer ?"
        confirmLabel="Effacer toutes mes données"
        danger
        onConfirm={() => {
          eraseEverything();
          toast('Données effacées');
        }}
      >
        Séances, séances types, pesées, journal et exercices que tu as créés seront supprimés de ce téléphone ; il ne
        restera que la liste de base des exercices. Cette action est définitive : exporte une sauvegarde avant si tu
        veux pouvoir revenir en arrière.
      </ConfirmSheet>
    </Screen>
  );
}
