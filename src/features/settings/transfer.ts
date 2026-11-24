import { useMutation, useQueryClient } from '@tanstack/react-query';
import { commands } from '../../bindings';
import { useOpenCampaign } from '../campaign/api';
import { watchAutosaves } from '../entities/autosave';

export const useExportZip = () =>
  useMutation({ mutationFn: (dest: string) => commands.exportCampaignZip(dest) });

export const useExportMarkdown = () =>
  useMutation({ mutationFn: (parentDir: string) => commands.exportMarkdown(parentDir) });

/** Resolves to false when an edit still waiting to be saved failed, so the export would miss it. */
export function useSavePending() {
  const queryClient = useQueryClient();
  return () => watchAutosaves(queryClient)();
}

/** Imports a campaign zip. The core opens it; opening it again here updates the app's caches. */
export function useImportZip() {
  const open = useOpenCampaign();
  return useMutation({
    mutationFn: async ({ zipPath, parentDir }: { zipPath: string; parentDir: string }) => {
      const campaign = await commands.importCampaignZip(zipPath, parentDir);
      return open.mutateAsync(campaign.folder);
    },
  });
}
