import { useLingui } from '@lingui/react/macro';
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import { commands } from '../../bindings';
import { toast } from '../../components/toast-store';
import { useCampaignMutation } from '../campaign/api';
import { useErrorMessage } from '../campaign/errors';
import { saveAllPending } from '../entities/autosave';

/** Mutation key of every export, so one runs at a time. */
export const EXPORT = 'export';

/** Whether any export is running; only one at a time. Survives leaving the page. */
export const useExporting = () => useIsMutating({ mutationKey: [EXPORT] }) > 0;

/** Whether this kind of export is running. */
export const useExportingKind = (kind: 'zip' | 'markdown') =>
  useIsMutating({ mutationKey: [EXPORT, kind] }) > 0;

// The outcome is reported by the mutation itself, so it is not lost when the page is left.
export function useExportZip() {
  const { t } = useLingui();
  const message = useErrorMessage();
  return useMutation({
    mutationKey: [EXPORT, 'zip'],
    mutationFn: (dest: string) => commands.exportCampaignZip(dest),
    onSuccess: (_, dest) => toast.info(t`Exported to ${dest}`),
    onError: (error) => toast.error(message(error)),
  });
}

export function useExportMarkdown() {
  const { t } = useLingui();
  const message = useErrorMessage();
  return useMutation({
    mutationKey: [EXPORT, 'markdown'],
    mutationFn: (parentDir: string) => commands.exportMarkdown(parentDir),
    onSuccess: ({ path }) => toast.info(t`Exported to ${path}`),
    onError: (error) => toast.error(message(error)),
  });
}

/** Resolves to false when an edit still waiting to be saved failed, so the export would miss it. */
export function useSavePending() {
  const queryClient = useQueryClient();
  return () => saveAllPending(queryClient);
}

/** Imports a campaign zip; the core opens it, and it replaces the open campaign like Open does. */
export const useImportZip = () =>
  useCampaignMutation(({ zipPath, parentDir }: { zipPath: string; parentDir: string }) =>
    commands.importCampaignZip(zipPath, parentDir),
  );
