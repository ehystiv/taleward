import { useLingui } from '@lingui/react/macro';
import type { GameSystem } from '../../bindings';
import { sectionOfType } from '../../app/sections';
import { SectionPage } from '../../components/section/SectionPage';
import type { TableColumn } from '../../components/section/types';
import { formatRelative } from '../entities/formatRelative';
import type { EntitySummary } from '../entities/types';
import { useCampaignSystem } from './api';
import { NpcSheet } from './NpcSheet';
import { emptyNpcData, npcDataOf } from './npcData';
import { fieldWithRole, hasValue } from './stats';
import { useNpcForm } from './useNpcForm';
import { useStatText } from './useStatText';

const section = sectionOfType('npc');

/** Display text of the NPC's value for a role field, or null when there is none. */
function useRoleText(system: GameSystem | undefined) {
  const text = useStatText();
  return (npc: EntitySummary, role: 'hp' | 'initiative') => {
    const field = system && fieldWithRole(system, role);
    const value = field && npcDataOf(npc.data).stats[field.key];
    return field && hasValue(value) ? text(field, value) : null;
  };
}

export function NpcsPage() {
  const { t, i18n } = useLingui();
  const system = useCampaignSystem().data;
  const roleText = useRoleText(system);
  const fieldText = useStatText();
  if (!section) return null;

  const updated = (iso: string) => formatRelative(iso, i18n.locale);

  // HP and Initiative when the system has them, else its first two filled fields.
  function cardMeta(npc: EntitySummary) {
    const hp = roleText(npc, 'hp');
    const init = roleText(npc, 'initiative');
    if (hp || init)
      return [hp && t`HP ${hp}`, init && t`Initiative ${init}`].filter(Boolean).join(' · ');
    const stats = npcDataOf(npc.data).stats;
    return (system?.fields ?? [])
      .filter((f) => hasValue(stats[f.key]))
      .slice(0, 2)
      .map((f) => `${f.label} ${fieldText(f, stats[f.key]!)}`)
      .join(' · ');
  }

  const columns: TableColumn[] = [
    { id: 'hp', header: t`HP`, render: (npc) => roleText(npc, 'hp') ?? '—' },
    {
      id: 'initiative',
      header: t`Initiative`,
      render: (npc) => roleText(npc, 'initiative') ?? '—',
    },
    { id: 'folder', header: t`Folder`, render: (_npc, { folderPath }) => folderPath ?? '—' },
    { id: 'updated', header: t`Updated`, render: (npc) => updated(npc.updatedAt) },
  ];
  return (
    <SectionPage
      type="npc"
      title={i18n._(section.label)}
      singular={t`NPC`}
      color={section.color}
      Icon={section.icon}
      emptyText={i18n._(section.empty)}
      renderCardMeta={cardMeta}
      columns={columns}
      renderSheet={(npc) => <NpcSheet npc={npc} color={section.color} />}
      newData={{ type: 'npc', ...emptyNpcData }}
      useTypeForm={useNpcForm}
    />
  );
}
