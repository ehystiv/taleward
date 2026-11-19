import { useLingui } from '@lingui/react/macro';
import { sectionOfType } from '../../app/sections';
import { SectionPage } from '../../components/section/SectionPage';
import type { TableColumn } from '../../components/section/types';
import { formatRelative } from '../entities/formatRelative';
import { RuleSheet } from './RuleSheet';

const section = sectionOfType('rule');

export function RulesPage() {
  const { t, i18n } = useLingui();
  if (!section) return null;
  const columns: TableColumn[] = [
    { id: 'folder', header: t`Folder`, render: (_rule, { folderPath }) => folderPath ?? '—' },
    {
      id: 'updated',
      header: t`Updated`,
      render: (rule) => formatRelative(rule.updatedAt, i18n.locale),
    },
  ];
  return (
    <SectionPage
      type="rule"
      title={i18n._(section.label)}
      singular={t`rule`}
      color={section.color}
      Icon={section.icon}
      emptyText={i18n._(section.empty)}
      renderCardMeta={(rule) => <span className="line-clamp-1">{rule.excerpt}</span>}
      columns={columns}
      renderSheet={(rule) => <RuleSheet rule={rule} />}
      newData={{ type: 'rule' }}
    />
  );
}
