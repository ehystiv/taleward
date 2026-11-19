import { useLingui } from '@lingui/react/macro';
import { sectionOfType } from '../../app/sections';
import { SectionPage } from '../../components/section/SectionPage';
import type { TableColumn } from '../../components/section/types';
import { useEntity } from '../entities/api';
import { docToText } from '../entities/doc';
import { formatRelative } from '../entities/formatRelative';
import { RuleSheet } from './RuleSheet';

const section = sectionOfType('rule');

/** Summaries carry no body, so the first line is read from the (cached) full rule. */
function FirstLine({ id }: { id: string }) {
  const body = useEntity(id).data?.body;
  return <span className="line-clamp-1">{docToText(body).split('\n', 1)[0]}</span>;
}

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
      renderCardMeta={(rule) => <FirstLine id={rule.id} />}
      columns={columns}
      renderSheet={(rule) => <RuleSheet rule={rule} />}
      newData={{ type: 'rule' }}
    />
  );
}
