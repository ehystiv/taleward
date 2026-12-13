import { plural } from '@lingui/core/macro';
import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { ArrowDown, ArrowUp, CircleAlert, FolderOpen, Plus, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ghostButton, hint, iconButton } from '../../components/styles';
import { CollapsibleSection } from './CollapsibleSection';
import type { DraftGroup, GroupProblem } from './validation';

const input =
  'w-full min-w-0 rounded-sm border border-border-subtle bg-surface-inset px-2 py-1.5 text-sm text-text focus:border-gold focus:ring-1 focus:ring-gold focus:outline-none aria-invalid:border-danger';

/** A group being added: its id follows the label until the input loses focus. */
export interface NewDraftGroup extends DraftGroup {
  isNew?: boolean;
}

let nextUid = 0;
export const newGroup = (changes: Partial<NewDraftGroup> = {}): NewDraftGroup => ({
  uid: `group-${++nextUid}`,
  id: '',
  label: '',
  ...changes,
});

/** Lowercase slug with "-" between runs of other characters, unique among `taken`. */
function groupId(label: string, taken: string[]) {
  const base =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'group';
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
}

interface GroupsEditorProps {
  groups: NewDraftGroup[];
  /** Names of the fields in each group, by group id. */
  fieldNames: Map<string, string[]>;
  problems: Map<string, GroupProblem>;
  onChange: (groups: NewDraftGroup[]) => void;
  /** The parent also leaves the group's fields ungrouped. */
  onRemove: (group: NewDraftGroup) => void;
}

/** The ordered groups that fields can belong to. */
export function GroupsEditor({
  groups,
  fieldNames,
  problems,
  onChange,
  onRemove,
}: GroupsEditorProps) {
  const { t, i18n } = useLingui();
  const unnamed = t`new group`;
  const addRef = useRef<HTMLButtonElement>(null);
  const [removing, setRemoving] = useState<NewDraftGroup>();
  const patch = (uid: string, changes: Partial<NewDraftGroup>) =>
    onChange(groups.map((g) => (g.uid === uid ? { ...g, ...changes } : g)));
  const rename = (g: NewDraftGroup, label: string) =>
    patch(
      g.uid,
      g.isNew
        ? {
            label,
            id: label.trim()
              ? groupId(
                  label,
                  groups.filter((x) => x.uid !== g.uid).map((x) => x.id),
                )
              : '',
          }
        : { label },
    );
  const move = (index: number, to: number) => {
    const next = groups.filter((_, i) => i !== index);
    next.splice(to, 0, groups[index]!);
    onChange(next);
  };
  // A group without an id has no fields yet, so it never asks.
  const namesIn = (g: NewDraftGroup) => (g.id ? (fieldNames.get(g.id) ?? []) : []);
  const remove = (g: NewDraftGroup) => {
    onRemove(g);
    // The removed row held focus; hand it to the next sensible stop.
    addRef.current?.focus();
  };
  const usedBy = (names: string[]) => {
    const list = new Intl.ListFormat(i18n.locale, { type: 'conjunction' }).format(names);
    return plural(names.length, {
      one: `# field uses this group: ${list}. It is kept and shows ungrouped.`,
      other: `# fields use this group: ${list}. They are kept and show ungrouped.`,
    });
  };
  const askRemove = (g: NewDraftGroup) => (namesIn(g).length ? setRemoving(g) : remove(g));

  return (
    <CollapsibleSection id="groups" title={<Trans>Groups</Trans>} hasProblems={problems.size > 0}>
      <p className={hint}>
        <Trans>
          Groups set the sections of the NPC form and sheet. Fields without a group come last.
        </Trans>
      </p>
      {groups.length === 0 ? (
        <p className="flex items-center gap-3 rounded-sm border border-dashed border-border-subtle bg-surface-inset p-4 italic text-text-secondary">
          <FolderOpen aria-hidden="true" size={20} className="shrink-0 text-text-muted" />
          <Trans>No groups — fields show ungrouped.</Trans>
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {groups.map((g, i) => {
            const name = g.label || unnamed;
            const problem = problems.get(g.uid);
            const count = namesIn(g).length;
            const errorId = `error-${g.uid}`;
            return (
              <li
                key={g.uid}
                className="flex flex-wrap items-start gap-3 rounded-sm border border-border-faint p-3"
              >
                <div className="flex min-w-40 flex-1 flex-col gap-1">
                  <input
                    aria-label={t`Group label`}
                    className={input}
                    value={g.label}
                    aria-invalid={problem ? true : undefined}
                    aria-describedby={problem ? errorId : undefined}
                    onChange={(e) => rename(g, e.target.value)}
                    onBlur={() => g.isNew && g.label.trim() && patch(g.uid, { isNew: false })}
                  />
                  {problem && (
                    <p
                      id={errorId}
                      role="alert"
                      className="flex items-center gap-1 text-xs text-danger"
                    >
                      <CircleAlert aria-hidden="true" size={12} />
                      {problem === 'emptyLabel' ? (
                        <Trans>Label is required.</Trans>
                      ) : (
                        <Trans>Label already used.</Trans>
                      )}
                    </p>
                  )}
                </div>
                <span className="self-center font-num text-xs text-text-muted">
                  <Plural value={count} one="# field" other="# fields" />
                </span>
                <div className="flex items-center">
                  <button
                    type="button"
                    className={iconButton}
                    aria-label={t`Move ${name} up`}
                    disabled={i === 0}
                    onClick={() => move(i, i - 1)}
                  >
                    <ArrowUp aria-hidden="true" size={16} />
                  </button>
                  <button
                    type="button"
                    className={iconButton}
                    aria-label={t`Move ${name} down`}
                    disabled={i === groups.length - 1}
                    onClick={() => move(i, i + 1)}
                  >
                    <ArrowDown aria-hidden="true" size={16} />
                  </button>
                  <button
                    type="button"
                    className={iconButton}
                    aria-label={t`Remove group ${name}`}
                    onClick={() => askRemove(g)}
                  >
                    <X aria-hidden="true" size={16} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <button
        type="button"
        ref={addRef}
        className={`${ghostButton} self-start`}
        onClick={() => onChange([...groups, newGroup({ isNew: true })])}
      >
        <Plus aria-hidden="true" size={15} />
        <Trans>Add group</Trans>
      </button>
      {removing && (
        <ConfirmDialog
          title={t`Remove group ${removing.label || unnamed}?`}
          description={usedBy(namesIn(removing))}
          confirmLabel={t`Remove group`}
          onConfirm={() => {
            remove(removing);
            setRemoving(undefined);
          }}
          onCancel={() => setRemoving(undefined)}
        />
      )}
    </CollapsibleSection>
  );
}
