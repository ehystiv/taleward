import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { commands, type PackMeta, type PackSelection } from '../../../bindings';
import { invalidateCampaignData } from '../../campaign/api';

/** What exporting `selection` adds on its own; idle while nothing is picked. */
export const usePackExportPreview = (selection: PackSelection, enabled: boolean) =>
  useQuery({
    queryKey: ['pack-export-preview', selection],
    queryFn: () => commands.previewPackExport(selection),
    enabled,
    placeholderData: keepPreviousData,
  });

export const useExportPack = () =>
  useMutation({
    mutationFn: (v: { meta: PackMeta; selection: PackSelection; dest: string }) =>
      commands.exportPack(v.meta, v.selection, v.dest),
  });

/** What the pack at `path` holds; the core checks it fully. */
export const usePackImportPreview = (path: string) =>
  useQuery({
    queryKey: ['pack-import-preview', path],
    queryFn: () => commands.previewPackImport(path),
    retry: false,
  });

/** An import adds to every section and to the maps, so everything the campaign shows reloads. */
export function useImportPack() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (path: string) => commands.importPack(path),
    onSuccess: () => invalidateCampaignData(queryClient),
  });
}
