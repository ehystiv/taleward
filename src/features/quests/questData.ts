import type {
  EntityData_Serialize,
  QuestCategory,
  QuestData_Serialize,
  QuestStatus,
} from '../../bindings';

export const categories: QuestCategory[] = ['main', 'side', 'companion'];
export const statuses: QuestStatus[] = ['active', 'completed', 'failed'];

export const emptyQuestData: QuestData_Serialize = {
  category: 'main',
  status: 'active',
  objectives: [],
  reward: '',
  xp: null,
};

/** The quest part of an entity's `data`, with defaults for anything missing. */
export const questDataOf = (data: EntityData_Serialize): QuestData_Serialize =>
  data.type === 'quest' ? { ...emptyQuestData, ...data } : emptyQuestData;

/** The category's theme color, e.g. `main` is `--quest-main`. */
export const categoryColor = (category: QuestCategory) => `var(--quest-${category})`;

/** Finished and total objectives of a quest. */
export function progressOf({ objectives }: QuestData_Serialize) {
  return { done: objectives.filter((o) => o.done).length, total: objectives.length };
}

const NON_NEGATIVE_INTEGER = /^\d+$/;

/** XP as typed: empty text means no XP, anything but a whole number is invalid. */
export function parseXp(text: string): { ok: boolean; value: number | null } {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: true, value: null };
  return NON_NEGATIVE_INTEGER.test(trimmed)
    ? { ok: true, value: Number(trimmed) }
    : { ok: false, value: null };
}
