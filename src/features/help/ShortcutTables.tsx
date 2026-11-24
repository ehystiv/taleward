import { useLingui } from '@lingui/react/macro';
import { Fragment } from 'react';
import { globalShortcuts, keyName, mapShortcuts, type ShortcutRow } from './shortcuts';

function Keys({ combos }: { combos: string[][] }) {
  return combos.map((combo, index) => (
    <Fragment key={combo.join('+')}>
      {index > 0 && ' · '}
      {combo.map((key) =>
        key === '…' ? (
          <span key={key}> … </span>
        ) : (
          <kbd
            key={key}
            className="mx-0.5 rounded-sm border border-border-subtle bg-surface-inset px-1.5 py-px font-num text-xs text-text"
          >
            {keyName(key)}
          </kbd>
        ),
      )}
    </Fragment>
  ));
}

function Table({ caption, rows }: { caption: string; rows: ShortcutRow[] }) {
  const { i18n } = useLingui();
  return (
    <table className="w-full text-sm">
      <caption className="pb-1 text-left font-display text-xs tracking-[0.08em] text-text-muted [font-variant:small-caps]">
        {caption}
      </caption>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label.id} className="border-t border-border-faint">
            <td className="py-1.5 pr-3">{i18n._(row.label)}</td>
            <td className="py-1.5 text-right">
              <Keys combos={row.keys} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The two key tables of the Shortcuts topic. */
export function ShortcutTables() {
  const { t } = useLingui();
  return (
    <>
      <Table caption={t`Everywhere`} rows={globalShortcuts} />
      <Table caption={t`On a map`} rows={mapShortcuts} />
    </>
  );
}
