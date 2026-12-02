import { Trans, useLingui } from '@lingui/react/macro';
import { useFlusher } from '../entities/autosave';
import { Link, useBlocker, useParams } from '@tanstack/react-router';
import { ChevronLeft, Info } from 'lucide-react';
import type { GameSystem_Serialize } from '../../bindings';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ErrorAlert } from '../../components/ErrorAlert';
import { toast } from '../../components/toast-store';
import { hint, panel } from '../../components/styles';
import { toField } from './draftSystem';
import { useSaveSystem, useSystem } from './api';
import { ConditionsEditor } from './ConditionsEditor';
import { RaritiesEditor } from './RaritiesEditor';
import { EditorActions } from './EditorActions';
import { FieldsTable } from './FieldsTable';
import { GroupsEditor } from './GroupsEditor';
import { OriginChip } from './SystemChips';
import { SystemMetaFields } from './SystemMetaFields';
import { SystemPreview } from './SystemPreview';
import { useDraftFormulas } from './useDraftFormulas';
import { useExportFlow } from './useExportFlow';
import { useSystemDraft } from './useSystemDraft';
import { validateFields, validateGroups, validateKeyedRows } from './validation';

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
  const {
    meta,
    setMetaField,
    fields,
    setFields,
    groups,
    setGroups,
    conditions,
    setConditions,
    rarities,
    setRarities,
    dirty,
    markSaved,
    addField,
    removeGroup,
  } = useSystemDraft(system);
  const groupProblems = validateGroups(groups);
  const validation = validateFields(fields, groups);
  const conditionProblems = validateKeyedRows(conditions);
  const rarityProblems = validateKeyedRows(rarities);
  const formulas = useDraftFormulas(fields, validation.fields);
  const problemCount =
    validation.fields.size +
    formulas.problems.size +
    groupProblems.size +
    conditionProblems.size +
    rarityProblems.size;
  const blocked = validation.blocked || formulas.pending || problemCount > 0;

  useFlusher(() => !dirty);
  const blocker = useBlocker({
    shouldBlockFn: () => dirty,
    enableBeforeUnload: () => dirty,
    withResolver: true,
  });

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
        rarities: rarities.map(({ key, label, color }) => ({ key, label, color })),
      },
      {
        onSuccess: () => {
          markSaved();
          toast.info(t`Saved ${meta.name}`);
        },
      },
    );
  }

  const groupFieldNames = new Map<string, string[]>();
  for (const f of fields) {
    groupFieldNames.set(f.group, [...(groupFieldNames.get(f.group) ?? []), f.label || f.key]);
  }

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
            formulaProblems={formulas.problems}
            checking={formulas.pending}
            onChange={setFields}
          />
          {validation.noFields && (
            <p role="alert" className="text-sm text-danger">
              <Trans>A system needs at least one field.</Trans>
            </p>
          )}
          {formulas.failed && (
            <p role="alert" className="text-sm text-danger">
              <Trans>Formulas could not be checked.</Trans>
            </p>
          )}
          <ConditionsEditor
            conditions={conditions}
            problems={conditionProblems}
            onChange={setConditions}
          />
          <RaritiesEditor rarities={rarities} problems={rarityProblems} onChange={setRarities} />
          <ErrorAlert error={save.error ?? exportError} />
          <EditorActions
            fieldCount={fields.length}
            conditionCount={conditions.length}
            problemCount={problemCount}
            checking={formulas.pending}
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
          invalid={new Set([...validation.fields.keys(), ...formulas.problems.keys()])}
          computed={formulas.computed}
          checking={formulas.pending}
        />
      </div>
    </div>
  );
}
