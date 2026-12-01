import { Trans, useLingui } from '@lingui/react/macro';
import { useFlusher } from '../entities/autosave';
import { Link, useBlocker, useParams } from '@tanstack/react-router';
import { ChevronLeft, Info } from 'lucide-react';
import { useState } from 'react';
import type { GameSystem_Serialize } from '../../bindings';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ErrorAlert } from '../../components/ErrorAlert';
import { toast } from '../../components/toast-store';
import { hint, panel } from '../../components/styles';
import { newUid, toDraft, toField } from './draftSystem';
import { useSaveSystem, useSystem } from './api';
import { ConditionsEditor, newCondition } from './ConditionsEditor';
import { EditorActions } from './EditorActions';
import { FieldsTable } from './FieldsTable';
import { GroupsEditor, newGroup, type NewDraftGroup } from './GroupsEditor';
import { OriginChip } from './SystemChips';
import { SystemMetaFields, type Meta } from './SystemMetaFields';
import { SystemPreview } from './SystemPreview';
import { useExportFlow } from './useExportFlow';
import {
  validateConditions,
  validateFields,
  validateGroups,
  type DraftCondition,
  type DraftField,
} from './validation';

const toDraftGroups = (system: GameSystem_Serialize): NewDraftGroup[] =>
  system.groups.map((g) => newGroup(g));

const toDraftConditions = (system: GameSystem_Serialize): DraftCondition[] =>
  system.conditions.map((c) => newCondition(c));

export function SystemEditorPage() {
  const { systemId } = useParams({ from: '/campaign/settings/systems/$systemId' });
  const { data: system, error } = useSystem(systemId);
  if (error) return <ErrorAlert error={error} />;
  return system ? <SystemEditor key={system.id} system={system} /> : null;
}

function SystemEditor({ system }: { system: GameSystem_Serialize }) {
  const { t } = useLingui();
  const save = useSaveSystem();
  const { exportSystem, error: exportError } = useExportFlow();
  const [meta, setMeta] = useState<Meta>({
    name: system.name,
    version: system.version,
    author: system.author,
    license: system.license,
  });
  const [fields, setFields] = useState(() => toDraft(system));
  const [groups, setGroups] = useState(() => toDraftGroups(system));
  const [conditions, setConditions] = useState(() => toDraftConditions(system));
  const snapshot = (m: Meta, f: DraftField[], g: NewDraftGroup[], c: DraftCondition[]) =>
    JSON.stringify([
      m,
      g.map(({ id, label }) => [id, label]),
      f.map(toField),
      c.map(({ key, label, color }) => [key, label, color]),
    ]);
  const [saved, setSaved] = useState(() => snapshot(meta, fields, groups, conditions));
  const dirty = snapshot(meta, fields, groups, conditions) !== saved;
  const groupProblems = validateGroups(groups);
  const validation = validateFields(fields, groups);
  const conditionProblems = validateConditions(conditions);
  const problemCount = validation.fields.size + groupProblems.size + conditionProblems.size;
  const blocked = validation.blocked || groupProblems.size > 0 || conditionProblems.size > 0;

  useFlusher(() => !dirty);
  const blocker = useBlocker({
    shouldBlockFn: () => dirty,
    enableBeforeUnload: () => dirty,
    withResolver: true,
  });

  const setMetaField = (changes: Partial<Meta>) => setMeta((m) => ({ ...m, ...changes }));

  function submit() {
    if (blocked) return;
    save.mutate(
      {
        ...system,
        ...meta,
        formatVersion: 3,
        groups: groups.map(({ id, label }) => ({ id, label: label.trim() })),
        fields: fields.map(toField),
        conditions: conditions.map(({ key, label, color }) => ({ key, label, color })),
      },
      {
        onSuccess: () => {
          setSaved(snapshot(meta, fields, groups, conditions));
          toast.info(t`Saved ${meta.name}`);
        },
      },
    );
  }

  const groupFieldNames = new Map<string, string[]>();
  for (const f of fields) {
    groupFieldNames.set(f.group, [...(groupFieldNames.get(f.group) ?? []), f.label || f.key]);
  }

  function removeGroup(removed: NewDraftGroup) {
    setGroups(groups.filter((g) => g.uid !== removed.uid));
    setFields(fields.map((f) => (f.group === removed.id ? { ...f, group: '' } : f)));
  }

  const addField = () =>
    setFields([
      ...fields,
      { uid: newUid(), key: '', label: '', type: 'number', role: '', group: '' },
    ]);

  return (
    <div className="@container">
      <div className="grid gap-4 @[1100px]:grid-cols-[minmax(0,1fr)_400px]">
        <section
          className={`${panel} order-3 @[1100px]:order-none @[1100px]:col-start-1 @[1100px]:row-start-1`}
          aria-labelledby="editor-title"
        >
          <Link
            to="/campaign/settings/systems"
            className="inline-flex items-center gap-1 self-start text-sm text-text-secondary hover:text-gold-light"
          >
            <ChevronLeft aria-hidden="true" size={14} />
            <Trans>Back to game systems</Trans>
          </Link>
          <header className="flex flex-wrap items-center gap-3">
            <h1 id="editor-title" className="text-lg">
              <Trans>System editor · {system.name}</Trans>
            </h1>
            <OriginChip origin="library" />
          </header>
          <SystemMetaFields meta={meta} onChange={setMetaField} />
          <p className={`${hint} flex items-start gap-2`}>
            <Info aria-hidden="true" size={14} className="mt-1 shrink-0" />
            <span>
              <Trans>
                Each role (HP, Initiative) can be used by one field only. Fields without a role
                appear in their group on the NPC sheet.
              </Trans>
            </span>
          </p>
          <GroupsEditor
            groups={groups}
            fieldNames={groupFieldNames}
            problems={groupProblems}
            onChange={setGroups}
            onRemove={removeGroup}
          />
          <FieldsTable
            fields={fields}
            groups={groups}
            validation={validation}
            onChange={setFields}
          />
          {validation.noFields && (
            <p role="alert" className="text-sm text-danger">
              <Trans>A system needs at least one field.</Trans>
            </p>
          )}
          <ConditionsEditor
            conditions={conditions}
            problems={conditionProblems}
            onChange={setConditions}
          />
          <ErrorAlert error={save.error ?? exportError} />
          <EditorActions
            fieldCount={fields.length}
            conditionCount={conditions.length}
            problemCount={problemCount}
            saveDisabled={blocked || save.isPending}
            onAddField={addField}
            onSave={submit}
            onExport={() => exportSystem(system)}
          />
          {blocker.status === 'blocked' && (
            <ConfirmDialog
              title={t`Discard unsaved changes?`}
              description={t`Your edits to this system have not been saved.`}
              confirmLabel={t`Discard`}
              onConfirm={blocker.proceed}
              onCancel={blocker.reset}
            />
          )}
        </section>
        <SystemPreview
          fields={fields}
          groups={groups}
          invalid={new Set(validation.fields.keys())}
        />
      </div>
    </div>
  );
}
