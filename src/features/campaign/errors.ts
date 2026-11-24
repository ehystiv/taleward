import { useLingui } from '@lingui/react/macro';
import type { AppError } from '../../bindings';

function isAppError(error: unknown): error is AppError {
  return typeof error === 'object' && error !== null && 'kind' in error;
}

/** Whether a core read failed because the entry is gone. */
export const isNotFound = (error: unknown) => isAppError(error) && error.kind === 'NotFound';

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
      case 'NotFound':
        return t`This entry no longer exists. It may have been deleted.`;
      case 'FolderInUse':
        return t`This folder still holds entries or subfolders. Move or delete them first.`;
      case 'NotInTrash':
        return t`Only entries in the Trash can be deleted for good.`;
      case 'InvalidInput':
        return t`Some values are not valid: ${error.detail}`;
      case 'ReadOnlySystem':
        return t`Built-in systems can't be changed. Duplicate it to make your own version.`;
      case 'DamagedCampaign':
        return t`This campaign's database is damaged and cannot be opened. Restore one of its backups.`;
      case 'InvalidArchive':
        return t`This file is not a valid Taleward archive: ${error.detail}`;
      case 'InvalidPack':
        return t`This file is not a valid content pack: ${error.detail}`;
      case 'InvalidSystem':
      case 'Io':
      case 'Database':
        return t`Something went wrong: ${error.detail}`;
    }
  };
}
