import { Trans, useLingui } from '@lingui/react/macro';
import { useNavigate } from '@tanstack/react-router';
import { X } from 'lucide-react';
import { iconButton } from '../../components/styles';
import { useCampaignChanging, useOpenCampaign } from '../campaign/api';
import { useRecentCampaigns, useRemoveRecentCampaign } from '../campaign/recent';
import { OpenError } from './OpenError';

/** The campaigns opened before, most recent first; hidden while there are none. */
export function RecentCampaigns() {
  const { t, i18n } = useLingui();
  const navigate = useNavigate();
  const recent = useRecentCampaigns().data ?? [];
  const openCampaign = useOpenCampaign();
  const remove = useRemoveRecentCampaign();
  const changing = useCampaignChanging();
  if (recent.length === 0) return null;

  const when = new Intl.DateTimeFormat(i18n.locale, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <section aria-labelledby="recent-title" className="grid gap-2">
      <h2 id="recent-title" className="text-lg">
        <Trans>Recent campaigns</Trans>
      </h2>
      <ul className="grid gap-1">
        {recent.map((campaign) => (
          <li
            key={campaign.path}
            className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 rounded-sm border border-border-faint px-3 py-2 max-[680px]:grid-cols-[minmax(0,1fr)_auto]"
          >
            <button
              type="button"
              disabled={!campaign.exists || changing}
              onClick={() =>
                openCampaign.mutate(campaign.path, {
                  onSuccess: () => navigate({ to: '/campaign' }),
                })
              }
              className="grid min-w-0 text-left enabled:hover:text-gold-light disabled:cursor-not-allowed"
            >
              <span
                className={`font-display font-semibold ${campaign.exists ? 'text-text' : 'text-text-secondary'}`}
              >
                {campaign.name}
              </span>
              <span className="truncate font-num text-xs text-text-muted">{campaign.path}</span>
            </button>
            {campaign.exists ? (
              <span className="font-num text-xs text-text-muted max-[680px]:hidden">
                {when.format(new Date(campaign.openedAt))}
              </span>
            ) : (
              <span className="text-xs text-danger">{t`Not found`}</span>
            )}
            <button
              type="button"
              className={iconButton}
              aria-label={t`Remove ${campaign.name} from the list`}
              onClick={() => remove.mutate(campaign.path)}
            >
              <X aria-hidden="true" size={16} />
            </button>
          </li>
        ))}
      </ul>
      <OpenError error={openCampaign.error} dir={openCampaign.variables} />
    </section>
  );
}
