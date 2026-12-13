import { useState } from 'react';
import type { GameSystem_Serialize } from '../../bindings';
import {
  newUid,
  toDraft,
  toDraftConditions,
  toDraftGroups,
  toDraftRarities,
  toField,
} from './draftSystem';
import type { NewDraftGroup } from './GroupsEditor';
import type { Meta } from './SystemMetaFields';
import type { DraftKeyedRow, DraftField } from './validation';

const snapshot = (
  m: Meta,
  f: DraftField[],
  g: NewDraftGroup[],
  c: DraftKeyedRow[],
  r: DraftKeyedRow[],
) =>
  JSON.stringify([
    m,
    g.map(({ id, label }) => [id, label]),
    f.map(toField),
    c.map(({ key, label, color }) => [key, label, color]),
    r.map(({ key, label, color }) => [key, label, color]),
  ]);

/** The editable copy of a system: its parts, and whether they differ from the last save. */
export function useSystemDraft(system: GameSystem_Serialize) {
  const [meta, setMeta] = useState<Meta>({
    name: system.name,
    version: system.version,
    author: system.author,
    license: system.license,
  });
  const [fields, setFields] = useState(() => toDraft(system));
  const [groups, setGroups] = useState(() => toDraftGroups(system));
  const [conditions, setConditions] = useState(() => toDraftConditions(system));
  const [rarities, setRarities] = useState(() => toDraftRarities(system));
  const [saved, setSaved] = useState(() => snapshot(meta, fields, groups, conditions, rarities));

  const addField = () =>
    setFields([
      ...fields,
      { uid: newUid(), key: '', keyTouched: false, label: '', type: 'number', role: '', group: '' },
    ]);

  // Fields of a removed group fall back to no group.
  const removeGroup = (removed: NewDraftGroup) => {
    setGroups(groups.filter((g) => g.uid !== removed.uid));
    setFields(fields.map((f) => (f.group === removed.id ? { ...f, group: '' } : f)));
  };

  return {
    meta,
    setMetaField: (changes: Partial<Meta>) => setMeta((m) => ({ ...m, ...changes })),
    fields,
    setFields,
    groups,
    setGroups,
    conditions,
    setConditions,
    rarities,
    setRarities,
    dirty: snapshot(meta, fields, groups, conditions, rarities) !== saved,
    markSaved: () => setSaved(snapshot(meta, fields, groups, conditions, rarities)),
    addField,
    removeGroup,
  };
}
