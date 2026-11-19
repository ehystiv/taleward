import { useLingui } from '@lingui/react/macro';
import type { AppError } from '../../bindings';

function isAppError(error: unknown): error is AppError {
  return typeof error === 'object' && error !== null && 'kind' in error;
}

/** Returns a function turning anything thrown by a core command into a translated message. */
export function useErrorMessage() {
  const { t } = useLingui();
  return (error: unknown): string => {
    if (!isAppError(error)) return t`Something went wrong: ${String(error)}`;
    switch (error.kind) {
      case 'InvalidName':
        return t`This name cannot be used as a folder name. Avoid slashes, colons, question marks and a trailing dot.`;
      case 'FolderNotEmpty':
        return t`A folder with this name already exists here and is not empty. Pick another name or location.`;
      case 'NotACampaign':
        return t`No campaign found in this folder. Choose the folder that holds campaign.sqlite.`;
      case 'UnknownSystem':
        return t`This game system is not available.`;
      case 'NoCampaignOpen':
        return t`No campaign is open.`;
      case 'InvalidSystem':
      case 'Io':
      case 'Database':
        return t`Something went wrong: ${error.detail}`;
    }
  };
}
