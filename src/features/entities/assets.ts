import { useQuery } from '@tanstack/react-query';
import { convertFileSrc } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { commands, type AssetFilter } from '../../bindings';
import type { Asset } from './types';
import { useCoreMutation } from './api';

export const useAssets = (filter: AssetFilter = 'All') =>
  useQuery({ queryKey: ['assets', filter], queryFn: () => commands.listAssets(filter) });

export const useImportImages = () =>
  useCoreMutation((paths: string[]) => commands.importImages(paths), [['assets']]);

/** URL the webview can load for a file inside the campaign folder. */
export const thumbUrl = (asset: Asset) => convertFileSrc(asset.thumb256);

const filters = [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }];

/** Asks for image files; returns an empty list when the dialog is cancelled. */
export async function pickImages(multiple: boolean): Promise<string[]> {
  const picked = await open({ multiple, filters });
  if (picked === null) return [];
  return Array.isArray(picked) ? picked : [picked];
}
