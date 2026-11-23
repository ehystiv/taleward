import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { Ban } from 'lucide-react';

const sources = import.meta.glob('../../assets/map-icons/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

// Each icon is one path on a 512×512 viewBox (see CREDITS.md); drawing it inline avoids CSS
// masks, which WebKit fails to paint until the element repaints.
const iconPaths = new Map(
  Object.entries(sources).map(([file, svg]) => [
    /([^/]+)\.svg$/.exec(file)?.[1] ?? file,
    /\sd="([^"]+)"/.exec(svg)?.[1] ?? '',
  ]),
);

/** The 36 icon slugs, in alphabetical order. */
export const mapIconSlugs = [...iconPaths.keys()].sort();

/** Icon of the map icon set, drawn in the current text color. */
export function MapIconGlyph({ slug, size = 20 }: { slug: string; size?: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 512 512" width={size} height={size} className="shrink-0">
      <path fill="currentColor" d={iconPaths.get(slug) ?? ''} />
    </svg>
  );
}

// Translated names of the icon set, by slug (the SVG file name).
const iconNames: Record<string, ReturnType<typeof msg>> = {
  bridge: msg`Bridge`,
  camp: msg`Camp`,
  campfire: msg`Campfire`,
  castle: msg`Castle`,
  cave: msg`Cave`,
  coins: msg`Coins`,
  'crossed-swords': msg`Crossed swords`,
  door: msg`Door`,
  dragon: msg`Dragon`,
  graveyard: msg`Graveyard`,
  horse: msg`Horse`,
  key: msg`Key`,
  ladder: msg`Ladder`,
  'locked-chest': msg`Locked chest`,
  mine: msg`Mine`,
  'monster-lair': msg`Monster lair`,
  'open-door': msg`Open door`,
  port: msg`Port`,
  portal: msg`Portal`,
  potion: msg`Potion`,
  'quest-scroll': msg`Quest`,
  ruins: msg`Ruins`,
  scroll: msg`Scroll`,
  ship: msg`Ship`,
  shop: msg`Shop`,
  skull: msg`Skull`,
  stairs: msg`Stairs`,
  'stairs-goal': msg`Stairs up`,
  tavern: msg`Tavern`,
  temple: msg`Temple`,
  tower: msg`Tower`,
  trap: msg`Trap`,
  trapdoor: msg`Trapdoor`,
  'treasure-chest': msg`Treasure chest`,
  'treasure-map': msg`Treasure map`,
  village: msg`Village`,
};

interface IconPickerProps {
  value: string | null;
  onChange: (slug: string | null) => void;
  /** Adds a "no icon" choice. */
  allowNone?: boolean;
}

/** The icon set as a radio group. */
export function IconPicker({ value, onChange, allowNone = false }: IconPickerProps) {
  const { t } = useLingui();
  const name = (slug: string) => {
    const label = iconNames[slug];
    return label ? t(label) : slug;
  };
  const cell = (active: boolean) =>
    `grid size-8 place-items-center rounded-sm border ${
      active
        ? 'border-gold bg-active-bg text-gold-light'
        : 'border-border-subtle text-text-secondary'
    } hover:border-gold/60`;
  return (
    <div
      role="radiogroup"
      aria-label={t`Icon`}
      className="flex max-h-32 flex-wrap gap-1 overflow-y-auto"
    >
      {allowNone && (
        <button
          type="button"
          role="radio"
          aria-checked={value === null}
          aria-label={t`No icon`}
          className={cell(value === null)}
          onClick={() => onChange(null)}
        >
          <Ban aria-hidden="true" size={16} />
        </button>
      )}
      {mapIconSlugs.map((slug) => (
        <button
          key={slug}
          type="button"
          role="radio"
          aria-checked={value === slug}
          aria-label={name(slug)}
          title={name(slug)}
          className={cell(value === slug)}
          onClick={() => onChange(slug)}
        >
          <MapIconGlyph slug={slug} />
        </button>
      ))}
    </div>
  );
}
