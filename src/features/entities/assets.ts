import { useQuery } from '@tanstack/react-query';
import { convertFileSrc } from '@tauri-apps/api/core';
import { commands, type AssetFilter } from '../../bindings';
import type { Asset } from './types';
import { useCoreMutation } from './api';

export const useAssets = (filter: AssetFilter = 'All') =>
  useQuery({ queryKey: ['assets', filter], queryFn: () => commands.listAssets(filter) });

export const useImportImages = () =>
  useCoreMutation((paths: string[]) => commands.importImages(paths), [['assets']]);

/** URL the webview can load for a file inside the campaign folder. */
export const thumbUrl = (asset: Asset) => convertFileSrc(asset.thumb256);
