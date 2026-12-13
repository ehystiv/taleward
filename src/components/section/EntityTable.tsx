import { useLingui } from '@lingui/react/macro';
import type { EntitySummary } from '../../features/entities/types';
import { EntityActionsBar } from './EntityActionsBar';
import { FavoriteStar } from './FavoriteStar';
import type { EntityActions, TableColumn } from './types';

interface EntityTableProps {
  entities: EntitySummary[];
  columns: TableColumn[];
  actions: EntityActions;
  /** Label of the table region, e.g. "Notes table". */
  label: string;
  folderPath: (entity: EntitySummary) => string | null;
}

const align = { right: 'text-right', center: 'text-center' };

export function EntityTable({ entities, columns, actions, label, folderPath }: EntityTableProps) {
  const { t } = useLingui();
  const th =
    'px-3 py-2 font-display text-xs tracking-[0.08em] text-text-muted [font-variant:small-caps]';
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className="overflow-x-auto rounded-md border border-border-faint bg-surface"
    >
      <table className="w-full min-w-[40rem] border-collapse text-left">
        <thead>
          <tr className="border-b border-border-faint">
            <th scope="col" className={`${th} min-w-40`}>{t`Name`}</th>
            {columns.map((c) => (
              <th
                key={c.id}
                scope="col"
                title={c.headerTitle}
                className={`${th} ${c.align ? align[c.align] : ''}`}
              >
                {c.header}
              </th>
            ))}
            <th scope="col" className={`${th} text-center`}>{t`Favorite`}</th>
            <th scope="col" className={th}>
              <span className="sr-only">{t`Actions`}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {entities.map((entity) => (
            <tr key={entity.id} className="border-b border-border-faint last:border-b-0">
              <th scope="row" className="px-3 py-2 font-display font-normal">
                <button
                  type="button"
                  className="text-left hover:text-gold-light"
                  onClick={() => actions.open(entity)}
                >
                  {entity.name}
                </button>
              </th>
              {columns.map((c) => (
                <td key={c.id} className={`px-3 py-2 ${c.align ? align[c.align] : ''}`}>
                  {c.render(entity, { folderPath: folderPath(entity) })}
                </td>
              ))}
              <td className="px-3 py-2 text-center">
                <FavoriteStar
                  name={entity.name}
                  favorite={entity.favorite}
                  onToggle={() => actions.toggleFavorite(entity)}
                />
              </td>
              <td className="px-3 py-2">
                <EntityActionsBar entity={entity} actions={actions} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
