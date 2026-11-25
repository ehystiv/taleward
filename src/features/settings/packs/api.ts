import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type Query,
} from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { commands, type PackMeta, type PackSelection } from '../../../bindings';
import { toast } from '../../../components/toast-store';
import { isCampaignScoped } from '../../campaign/api';
import { EXPORT } from '../transfer';

const PREVIEW_DELAY_MS = 250;
const IMPORT_PREVIEW_KEY = 'pack-import-preview';

/** The value once it has stopped changing for `ms`. */
function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return settled;
}

/** What exporting `selection` adds on its own; waits for the ticking to settle and idles while nothing is ticked. */
export function usePackExportPreview(selection: PackSelection, enabled: boolean) {
  const settled = useDebounced(JSON.stringify(selection), PREVIEW_DELAY_MS);
  return useQuery({
    queryKey: ['pack-export-preview', settled],
    queryFn: () => commands.previewPackExport(JSON.parse(settled) as PackSelection),
    enabled,
    placeholderData: keepPreviousData,
  });
}

/** Exports a pack. The dialog stays open until it ends, so it shows the error itself. */
export function useExportPack() {
  const { t } = useLingui();
  return useMutation({
    mutationKey: [EXPORT, 'pack'],
    mutationFn: (v: { meta: PackMeta; selection: PackSelection; dest: string }) =>
      commands.exportPack(v.meta, v.selection, v.dest),
    onSuccess: (_, { meta, dest }) => toast.info(t`Exported ${meta.name.trim()} to ${dest}`),
  });
}

/** What the pack at `path` holds; the core checks it fully. Never kept between openings. */
export const usePackImportPreview = (path: string) =>
  useQuery({
    queryKey: [IMPORT_PREVIEW_KEY, path],
    queryFn: () => commands.previewPackImport(path),
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
  });

const isStale = (query: Pick<Query, 'queryKey'>) =>
  isCampaignScoped(query) && query.queryKey[0] !== IMPORT_PREVIEW_KEY;

/**
 * An import adds to every section and to the maps, so everything the campaign shows reloads.
 * Its dialog stays open until it ends and shows the error.
 */
export function useImportPack() {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (path: string) => commands.importPack(path),
    onSuccess: ({ entities, maps }) => {
      toast.info(
        t`Imported ${plural(entities, { one: '# entry', other: '# entries' })} and ${plural(maps, { one: '# map', other: '# maps' })}`,
      );
      return queryClient.invalidateQueries({ predicate: isStale });
    },
  });
}
