import { useLingui } from '@lingui/react/macro';
import { Star } from 'lucide-react';

interface FavoriteStarProps {
  name: string;
  favorite: boolean;
  onToggle: () => void;
  /** Translucent circle over an image instead of a bare icon. */
  overlay?: boolean;
}

export function FavoriteStar({ name, favorite, onToggle, overlay = false }: FavoriteStarProps) {
  const { t } = useLingui();
  const shape = overlay ? 'rounded-full bg-surface-deep/70 p-1.5' : 'p-1';
  return (
    <button
      type="button"
      aria-pressed={favorite}
      aria-label={favorite ? t`Unfavorite ${name}` : t`Favorite ${name}`}
      onClick={onToggle}
      className={`${shape} text-gold-light hover:text-gold`}
    >
      <Star aria-hidden="true" size={16} fill={favorite ? 'currentColor' : 'none'} />
    </button>
  );
}
