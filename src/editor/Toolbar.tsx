import { useLingui } from '@lingui/react/macro';
import { useEditorState, type Editor } from '@tiptap/react';
import {
  AtSign,
  Bold,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Quote,
  type LucideIcon,
} from 'lucide-react';
import { iconButton } from '../components/styles';

interface Tool {
  label: string;
  Icon: LucideIcon;
  active: (editor: Editor) => boolean;
  run: (editor: Editor) => void;
}

/** Inserts "@", preceded by a space when needed: the popup only opens on "@" after a space. */
function insertTrigger(editor: Editor) {
  const { $from } = editor.state.selection;
  const before = $from.parent.textBetween(
    Math.max(0, $from.parentOffset - 1),
    $from.parentOffset,
    '',
    ' ',
  );
  const trigger = before === '' || /\s/.test(before) ? '@' : ' @';
  editor.chain().focus().insertContent(trigger).run();
}

/** Formatting buttons; the "@" button inserts the trigger character, which opens the popup. */
export function Toolbar({ editor }: { editor: Editor }) {
  const { t } = useLingui();
  const tools: Tool[] = [
    {
      label: t`Bold`,
      Icon: Bold,
      active: (e) => e.isActive('bold'),
      run: (e) => e.chain().focus().toggleBold().run(),
    },
    {
      label: t`Italic`,
      Icon: Italic,
      active: (e) => e.isActive('italic'),
      run: (e) => e.chain().focus().toggleItalic().run(),
    },
    {
      label: t`Heading`,
      Icon: Heading3,
      active: (e) => e.isActive('heading', { level: 3 }),
      run: (e) => e.chain().focus().toggleHeading({ level: 3 }).run(),
    },
    {
      label: t`Bullet list`,
      Icon: List,
      active: (e) => e.isActive('bulletList'),
      run: (e) => e.chain().focus().toggleBulletList().run(),
    },
    {
      label: t`Numbered list`,
      Icon: ListOrdered,
      active: (e) => e.isActive('orderedList'),
      run: (e) => e.chain().focus().toggleOrderedList().run(),
    },
    {
      label: t`Quote`,
      Icon: Quote,
      active: (e) => e.isActive('blockquote'),
      run: (e) => e.chain().focus().toggleBlockquote().run(),
    },
  ];
  const pressed = useEditorState({
    editor,
    selector: ({ editor: e }) => tools.map((tool) => tool.active(e)).join(),
  }).split(',');

  return (
    <div
      role="toolbar"
      aria-label={t`Formatting`}
      className="flex items-center gap-1 border-b border-border-faint p-1"
    >
      {tools.map(({ label, Icon, run }, i) => (
        <button
          key={label}
          type="button"
          aria-label={label}
          aria-pressed={pressed[i] === 'true'}
          className={`${iconButton} aria-pressed:bg-active-bg aria-pressed:text-gold-light`}
          onClick={() => run(editor)}
        >
          <Icon aria-hidden="true" size={16} />
        </button>
      ))}
      <span aria-hidden="true" className="mx-1 h-5 w-px bg-border-faint" />
      <button
        type="button"
        aria-label={t`Link an entity`}
        className={iconButton}
        onClick={() => insertTrigger(editor)}
      >
        <AtSign aria-hidden="true" size={16} />
      </button>
      <span className="ml-2 text-xs text-text-muted">{t`type @ to link`}</span>
    </div>
  );
}
