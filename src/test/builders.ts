import type {
  Asset_Serialize,
  Entity_Serialize,
  EntitySummary_Serialize,
  Folder_Serialize,
} from '../bindings';

let counter = 0;
const nextId = (prefix: string) => `${prefix}${++counter}`;

export function noteBuilder(overrides: Partial<Entity_Serialize> = {}): Entity_Serialize {
  return {
    id: nextId('n'),
    type: 'note',
    name: 'Harbor rumours',
    imageAssetId: null,
    body: null,
    bodyText: null,
    data: { type: 'note' },
    links: [],
    folderId: null,
    favorite: false,
    sort: null,
    deletedAt: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

export function folderBuilder(overrides: Partial<Folder_Serialize> = {}): Folder_Serialize {
  return {
    id: nextId('f'),
    scope: 'note',
    name: 'Folder',
    parentId: null,
    sort: null,
    ...overrides,
  };
}

export function assetBuilder(overrides: Partial<Asset_Serialize> = {}): Asset_Serialize {
  const id = overrides.id ?? nextId('a');
  return {
    id,
    sha256: `${id}`.padEnd(64, '0'),
    fileName: `${id}.png`,
    mime: 'image/png',
    width: 768,
    height: 1024,
    createdAt: '2026-01-01T00:00:00Z',
    usedBy: 0,
    sizeBytes: 214 * 1024,
    path: `/c/assets/${id}.png`,
    thumb256: `/c/assets/thumbs/${id}_256.webp`,
    thumb768: `/c/assets/thumbs/${id}_768.webp`,
    ...overrides,
  };
}

export const summaryOf = ({
  id,
  type,
  name,
  imageAssetId,
  folderId,
  favorite,
  sort,
  data,
  deletedAt,
  updatedAt,
}: Entity_Serialize): EntitySummary_Serialize => ({
  id,
  type,
  name,
  imageAssetId,
  folderId,
  favorite,
  sort,
  data,
  deletedAt,
  updatedAt,
});
