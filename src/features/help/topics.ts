import { msg } from '@lingui/core/macro';
import type { MessageDescriptor } from '@lingui/core';

export type TopicId =
  | 'first-steps'
  | 'sections'
  | 'links'
  | 'quests-factions'
  | 'time-journal'
  | 'maps'
  | 'combat'
  | 'player-window'
  | 'backups'
  | 'shortcuts';

export interface Topic {
  id: TopicId;
  title: MessageDescriptor;
  /** Paragraphs; the Shortcuts topic adds its key tables after them. */
  body: MessageDescriptor[];
}

export const topics: Topic[] = [
  {
    id: 'first-steps',
    title: msg`First steps`,
    body: [
      msg`A campaign is one folder on your computer. Create one from the start screen, or open a recent one; everything stays on this machine.`,
      msg`The sidebar lists your sections. Start with the Dashboard for the state of play, then add quests, characters and places as you prepare.`,
      msg`Most changes can be undone with the arrows in the header. Deleted entries wait in the Trash until you empty it, and emptying it cannot be undone.`,
      msg`The Idea section holds a scratchpad and a guided path for when you are preparing a session and need a push.`,
    ],
  },
  {
    id: 'sections',
    title: msg`Sections and folders`,
    body: [
      msg`Quests, NPCs, Factions, Places, Items, Weapons & Spells, Notes and Rules work the same way: cards or a table, a search box and a round button to add an entry. The Journal shows a list and a timeline instead.`,
      msg`Open an entry to read its sheet and use the arrows to move to the previous or next one. Edit, duplicate, favorite, move to a folder or send to the Trash from the entry's actions.`,
      msg`Folders keep a long list tidy. Drag cards between folders, or drag them within a folder to set your own order. Searching looks inside every folder.`,
    ],
  },
  {
    id: 'links',
    title: msg`Links in text`,
    body: [
      msg`In an entry's description, type @ and the first letters of a name to link to another entry. The link follows the entry if you rename it.`,
      msg`Click a link to see a quick view of the entry. At the bottom of every sheet, Referenced by lists the entries that mention it.`,
      msg`The @ button in the editor toolbar does the same if you prefer the mouse.`,
    ],
  },
  {
    id: 'quests-factions',
    title: msg`Quests and factions`,
    body: [
      msg`A quest has a category (main, side or companion), objectives you tick off, a reward and experience points. Its status is active, completed or failed.`,
      msg`Completing a quest lets you finish the story or continue with the next quest of the chain. Sub-quests hang under a parent, and the chains view shows the whole tree.`,
      msg`A faction has members, each with a role, and a relation to the other factions: allied, neutral or hostile.`,
    ],
  },
  {
    id: 'time-journal',
    title: msg`Time and journal`,
    body: [
      msg`The header shows the game date and time. Advance it by an hour or a day, or set the date, time and weather by hand. The calendar itself is set in the campaign settings.`,
      msg`A journal entry carries an in-game date or a real one. The timeline view sorts them together with the events you add: history, deadlines, sessions and others.`,
      msg`Use the journal for what happened at the table, and the timeline to see what comes next and what is overdue.`,
    ],
  },
  {
    id: 'maps',
    title: msg`Maps`,
    body: [
      msg`Every map belongs to a place. Create one in Map Mode, choose its image and attach it to a new place or an existing one. Then you can pan, zoom and mark it.`,
      msg`Pins carry a note and can point to any entry. Map links are doors: a double click takes you to the other map. Text areas label a stretch of the map.`,
      msg`Add units to place tokens, and set the grid so distances match the image. Fog hides parts of the map; paint it or reveal it with the brush or a rectangle.`,
      msg`Fog, hidden pins and text areas stay on your side. Players see only the map you show them.`,
    ],
  },
  {
    id: 'combat',
    title: msg`Combat`,
    body: [
      msg`Switch on Combat map when you create or edit a map to get the initiative list. Add tokens to it one at a time, or all at once, and roll initiative for those who have no value yet.`,
      msg`Next turn passes to the following combatant and counts the rounds. Edit hit points and conditions right in the list.`,
      msg`Battle notes sit under the map. When the fight is over, end the encounter and choose whether hit points and conditions are kept or reset.`,
    ],
  },
  {
    id: 'player-window',
    title: msg`Player Window`,
    body: [
      msg`Open the Player Window from the header. With a second monitor it opens fullscreen there; otherwise it is a normal window you can move.`,
      msg`It stays blank until you show something: the current map, or an image from an entry. Blank the screen at any moment, or hide what is shown.`,
      msg`Your notes, GM-only text, hidden pins, hidden tokens and the fog you have not revealed never reach that window.`,
    ],
  },
  {
    id: 'backups',
    title: msg`Backups and sharing`,
    body: [
      msg`Taleward makes a backup of your database and fog when you open a campaign that changed since the last one, and whenever you ask. It keeps the last 10 automatic ones. Images are left out, because the app never changes them.`,
      msg`Restoring saves the current state as a backup first, so you can go back. Find backups and restore in the campaign settings.`,
      msg`A campaign zip holds the database and all the images, to move a campaign to another computer. The Markdown export writes your entries to a new folder to read elsewhere; it cannot be imported again.`,
      msg`A content pack shares a selection of entries and maps. Importing one always adds new copies, in a single step you can undo.`,
    ],
  },
  {
    id: 'shortcuts',
    title: msg`Shortcuts`,
    body: [
      msg`These keys are fixed. Apart from F1, search, Esc and the sheet arrows, they do nothing while you type or while a dialog is open.`,
    ],
  },
];

/** Where a route is explained; the start screen and anything unlisted get the first steps. */
export function topicForPath(pathname: string): TopicId {
  const [, area, section, child] = pathname.split('/');
  if (area !== 'campaign') return 'first-steps';
  switch (section) {
    case 'quests':
    case 'factions':
      return 'quests-factions';
    case 'journal':
      return 'time-journal';
    case 'map':
      return 'maps';
    case 'places':
    case 'items':
    case 'spells':
    case 'npcs':
    case 'notes':
    case 'rules':
    case 'trash':
      return 'sections';
    case 'settings':
      return child === 'backups' || child === 'transfer' ? 'backups' : 'first-steps';
    default:
      return 'first-steps';
  }
}
