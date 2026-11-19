import { useLingui } from '@lingui/react/macro';
import { toast } from '../../components/toast-store';
import { useExportSystem } from './api';
import { pickExportPath } from './files';

/** Asks where to save, then exports; `error` holds the last failure. */
export function useExportFlow() {
  const { t } = useLingui();
  const { mutate, error } = useExportSystem();

  async function exportSystem(system: { id: string; name: string }) {
    const destPath = await pickExportPath(system.id, t`Game system`);
    if (!destPath) return;
    mutate(
      { id: system.id, destPath },
      { onSuccess: () => toast.info(t`Exported ${system.name}`) },
    );
  }

  return { exportSystem, error };
}
