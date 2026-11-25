import { Trans, useLingui } from '@lingui/react/macro';
import { useNavigate } from '@tanstack/react-router';
import { documentDir, join } from '@tauri-apps/api/path';
import { BookPlus, ChevronDown, FolderSearch, Sparkles } from 'lucide-react';
import { useEffect, useState, type SubmitEvent } from 'react';
import { useCampaignChanging, useCreateCampaign, useSystems } from '../campaign/api';
import { ErrorAlert } from '../../components/ErrorAlert';
import { pickFolder } from './pickFolder';
import { field, goldButton, hint, label, panel, panelTitle } from '../../components/styles';

export function NewCampaignPanel() {
  const { t } = useLingui();
  const navigate = useNavigate();
  const systems = useSystems();
  const create = useCreateCampaign();
  const changing = useCampaignChanging();
  const [name, setName] = useState('');
  const [systemChoice, setSystemChoice] = useState('');
  const [location, setLocation] = useState('');

  useEffect(() => {
    void documentDir()
      .then((dir) => join(dir, 'Taleward'))
      .then(setLocation);
  }, []);

  // Until the GM picks one, the first built-in (Generic) is selected.
  const systemId = systemChoice || systems.data?.[0]?.id || '';
  const trimmedName = name.trim();

  async function chooseLocation() {
    const dir = await pickFolder(t`Choose a folder`);
    if (dir) setLocation(dir);
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    create.mutate(
      { parentDir: location, name: trimmedName, systemId },
      { onSuccess: () => navigate({ to: '/campaign' }) },
    );
  }

  return (
    <section className={`${panel} border-gold/45`} aria-labelledby="new-title">
      <form className="contents" onSubmit={submit}>
        <h2 id="new-title" className={panelTitle}>
          <BookPlus aria-hidden="true" size={20} />
          <Trans>New campaign</Trans>
        </h2>
        <div className="grid gap-1">
          <label htmlFor="name" className={label}>
            <Trans>Campaign name</Trans>
          </label>
          <div className={field}>
            <input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-w-0 flex-1 bg-transparent py-2 outline-none"
            />
          </div>
        </div>
        <div className="grid gap-1">
          <label htmlFor="system" className={label}>
            <Trans>Game system</Trans>
          </label>
          <div className={field}>
            <select
              id="system"
              value={systemId}
              onChange={(e) => setSystemChoice(e.target.value)}
              className="min-w-0 flex-1 cursor-pointer appearance-none bg-transparent py-2 outline-none"
            >
              {systems.data?.map((s) => (
                <option key={s.id} value={s.id} className="bg-surface-modal text-text">
                  {s.name}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              size={16}
              className="pointer-events-none text-text-muted"
            />
          </div>
          <p className={hint}>
            <Trans>Sets the NPC stat fields.</Trans>
          </p>
        </div>
        <div className="grid gap-1">
          <span id="where-label" className={label}>
            <Trans>Location</Trans>
          </span>
          <div className={field}>
            <span
              aria-labelledby="where-label"
              className="min-w-0 flex-1 py-2 font-num text-sm break-words text-text-secondary"
            >
              {location}
            </span>
            <button
              type="button"
              aria-label={t`Choose a folder`}
              onClick={chooseLocation}
              className="inline-grid size-8 place-items-center rounded-sm text-text-secondary hover:bg-active-bg hover:text-gold-light"
            >
              <FolderSearch aria-hidden="true" size={16} />
            </button>
          </div>
          <p className={hint}>
            <Trans>
              Creates a folder with the campaign name here, holding the campaign file and an assets
              folder.
            </Trans>
          </p>
        </div>
        <ErrorAlert error={create.error} />
        <div className="mt-auto flex flex-wrap gap-2">
          <button
            type="submit"
            className={goldButton}
            disabled={!trimmedName || !systemId || !location || changing}
          >
            <Sparkles aria-hidden="true" size={16} />
            <Trans>Create campaign</Trans>
          </button>
        </div>
      </form>
    </section>
  );
}
