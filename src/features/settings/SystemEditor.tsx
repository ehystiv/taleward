import { Trans, useLingui } from '@lingui/react/macro';
import { useFlusher } from '../entities/autosave';
import { Link, useBlocker, useParams } from '@tanstack/react-router';
import { ChevronLeft, Download, Info, Plus, Save } from 'lucide-react';
import { useState } from 'react';
import type { GameSystem_Serialize, StatField_Deserialize, StatValue } from '../../bindings';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ErrorAlert } from '../../components/ErrorAlert';
import { toast } from '../../components/toast-store';
import { ghostButton, goldButton, hint, label, panel, textInput } from '../../components/styles';
import { useSaveSystem, useSystem } from './api';
import { ConditionsEditor, newCondition } from './ConditionsEditor';
import { FieldsTable } from './FieldsTable';
import { GroupsEditor, newGroup, type NewDraftGroup } from './GroupsEditor';
import { OriginChip } from './SystemChips';
import { useExportFlow } from './useExportFlow';
import {
  validateConditions,
  validateFields,
  validateGroups,
  type DraftCondition,
  type DraftField,
} from './validation';

const LICENSES = ['CC-BY-4.0', 'CC-BY-SA-4.0', 'CC0-1.0', 'MIT', 'OGL-1.0a'];
const OTHER = 'other';

let nextUid = 0;
const newUid = () => `field-${++nextUid}`;

const toDraft = (system: GameSystem_Serialize): DraftField[] =>
  system.fields.map((f) => ({
    uid: newUid(),
    key: f.key,
    label: f.label,
    type: f.type,
    role: f.role ?? '',
    group: f.group ?? '',
    default: f.default === undefined ? '' : String(f.default),
    min: f.min === undefined ? '' : String(f.min),
    max: f.max === undefined ? '' : String(f.max),
    help: f.help ?? '',
  }));

const toDraftGroups = (system: GameSystem_Serialize): NewDraftGroup[] =>
  system.groups.map((g) => newGroup(g));

/** The validated draft text as the typed default of its field. */
function toDefault({ type, default: raw = '' }: DraftField): StatValue | undefined {
  const text = type === 'text' || type === 'dice' ? raw.trim() : raw;
  if (!text) return undefined;
  if (type === 'number' || type === 'modifier') return Number(text);
  return type === 'bool' ? text === 'true' : text;
}

const toField = (f: DraftField): StatField_Deserialize => ({
  key: f.key,
  label: f.label,
  type: f.type,
  role: f.role || null,
  group: f.group || null,
  default: toDefault(f),
  min: f.min ? Number(f.min) : undefined,
  max: f.max ? Number(f.max) : undefined,
  help: f.help?.trim() || undefined,
});

const toDraftConditions = (system: GameSystem_Serialize): DraftCondition[] =>
  system.conditions.map((c) => newCondition(c));

export function SystemEditorPage() {
  const { systemId } = useParams({ from: '/campaign/settings/systems/$systemId' });
  const { data: system, error } = useSystem(systemId);
  if (error) return <ErrorAlert error={error} />;
  return system ? <SystemEditor key={system.id} system={system} /> : null;
}

interface Meta {
  name: string;
  version: string;
  author: string;
  license: string;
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
  const [otherLicense, setOtherLicense] = useState(!LICENSES.includes(system.license));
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

  function chooseLicense(value: string) {
    setOtherLicense(value === OTHER);
    if (value !== OTHER) setMetaField({ license: value });
    else if (LICENSES.includes(meta.license)) setMetaField({ license: '' });
  }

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
    <section className={panel} aria-labelledby="editor-title">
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
      <div className="grid grid-cols-[repeat(auto-fit,minmax(10.5rem,1fr))] gap-3">
        <Labelled id="system-name" text={t`Name`}>
          <input
            id="system-name"
            className={textInput}
            value={meta.name}
            onChange={(e) => setMetaField({ name: e.target.value })}
          />
        </Labelled>
        <Labelled id="system-version" text={t`Version`}>
          <input
            id="system-version"
            className={`${textInput} font-num`}
            value={meta.version}
            onChange={(e) => setMetaField({ version: e.target.value })}
          />
        </Labelled>
        <Labelled id="system-author" text={t`Author`}>
          <input
            id="system-author"
            className={textInput}
            value={meta.author}
            onChange={(e) => setMetaField({ author: e.target.value })}
          />
        </Labelled>
        <Labelled id="system-license" text={t`License`}>
          <select
            id="system-license"
            className={textInput}
            value={otherLicense ? OTHER : meta.license}
            onChange={(e) => chooseLicense(e.target.value)}
          >
            {LICENSES.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
            <option value={OTHER}>{t`Other…`}</option>
          </select>
          {otherLicense && (
            <input
              aria-label={t`License identifier`}
              className={textInput}
              value={meta.license}
              onChange={(e) => setMetaField({ license: e.target.value })}
            />
          )}
        </Labelled>
      </div>
      <p className={`${hint} flex items-start gap-2`}>
        <Info aria-hidden="true" size={14} className="mt-1 shrink-0" />
        <span>
          <Trans>
            Each role (HP, Initiative) can be used by one field only. Fields without a role appear
            in their group on the NPC sheet.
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
      <FieldsTable fields={fields} groups={groups} validation={validation} onChange={setFields} />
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
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={ghostButton} onClick={addField}>
          <Plus aria-hidden="true" size={15} />
          <Trans>Add field</Trans>
        </button>
        <span className={hint}>
          <Trans>{fields.length} fields</Trans>
          {' · '}
          <Trans>{conditions.length} conditions</Trans>
          {problemCount > 0 && (
            <>
              {' · '}
              <Trans>{problemCount} to fix before saving</Trans>
            </>
          )}
        </span>
        <button
          type="button"
          className={`${goldButton} ml-auto`}
          disabled={blocked || save.isPending}
          onClick={submit}
        >
          <Save aria-hidden="true" size={15} />
          <Trans>Save</Trans>
        </button>
        <button type="button" className={ghostButton} onClick={() => exportSystem(system)}>
          <Download aria-hidden="true" size={15} />
          <Trans>Export</Trans>
        </button>
      </div>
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
  );
}

function Labelled({ id, text, children }: { id: string; text: string; children: React.ReactNode }) {
  return (
    <div className="grid content-start gap-1">
      <label htmlFor={id} className={label}>
        {text}
      </label>
      {children}
    </div>
  );
}
