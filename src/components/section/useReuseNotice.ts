import { useLingui } from '@lingui/react/macro';
import type { ImportedAsset } from '../../features/entities/types';
import { toast } from '../toast-store';

/** Returns a function that tells the GM when an imported image was already in the Collection. */
export function useReuseNotice() {
  const { t } = useLingui();
  return (imported: ImportedAsset[]) => {
    if (imported.some((i) => i.reused)) {
      toast.info(t`Already in the Collection: reused the existing image.`);
    }
  };
}
