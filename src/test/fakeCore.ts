import { commands } from '../bindings';
import type {
  Asset_Serialize,
  Campaign_Serialize,
  BrokenSystem,
  GameSystem_Serialize,
  Entity_Serialize,
  EntityInput_Deserialize,
  Folder_Serialize,
  Backlink_Serialize,
  Encounter_Serialize,
  Event_Serialize,
  TimelineItem_Serialize,
  RelationKind,
  Doc_Serialize,
  GuidedStep_Serialize,
  HistoryStatus,
  RecentCampaign,
  PlaceTree_Serialize,
  StatField_Deserialize,
  StatPreview,
  StatValue,
} from '../bindings';
import {
  assetBuilder,
  emptyGuidedSteps,
  noteBuilder,
  summaryOf,
  summaryOfSystem,
} from './builders';
import { campaignFixture, defaultRarities, genericSystem } from './fixtures';
import { compareGameTime } from '../features/journal/journalDate';

/** What the core's `preview_stats` command returns for the given fields and values. */
export type PreviewStats = (
  fields: StatField_Deserialize[],
  values: Record<string, StatValue>,
) => StatPreview;

export interface FakeCore {
  /** Stands in for the formula engine: tests decide the computed values and the problems. */
  previewStats: PreviewStats;
  /** Entities in sort order, trashed ones included. */
  entities: Entity_Serialize[];
  folders: Folder_Serialize[];
  /** Incoming links by target entity id. */
  backlinks: Record<string, Backlink_Serialize[]>;
  assets: Asset_Serialize[];
  /** The campaign's game system; defaults to the first built-in. */
  system: GameSystem_Serialize;
  /** Paths the next `importImages` call reports as already in the Collection. */
  knownPaths: Set<string>;
  /** NPC ids with their role, by faction id. */
  members: Record<string, { npcId: string; role: string }[]>;
  /** One entry per related pair, as the core stores it. */
  relations: { a: string; b: string; kind: RelationKind }[];
  /** Chain and sub-quest links, kept apart from `entity.links` as in the core. */
  questLinks: { from: string; to: string; kind: 'follows' | 'sub_quest_of' }[];
  /** Timeline events. */
  events: Event_Serialize[];
  /** Systems by origin. */
  builtIn: GameSystem_Serialize[];
  library: GameSystem_Serialize[];
  broken: BrokenSystem[];
  /** Encounters and battle notes by map id. */
  encounters: Record<string, Encounter_Serialize>;
  battleNotes: Record<string, string>;
  scratchpad: Doc_Serialize | null;
  /** The seven guided-path steps, in order. */
  guided: GuidedStep_Serialize[];
  /** Entity ids a transfer created, by step number (1 to 7). */
  guidedCreated: Record<number, string[]>;
  /** Place trees by place id. */
  placeTrees: Record<string, PlaceTree_Serialize>;
  /** Ids of the places a note is linked to, by note id. */
  notePlaces: Record<string, string[]>;
  /** Id of the map of a place, by place id. */
  placeMaps: Record<string, string>;
  /** The open campaign. */
  campaign: Campaign_Serialize;
  /** NPC ids carrying each item, by item id. */
  holders: Record<string, string[]>;
  /** What the undo and redo buttons may do. */
  history: HistoryStatus;
  /** The Start screen's recent campaigns. */
  recent: RecentCampaign[];
}

const error = (kind: string) => Promise.reject({ kind });

/** Routes the mocked `commands` to a small in-memory core, so UI tests exercise real flows. */
export function installFakeCore(seed: Partial<FakeCore> = {}): FakeCore {
  const core: FakeCore = {
    entities: [],
    folders: [],
    backlinks: {},
    questLinks: [],
    assets: [],
    knownPaths: new Set(),
    members: {},
    relations: [],
    events: [],
    builtIn: [genericSystem],
    library: [],
    broken: [],
    encounters: {},
    battleNotes: {},
    scratchpad: null,
    guided: emptyGuidedSteps(),
    guidedCreated: {},
    placeTrees: {},
    notePlaces: {},
    placeMaps: {},
    campaign: campaignFixture,
    holders: {},
    history: { canUndo: false, canRedo: false },
    recent: [],
    previewStats: (_fields, values) => ({ values, problems: {} }),
    ...seed,
    system: seed.system ?? seed.builtIn?.[0] ?? genericSystem,
  };
  const everySystem = () => [...core.builtIn, ...core.library];
  const listing = () => ({
    systems: [
      ...core.builtIn.map((s) => summaryOfSystem(s, 'builtIn')),
      ...core.library.map((s) => summaryOfSystem(s)),
    ],
    broken: core.broken,
  });
  const { questLinks } = core;
  const find = (id: string) => core.entities.find((e) => e.id === id);
  const live = (type: string) => core.entities.filter((e) => e.type === type && !e.deletedAt);
  const fromInput = (input: EntityInput_Deserialize, base: Partial<Entity_Serialize>) =>
    noteBuilder({
      type: input.type,
      name: input.name,
      imageAssetId: input.imageAssetId ?? null,
      folderId: input.folderId ?? null,
      favorite: input.favorite,
      body: input.body ? JSON.parse(JSON.stringify(input.body)) : null,
      data: JSON.parse(JSON.stringify(input.data)),
      links: input.links,
      ...base,
    });
  const replace = (id: string, changes: Partial<Entity_Serialize>) => {
    const index = core.entities.findIndex((e) => e.id === id);
    const next = { ...core.entities[index]!, ...changes };
    core.entities[index] = next;
    return Promise.resolve(next);
  };

  vi.mocked(commands.getCampaign).mockImplementation(() => Promise.resolve(core.campaign));
  vi.mocked(commands.setCurrency).mockImplementation((currency) => {
    core.campaign = { ...core.campaign, currency };
    return Promise.resolve(core.campaign);
  });
  vi.mocked(commands.listSystems).mockImplementation(() => Promise.resolve(listing()));
  vi.mocked(commands.getCampaignSystem).mockImplementation(() => Promise.resolve(core.system));
  vi.mocked(commands.getSystem).mockImplementation((id) => {
    const system = everySystem().find((s) => s.id === id);
    return system ? Promise.resolve(system) : error('UnknownSystem');
  });
  vi.mocked(commands.removeSystem).mockImplementation((id) => {
    core.library = core.library.filter((s) => s.id !== id);
    return Promise.resolve(null);
  });
  vi.mocked(commands.duplicateSystem).mockImplementation((id, newId, newName) => {
    const copy = { ...everySystem().find((s) => s.id === id)!, id: newId, name: newName };
    core.library.push(copy);
    return Promise.resolve(copy);
  });
  vi.mocked(commands.saveSystem).mockImplementation((system) => {
    const saved = {
      ...system,
      conditions: system.conditions ?? [],
      groups: system.groups ?? [],
      rarities: system.rarities ?? defaultRarities,
      fields: system.fields.map((f) => ({
        ...f,
        role: f.role ?? undefined,
        group: f.group ?? undefined,
        default: f.default ?? undefined,
        min: f.min ?? undefined,
        max: f.max ?? undefined,
        help: f.help ?? undefined,
        formula: f.formula ?? undefined,
      })),
    };
    core.library = core.library.map((s) => (s.id === system.id ? saved : s));
    return Promise.resolve(null);
  });
  vi.mocked(commands.listEntities).mockImplementation((type) =>
    Promise.resolve(live(type).map(summaryOf)),
  );
  vi.mocked(commands.dashboard).mockImplementation(() => {
    const types = [
      'quest',
      'journal',
      'npc',
      'faction',
      'place',
      'item',
      'spell',
      'note',
      'rule',
    ] as const;
    const quests = live('quest').filter(
      (q) => q.data.type === 'quest' && q.data.status === 'active',
    );
    return Promise.resolve({
      counts: types.map((type) => ({ type, count: live(type).length })),
      activeQuests: quests.slice(0, 5).map(summaryOf),
      latestJournal: live('journal').at(-1) ?? null,
    });
  });
  vi.mocked(commands.listTrash).mockImplementation(() =>
    Promise.resolve(core.entities.filter((e) => e.deletedAt).map(summaryOf)),
  );
  vi.mocked(commands.entityBacklinks).mockImplementation((id) =>
    Promise.resolve(core.backlinks[id] ?? []),
  );
  vi.mocked(commands.getEntity).mockImplementation((id) => {
    const entity = find(id);
    return entity ? Promise.resolve(entity) : error('NotFound');
  });
  vi.mocked(commands.createEntity).mockImplementation((input) => {
    const entity = fromInput(input, {});
    core.entities.push(entity);
    return Promise.resolve(entity);
  });
  vi.mocked(commands.updateEntity).mockImplementation((id, input) =>
    replace(id, fromInput(input, { id })),
  );
  vi.mocked(commands.duplicateEntity).mockImplementation((id) => {
    const original = find(id)!;
    const copy = noteBuilder({
      ...original,
      id: `${original.id}-copy`,
      name: `${original.name} (copy)`,
    });
    core.entities.splice(core.entities.indexOf(original) + 1, 0, copy);
    return Promise.resolve(copy);
  });
  vi.mocked(commands.setInPartyChest).mockImplementation((id, inChest) =>
    replace(id, {
      data: { ...find(id)!.data, in_party_chest: inChest } as Entity_Serialize['data'],
    }),
  );
  const holdersOf = (itemId: string) => (core.holders[itemId] ??= []);
  vi.mocked(commands.assignItem).mockImplementation((itemId, npcId) => {
    holdersOf(itemId).push(npcId);
    return Promise.resolve(null);
  });
  vi.mocked(commands.unassignItem).mockImplementation((itemId, npcId) => {
    core.holders[itemId] = holdersOf(itemId).filter((id) => id !== npcId);
    return Promise.resolve(null);
  });
  vi.mocked(commands.itemHolders).mockImplementation((itemId) =>
    Promise.resolve(holdersOf(itemId).map((id) => summaryOf(find(id)!))),
  );
  vi.mocked(commands.setFavorite).mockImplementation((id, favorite) => replace(id, { favorite }));
  vi.mocked(commands.moveEntity).mockImplementation((id, folderId, afterId, beforeId) => {
    const moved = find(id)!;
    core.entities.splice(core.entities.indexOf(moved), 1);
    const anchor = afterId ? find(afterId) : undefined;
    const before = beforeId ? find(beforeId) : undefined;
    const at = anchor
      ? core.entities.indexOf(anchor) + 1
      : before
        ? core.entities.indexOf(before)
        : core.entities.length;
    const next = { ...moved, folderId };
    core.entities.splice(at, 0, next);
    return Promise.resolve(next);
  });
  vi.mocked(commands.trashEntity).mockImplementation((id) =>
    replace(id, { deletedAt: '2026-11-19T10:00:00Z' }),
  );
  vi.mocked(commands.restoreEntity).mockImplementation((id) => replace(id, { deletedAt: null }));
  vi.mocked(commands.purgeEntity).mockImplementation((id) => {
    core.entities = core.entities.filter((e) => e.id !== id);
    return Promise.resolve(null);
  });
  vi.mocked(commands.emptyTrash).mockImplementation(() => {
    const count = core.entities.filter((e) => e.deletedAt).length;
    core.entities = core.entities.filter((e) => !e.deletedAt);
    return Promise.resolve(count);
  });

  const patchQuest = (id: string, changes: Record<string, unknown>) => {
    const data = find(id)!.data;
    return replace(id, { data: { ...data, ...changes } as Entity_Serialize['data'] });
  };
  const linked = (id: string, kind: string, side: 'from' | 'to') =>
    questLinks
      .filter((l) => l.kind === kind && l[side === 'from' ? 'to' : 'from'] === id)
      .map((l) => find(l[side])!)
      .filter((e) => !e.deletedAt)
      .map(summaryOf);
  const createQuest = (
    input: EntityInput_Deserialize,
    from: string,
    kind: 'follows' | 'sub_quest_of',
  ) => {
    const entity = fromInput(input, {});
    core.entities.push(entity);
    questLinks.push({ from: entity.id, to: from, kind });
    return entity;
  };
  vi.mocked(commands.setQuestStatus).mockImplementation((id, status) => patchQuest(id, { status }));
  vi.mocked(commands.toggleObjective).mockImplementation((id, objectiveId) => {
    const data = find(id)!.data as { objectives: { id: string; done: boolean }[] };
    const objectives = data.objectives.map((o) =>
      o.id === objectiveId ? { ...o, done: !o.done } : o,
    );
    return patchQuest(id, { objectives });
  });
  vi.mocked(commands.completeQuest).mockImplementation(async (id, nextName) => {
    const done = await patchQuest(id, { status: 'completed' });
    if (nextName === null) return null;
    const { category } = done.data as { category: string };
    const next = noteBuilder({
      type: 'quest',
      name: nextName,
      folderId: done.folderId,
      data: {
        type: 'quest',
        category,
        status: 'active',
        objectives: [],
        reward: '',
        xp: null,
      } as Entity_Serialize['data'],
    });
    core.entities.push(next);
    questLinks.push({ from: next.id, to: id, kind: 'follows' });
    return next;
  });
  vi.mocked(commands.createSubQuest).mockImplementation((parentId, input) =>
    Promise.resolve(createQuest(input, parentId, 'sub_quest_of')),
  );
  vi.mocked(commands.questChain).mockImplementation((id) =>
    Promise.resolve({
      previous: linked(id, 'follows', 'to'),
      next: linked(id, 'follows', 'from'),
      parent: linked(id, 'sub_quest_of', 'to')[0] ?? null,
      subQuests: linked(id, 'sub_quest_of', 'from'),
    }),
  );
  vi.mocked(commands.questChains).mockImplementation(() => {
    const isSub = (id: string) =>
      questLinks.some((l) => l.kind === 'sub_quest_of' && l.from === id);
    const follows = (id: string) => questLinks.some((l) => l.kind === 'follows' && l.from === id);
    const hasChain = (e: Entity_Serialize) =>
      follows(e.id) ||
      linked(e.id, 'follows', 'from').length > 0 ||
      linked(e.id, 'sub_quest_of', 'from').length > 0;
    const heads = live('quest').filter((e) => !isSub(e.id) && !follows(e.id) && hasChain(e));
    const walk = (e: Entity_Serialize): Entity_Serialize[] => {
      const next = linked(e.id, 'follows', 'from')[0];
      return [e, ...(next ? walk(find(next.id)!) : [])];
    };
    return Promise.resolve(
      heads.map((head) => ({
        quests: walk(head).map((quest) => ({
          quest: summaryOf(quest),
          subQuests: linked(quest.id, 'sub_quest_of', 'from'),
        })),
      })),
    );
  });

  vi.mocked(commands.listFolders).mockImplementation((scope) =>
    Promise.resolve(core.folders.filter((f) => f.scope === scope)),
  );
  vi.mocked(commands.createFolder).mockImplementation((scope, name, parentId) => {
    const folder = { id: `new-${name}`, scope, name, parentId, sort: 0 };
    core.folders.push(folder);
    return Promise.resolve(folder);
  });
  vi.mocked(commands.renameFolder).mockImplementation((id, name) => {
    const folder = core.folders.find((f) => f.id === id)!;
    folder.name = name;
    return Promise.resolve(folder);
  });
  vi.mocked(commands.moveFolder).mockImplementation((id, parentId, afterId, beforeId) => {
    const moved = core.folders.find((f) => f.id === id)!;
    for (let p = parentId; p; p = core.folders.find((f) => f.id === p)?.parentId ?? null) {
      if (p === id) return Promise.reject({ kind: 'InvalidInput', detail: 'cycle' });
    }
    core.folders = core.folders.filter((f) => f !== moved);
    const anchor = core.folders.find((f) => f.id === afterId);
    const before = core.folders.find((f) => f.id === beforeId);
    const at = anchor
      ? core.folders.indexOf(anchor) + 1
      : before
        ? core.folders.indexOf(before)
        : core.folders.length;
    core.folders.splice(at, 0, { ...moved, parentId });
    core.folders.forEach((f, i) => (f.sort = i));
    return Promise.resolve(core.folders[at]!);
  });
  vi.mocked(commands.deleteFolder).mockImplementation((id) => {
    const used =
      core.entities.some((e) => e.folderId === id) || core.folders.some((f) => f.parentId === id);
    if (used) return error('FolderInUse');
    core.folders = core.folders.filter((f) => f.id !== id);
    return Promise.resolve(null);
  });

  vi.mocked(commands.listAssets).mockImplementation(() => Promise.resolve(core.assets));
  vi.mocked(commands.importImages).mockImplementation((paths) => {
    const imported = paths.map((path) => {
      const reused = core.knownPaths.has(path);
      const asset =
        core.assets.find((a) => a.path === path) ??
        assetBuilder({ id: `asset-${path}`, name: path.split('/').pop()!, path });
      if (!core.assets.includes(asset)) core.assets.push(asset);
      return { asset, reused };
    });
    return Promise.resolve(imported);
  });

  const membersOf = (factionId: string) => (core.members[factionId] ??= []);
  vi.mocked(commands.factionMembers).mockImplementation((factionId) =>
    Promise.resolve(
      membersOf(factionId).map(({ npcId, role }) => ({
        npc: summaryOf(find(npcId)!),
        role,
        sort: 0,
      })),
    ),
  );
  vi.mocked(commands.addFactionMembers).mockImplementation((factionId, npcIds) => {
    const members = membersOf(factionId);
    npcIds
      .filter((id) => !members.some((m) => m.npcId === id))
      .forEach((npcId) => members.push({ npcId, role: '' }));
    return Promise.resolve(null);
  });
  vi.mocked(commands.removeFactionMember).mockImplementation((factionId, npcId) => {
    core.members[factionId] = membersOf(factionId).filter((m) => m.npcId !== npcId);
    return Promise.resolve(null);
  });
  vi.mocked(commands.setFactionMemberRole).mockImplementation((factionId, npcId, role) => {
    membersOf(factionId).find((m) => m.npcId === npcId)!.role = role;
    return Promise.resolve(null);
  });
  vi.mocked(commands.createFactionMember).mockImplementation((factionId, input) => {
    const entity = fromInput(input, {});
    core.entities.push(entity);
    membersOf(factionId).push({ npcId: entity.id, role: '' });
    return Promise.resolve(entity);
  });
  vi.mocked(commands.factionRelations).mockImplementation((factionId) =>
    Promise.resolve(
      core.relations.flatMap(({ a, b, kind }) => {
        const other = a === factionId ? b : b === factionId ? a : null;
        return other ? [{ other: summaryOf(find(other)!), kind }] : [];
      }),
    ),
  );
  vi.mocked(commands.setFactionRelation).mockImplementation((a, b, kind) => {
    const pair = (r: { a: string; b: string }) =>
      (r.a === a && r.b === b) || (r.a === b && r.b === a);
    core.relations = core.relations.filter((r) => !pair(r));
    if (kind) core.relations.push({ a, b, kind });
    return Promise.resolve(null);
  });

  // The timeline as the core builds it: in-game entries and events, oldest first, events first on ties.
  const timeline = (): TimelineItem_Serialize[] => {
    const entries = live('journal').flatMap((e): TimelineItem_Serialize[] =>
      e.data.type === 'journal' && e.data.date.kind === 'game'
        ? [{ kind: 'entry', date: e.data.date, entry: summaryOf(e) }]
        : [],
    );
    const events = core.events.map((event): TimelineItem_Serialize => ({
      kind: 'event',
      date: event.gameDate,
      event,
    }));
    return [...entries, ...events].sort(
      (a, b) =>
        compareGameTime(a.date, b.date) ||
        (a.kind === 'event' ? -1 : 1) - (b.kind === 'event' ? -1 : 1),
    );
  };
  vi.mocked(commands.journalTimeline).mockImplementation(() => Promise.resolve(timeline()));
  vi.mocked(commands.listEvents).mockImplementation(() => Promise.resolve(core.events));
  vi.mocked(commands.createEvent).mockImplementation((input) => {
    const event = { id: `ev${core.events.length + 1}`, ...input, body: input.body ?? null };
    core.events.push(event);
    return Promise.resolve(event);
  });
  vi.mocked(commands.updateEvent).mockImplementation((id, input) => {
    const index = core.events.findIndex((e) => e.id === id);
    core.events[index] = { id, ...input, body: input.body ?? null };
    return Promise.resolve(core.events[index]!);
  });
  vi.mocked(commands.deleteEvent).mockImplementation((id) => {
    core.events = core.events.filter((e) => e.id !== id);
    return Promise.resolve(null);
  });

  vi.mocked(commands.getEncounter).mockImplementation((mapId) =>
    Promise.resolve(core.encounters[mapId] ?? { round: 0, activeTokenId: null, combatants: [] }),
  );
  vi.mocked(commands.getBattleNotes).mockImplementation((mapId) =>
    Promise.resolve(core.battleNotes[mapId] ?? ''),
  );
  vi.mocked(commands.setBattleNotes).mockImplementation((mapId, text) => {
    core.battleNotes[mapId] = text;
    return Promise.resolve(null);
  });

  vi.mocked(commands.getScratchpad).mockImplementation(() => Promise.resolve(core.scratchpad));
  vi.mocked(commands.setScratchpad).mockImplementation((body) => {
    core.scratchpad = body as Doc_Serialize | null;
    return Promise.resolve(null);
  });
  vi.mocked(commands.placeTree).mockImplementation((id) => Promise.resolve(treeOf(id)));
  const treeOf = (id: string) => core.placeTrees[id] ?? { ancestors: [], children: [] };
  const setParent = (id: string, parentId: string | null) => {
    core.placeTrees[id] = {
      ...treeOf(id),
      ancestors: parentId ? [summaryOf(find(parentId)!)] : [],
    };
    if (parentId) {
      const parent = treeOf(parentId);
      core.placeTrees[parentId] = {
        ...parent,
        children: [...parent.children, summaryOf(find(id)!)],
      };
    }
    return Promise.resolve(null);
  };
  vi.mocked(commands.setPlaceParent).mockImplementation(setParent);
  vi.mocked(commands.createPlaceInside).mockImplementation(async (parentId, input) => {
    const place = fromInput(input, {});
    core.entities.push(place);
    await setParent(place.id, parentId);
    return place;
  });
  vi.mocked(commands.mapOfPlace).mockImplementation((id) =>
    Promise.resolve(core.placeMaps[id] ?? null),
  );
  vi.mocked(commands.notePlaces).mockImplementation((id) =>
    Promise.resolve((core.notePlaces[id] ?? []).map((placeId) => summaryOf(find(placeId)!))),
  );
  vi.mocked(commands.setNotePlaces).mockImplementation((id, placeIds) => {
    core.notePlaces[id] = placeIds;
    return Promise.resolve(null);
  });
  vi.mocked(commands.getGuidedPath).mockImplementation(() =>
    Promise.resolve({
      steps: core.guided.map((data, i) => {
        const created = (core.guidedCreated[i + 1] ?? [])
          .map(find)
          .filter((e) => e && !e.deletedAt)
          .map((e) => summaryOf(e!));
        return { data, created, canTransfer: created.length === 0 };
      }),
    }),
  );
  vi.mocked(commands.saveGuidedStep).mockImplementation((step) => {
    const index = core.guided.findIndex((s) => s.step === step.step);
    core.guided[index] = JSON.parse(JSON.stringify(step));
    return Promise.resolve(null);
  });
  // Creates one place named after the step, which is enough to follow the entity around.
  vi.mocked(commands.transferGuidedStep).mockImplementation((stepNumber) => {
    const data = core.guided[stepNumber - 1]!;
    const entity = noteBuilder({ type: 'place', name: 'name' in data ? data.name : 'Created' });
    core.entities.push(entity);
    core.guidedCreated[stepNumber] = [entity.id];
    return commands.getGuidedPath();
  });
  vi.mocked(commands.previewStats).mockImplementation((fields, values) =>
    Promise.resolve(core.previewStats(fields, values)),
  );
  vi.mocked(commands.historyStatus).mockImplementation(() => Promise.resolve(core.history));
  vi.mocked(commands.recentCampaigns).mockImplementation(() => Promise.resolve(core.recent));
  return core;
}
