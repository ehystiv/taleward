import { msg } from '@lingui/core/macro';
import type { MessageDescriptor } from '@lingui/core';
import type { GuidedStep_Serialize } from '../../bindings';

export type StepId = GuidedStep_Serialize['step'];
/** Field values by field id; the form keeps them as plain strings. */
export type Values = Record<string, string>;

export interface FieldDef {
  id: string;
  label: MessageDescriptor;
  multiline: boolean;
}

/** Fields shown together; a titled group is a fieldset (an outcome or a room). */
export interface GroupDef {
  title?: MessageDescriptor;
  hint?: MessageDescriptor;
  fields: FieldDef[];
}

export interface StepDef {
  id: StepId;
  title: MessageDescriptor;
  tip: MessageDescriptor;
  chips: MessageDescriptor[];
  groups: GroupDef[];
  /** The field a chip adds its text to. */
  main: string;
  /** Fields that must be filled before the step can be transferred. */
  required: string[];
  /** What Transfer creates and links, in one line. */
  creates: MessageDescriptor;
}

export const roomTitle = (n: number) => msg`Room ${n}`;

const name = { id: 'name', label: msg`Name`, multiline: false };
const description = { id: 'text', label: msg`Description`, multiline: true };
const plain: GroupDef[] = [{ fields: [name, description] }];

const outcome = (
  n: 0 | 1,
  title: MessageDescriptor,
  nameLabel: MessageDescriptor,
  textLabel: MessageDescriptor,
) => ({
  title,
  fields: [
    { id: `o${n}.name`, label: nameLabel, multiline: false },
    { id: `o${n}.text`, label: textLabel, multiline: true },
  ],
});

const roomHints = [
  msg`The way in, and what watches it`,
  msg`A puzzle or a conversation to get through`,
  msg`A reversal: a trap, a betrayal or a collapse`,
  msg`The showdown`,
  msg`The prize, and the surprise that comes with it`,
];
const roomGroup = (hint: MessageDescriptor, i: number): GroupDef => {
  const n = i + 1;
  return {
    title: roomTitle(n),
    hint,
    fields: [
      { id: `r${i}.name`, label: msg`Room ${n} name`, multiline: false },
      { id: `r${i}.text`, label: msg`Room ${n} details`, multiline: true },
    ],
  };
};

export const steps: StepDef[] = [
  {
    id: 'setting',
    title: msg`Setting`,
    tip: msg`Start with a place the party can picture in a single sentence, then add one thing about it that feels off.`,
    chips: [
      msg`A harbor town built on the back of a sleeping giant`,
      msg`A monastery where every bell has been silenced`,
      msg`A caravan city that never stays in one place`,
      msg`A flooded valley with rooftops above the water`,
      msg`A border fort running out of supplies`,
      msg`An orchard kingdom where the trees whisper at night`,
    ],
    groups: plain,
    main: 'text',
    required: ['name'],
    creates: msg`Creates a Place.`,
  },
  {
    id: 'incident',
    title: msg`Inciting incident`,
    tip: msg`Choose an event nobody can ignore, one that asks for a response this week and not someday.`,
    chips: [
      msg`The town's only well turns bitter overnight`,
      msg`A stranger arrives carrying a dead noble's seal`,
      msg`Every ship in the harbor is found empty`,
      msg`A tax collector vanishes on the road`,
      msg`The night watch reports a light where none should be`,
      msg`A child hands over a key nobody can identify`,
    ],
    groups: plain,
    main: 'text',
    required: ['name'],
    creates: msg`Creates an active main Quest that mentions the Setting.`,
  },
  {
    id: 'backstory',
    title: msg`Backstory`,
    tip: msg`Pick one buried event from before the story began, and decide who still remembers it.`,
    chips: [
      msg`A treaty signed under false names`,
      msg`A founder who left the city in disgrace`,
      msg`A festival that ended in a fire no one explains`,
      msg`A promise made to something that is still waiting`,
      msg`A family split by an inheritance`,
      msg`A war everyone now calls a misunderstanding`,
    ],
    groups: plain,
    main: 'text',
    required: ['name'],
    creates: msg`Creates a Note that mentions the Setting and the Inciting incident.`,
  },
  {
    id: 'antagonist',
    title: msg`Antagonist`,
    tip: msg`Give them a goal they believe is right, so the party can understand them even while stopping them.`,
    chips: [
      msg`Wants to repay a debt that is not theirs`,
      msg`Believes the old order must fall to save the new one`,
      msg`Is protecting someone who does not know it`,
      msg`Longs to be remembered after a life of being overlooked`,
      msg`Is afraid of a future only they can see`,
      msg`Wants back what was taken from them years ago`,
    ],
    groups: [
      {
        fields: [
          name,
          { id: 'look', label: msg`Look`, multiline: true },
          { id: 'motivation', label: msg`Motivation`, multiline: true },
        ],
      },
    ],
    main: 'motivation',
    required: ['name'],
    creates: msg`Creates an NPC that mentions the Setting and the Inciting incident.`,
  },
  {
    id: 'hooks',
    title: msg`Character hooks`,
    tip: msg`Write one line per character tying them to the opening events, something each player would care about personally.`,
    chips: [
      msg`An old rival turns up asking for help`,
      msg`A letter arrives from a relative thought lost`,
      msg`An heirloom starts behaving strangely`,
      msg`A debt is called in at the worst moment`,
      msg`A former teacher leaves a final request`,
      msg`A recurring dream matches the opening events`,
    ],
    groups: plain,
    main: 'text',
    required: ['name'],
    creates: msg`Creates a Note that mentions the Inciting incident.`,
  },
  {
    id: 'fork',
    title: msg`Fork in the story`,
    tip: msg`Describe two paths that each cost something, so neither one is plainly the right answer.`,
    chips: [
      msg`The town is saved, but its secret comes out`,
      msg`An ally is lost and a rival becomes grateful`,
      msg`The relic is destroyed along with its curse`,
      msg`The villain escapes and the prisoners go free`,
      msg`The party gains a stronghold and a powerful enemy`,
      msg`Peace holds, but only for a season`,
    ],
    groups: [
      outcome(0, msg`First outcome`, msg`First outcome name`, msg`First outcome details`),
      outcome(1, msg`Second outcome`, msg`Second outcome name`, msg`Second outcome details`),
    ],
    main: 'o0.text',
    required: ['o0.name', 'o1.name'],
    creates: msg`Creates two sub-quests of the Inciting incident.`,
  },
  {
    id: 'dungeon',
    title: msg`Five-room dungeon`,
    tip: msg`Treat five rooms as a short story: a way in, a test, a twist, a showdown and an aftermath. Chips add a scene to the first room.`,
    chips: [
      msg`A rope bridge over a drowned stair`,
      msg`Statues that turn to face the intruder`,
      msg`A banquet table laid for guests long gone`,
      msg`A lever that opens one door and shuts another`,
      msg`Roots that have grown through the walls`,
      msg`A mirror showing the room as it once was`,
    ],
    groups: [
      { fields: [{ id: 'name', label: msg`Dungeon name`, multiline: false }] },
      ...roomHints.map(roomGroup),
    ],
    main: 'r0.text',
    required: ['name'],
    creates: msg`Creates a Place located in the Setting, with five rooms inside it.`,
  },
];

export function toValues(data: GuidedStep_Serialize): Values {
  switch (data.step) {
    case 'antagonist':
      return { name: data.name, look: data.look, motivation: data.motivation };
    case 'fork':
      return Object.fromEntries(
        data.outcomes.flatMap(({ name: n, text }, i) => [
          [`o${i}.name`, n],
          [`o${i}.text`, text],
        ]),
      );
    case 'dungeon':
      return {
        name: data.name,
        ...Object.fromEntries(
          data.rooms.flatMap(({ name: n, text }, i) => [
            [`r${i}.name`, n],
            [`r${i}.text`, text],
          ]),
        ),
      };
    default:
      return { name: data.name, text: data.text };
  }
}

export function toStep(id: StepId, values: Values): GuidedStep_Serialize {
  const v = (key: string) => values[key] ?? '';
  const pair = (prefix: string) => ({ name: v(`${prefix}.name`), text: v(`${prefix}.text`) });
  switch (id) {
    case 'antagonist':
      return { step: id, name: v('name'), look: v('look'), motivation: v('motivation') };
    case 'fork':
      return { step: id, outcomes: [pair('o0'), pair('o1')] };
    case 'dungeon':
      return {
        step: id,
        name: v('name'),
        rooms: [pair('r0'), pair('r1'), pair('r2'), pair('r3'), pair('r4')],
      };
    default:
      return { step: id, name: v('name'), text: v('text') };
  }
}
