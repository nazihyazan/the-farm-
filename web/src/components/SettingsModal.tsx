import { useRef, useState } from 'react';
import {
  Accessibility,
  Check,
  Download,
  Gauge,
  RotateCcw,
  Settings,
  Type,
  Upload,
  Volume2,
  VolumeX,
  X,
  TriangleAlert,
  TriangleAlert as WarningIcon,
} from 'lucide-react';
import { ModalShell } from './Overlays';
import { sound } from '../game/sound';
import {
  DEFAULT_SETTINGS,
  EDITOR_FONT_OPTIONS,
  SPEED_OPTIONS,
  buildSaveBackup,
  parseSaveBackup,
  restoreSaveBackup,
  type GameSettings,
  type SaveBackup,
} from '../game/settings';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onClose: () => void;
}

interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  labelledBy: string;
  className?: string;
}

function Switch({ checked, onChange, labelledBy, className = '' }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      className={`settings-switch ${checked ? 'is-on' : ''} ${className}`}
      onClick={() => onChange(!checked)}
    >
      <span className="settings-switch-knob" aria-hidden="true" />
    </button>
  );
}

export function SettingsModal({ settings, onChange, onClose }: SettingsModalProps) {
  const [muted, setMuted] = useState(() => sound.isMuted());
  const [exported, setExported] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<{ backup: SaveBackup; sourceName: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const update = (patch: Partial<GameSettings>) => onChange({ ...settings, ...patch });

  const toggleSound = () => {
    const next = !muted;
    sound.setMuted(next);
    setMuted(next);
    if (!next) sound.play('step');
  };

  const handleExport = () => {
    setExported(false);
    const blob = new Blob([buildSaveBackup()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'farmer-rewritten-save.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    setExported(true);
  };

  const handleImportFile = async (file: File | null) => {
    setImportError(null);
    setPendingImport(null);
    if (!file) return;
    try {
      const parsed = parseSaveBackup(await file.text());
      if (!parsed.ok) {
        setImportError(parsed.error);
        return;
      }
      setPendingImport({ backup: parsed.backup, sourceName: file.name });
    } catch {
      setImportError('Could not read that file.');
    }
  };

  const confirmImport = () => {
    if (!pendingImport) return;
    restoreSaveBackup(pendingImport.backup);
    window.location.reload();
  };

  const importDate = pendingImport?.backup.exportedAt
    ? new Date(pendingImport.backup.exportedAt)
    : null;
  const importDateLabel =
    importDate && !Number.isNaN(importDate.getTime()) ? importDate.toLocaleString() : 'an earlier session';

  return (
    <ModalShell labelledBy="settings-title" onClose={onClose} className="settings-card app-modal-card">
      <header className="app-modal-head">
        <span className="app-modal-icon" aria-hidden="true">
          <Settings size={18} />
        </span>
        <div>
          <span className="eyebrow">Preferences</span>
          <h2 id="settings-title">Settings</h2>
        </div>
        <button type="button" className="modal-x" onClick={onClose} aria-label="Close settings">
          <X size={16} />
        </button>
      </header>

      <div className="app-modal-body">
        <section className="settings-group" aria-labelledby="settings-audio-title">
          <h3 id="settings-audio-title">Audio</h3>
          <div className="settings-row">
            <span className="settings-row-icon" aria-hidden="true">
              {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </span>
            <div className="settings-row-text">
              <strong id="settings-sound-label">Sound effects</strong>
              <span>Procedural harvest, drone and fanfare sounds — no downloads, works offline.</span>
            </div>
            <Switch
              checked={!muted}
              onChange={toggleSound}
              labelledBy="settings-sound-label"
              className="settings-sound-toggle"
            />
          </div>
        </section>

        <section className="settings-group" aria-labelledby="settings-replay-title">
          <h3 id="settings-replay-title">Replay</h3>
          <div className="settings-row">
            <span className="settings-row-icon" aria-hidden="true">
              <Gauge size={17} />
            </span>
            <div className="settings-row-text">
              <strong id="settings-speed-label">Default replay speed</strong>
              <span>How fast shifts play back when the app starts.</span>
            </div>
            <div className="settings-seg" role="group" aria-labelledby="settings-speed-label">
              {SPEED_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`settings-seg-btn settings-speed-option ${settings.defaultSpeed === option ? 'is-active' : ''}`}
                  data-speed={option}
                  aria-pressed={settings.defaultSpeed === option}
                  onClick={() => update({ defaultSpeed: option })}
                >
                  {option}×
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="settings-group" aria-labelledby="settings-display-title">
          <h3 id="settings-display-title">Display &amp; accessibility</h3>
          <div className="settings-row">
            <span className="settings-row-icon" aria-hidden="true">
              <Accessibility size={17} />
            </span>
            <div className="settings-row-text">
              <strong id="settings-motion-label">Reduce motion</strong>
              <span>Turn off overlay entrances, toasts and other interface animations.</span>
            </div>
            <Switch
              checked={settings.reduceMotion}
              onChange={(next) => update({ reduceMotion: next })}
              labelledBy="settings-motion-label"
              className="settings-motion-toggle"
            />
          </div>
          <div className="settings-row">
            <span className="settings-row-icon" aria-hidden="true">
              <Type size={17} />
            </span>
            <div className="settings-row-text">
              <strong id="settings-font-label">Editor text size</strong>
              <span>Code text size in the farm editor, Rust Trail and Harvest Trials.</span>
            </div>
            <div className="settings-seg" role="group" aria-labelledby="settings-font-label">
              {EDITOR_FONT_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={`settings-seg-btn settings-font-option ${settings.editorFont === option.id ? 'is-active' : ''}`}
                  data-font={option.id}
                  aria-pressed={settings.editorFont === option.id}
                  onClick={() => update({ editorFont: option.id })}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="settings-group" aria-labelledby="settings-backup-title">
          <h3 id="settings-backup-title">Save backup</h3>
          <div className="settings-backup">
            <p>
              Export your farm, Rust Trail Academy, Harvest Trials, settings and trophies into one JSON file — or
              restore a backup on another computer. Everything stays on this device.
            </p>
            <div className="settings-backup-actions">
              <button type="button" className="ghost-btn settings-export-btn" onClick={handleExport}>
                <Download size={14} /> Export save file
              </button>
              <button
                type="button"
                className="ghost-btn settings-import-btn"
                onClick={() => {
                  setImportError(null);
                  fileRef.current?.click();
                }}
              >
                <Upload size={14} /> Import save file
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                className="settings-import-file sr-only"
                aria-label="Choose a backup file"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  void handleImportFile(file);
                  e.target.value = '';
                }}
              />
            </div>
            {exported && (
              <p className="settings-note is-ok" role="status">
                <Check size={13} /> Backup prepared — saved as <code>farmer-rewritten-save.json</code>.
              </p>
            )}
            {importError && (
              <p className="settings-note is-error" role="alert">
                <TriangleAlert size={13} /> {importError}
              </p>
            )}
            {pendingImport && (
              <div className="settings-import-confirm" role="status">
                <p>
                  <WarningIcon size={14} /> Restore <strong>{pendingImport.sourceName}</strong> from {importDateLabel}?
                  This replaces the farm, Academy, Trials and settings stored in this browser, then reloads the app.
                </p>
                <div className="settings-import-confirm-actions">
                  <button type="button" className="primary-btn settings-import-confirm-btn" onClick={confirmImport}>
                    Restore &amp; reload
                  </button>
                  <button
                    type="button"
                    className="ghost-btn settings-import-cancel-btn"
                    onClick={() => setPendingImport(null)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      <footer className="app-modal-foot">
        <button
          type="button"
          className="ghost-btn settings-reset-btn"
          onClick={() => {
            onChange({ ...DEFAULT_SETTINGS });
            setExported(false);
          }}
        >
          <RotateCcw size={13} /> Restore defaults
        </button>
        <button type="button" className="primary-btn" onClick={onClose} data-autofocus>
          Done
        </button>
      </footer>
    </ModalShell>
  );
}
