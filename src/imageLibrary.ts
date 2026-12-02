import JSZip from 'jszip';
import catalog from './content/catalog.json';

const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  avif: 'image/avif', gif: 'image/gif', bmp: 'image/bmp', dds: 'application/octet-stream',
};
const basename = (path: string) => path.split(/[\\/]/).at(-1) ?? '';
const packs = new Map(catalog.packs.map((pack) => [pack.id, pack.folder]));

export interface ImageSource {
  path: string;
  read: () => Promise<Blob>;
}

export function imageKey(path: string | undefined): string {
  return basename(path ?? '').replace(/\.[a-z0-9]+$/i, '').toLowerCase();
}

const tokens = new Map(catalog.tokens.map((token) => [token.id, token]));
export const tokenImage = (id: string): string => tokens.get(id)?.image ?? id;
const portraitName: Record<string, string> = {
  DephinaBell: 'DelphiniaBell', ElliHorowitz: 'EllieHorowitz', TheVeiledKing: 'VeiledKing',
  DoctorRoseBarnett: 'DrRoseBarnett', NaomiOBannion: 'NaomiOBanion', ZadocAllen: 'ZadokAllen',
  DotFisher: 'DorothyDotRushford', Cat: 'Cat_Brown', Dog: 'Dog_Brown',
};

const aliases = new Map(catalog.tokens.map((token) => {
  const person = token.id.slice(5);
  const color = /^(White|Grey|Green|Red|Purple|Orange|Blue|Yellow|Pink|Cyan)(Woman|Man)$/.exec(person);
  const portrait = color
    ? (color[2] === 'Woman' ? 'Female' : 'Male') + '_' + ({ Grey: 'Black', Cyan: 'Teal' }[color[1]] ?? color[1])
    : portraitName[person] ?? person;
  return [imageKey(tokenImage(token.id)), imageKey('Person_' + portrait)];
}));

export function imageUrl(urls: Record<string, string>, path: string | undefined): string | undefined {
  const key = imageKey(path);
  const alias = aliases.get(key);
  return urls[key] || (alias ? urls[alias] : undefined);
}

const groups = [
  { label: 'Тайлы', items: catalog.tiles },
  { label: 'Монстры', items: catalog.monsters },
  { label: 'Предметы', items: catalog.items },
  { label: 'Жетоны и персонажи', items: catalog.tokens },
];

export function imageCoverage(urls: Record<string, string>, owned: string[]) {
  return groups.map(({ label, items }) => {
    const available = items.filter((item) => owned.includes(item.pack));
    const missing = available.filter((item) => !imageUrl(urls, item.image)).map((item) => item.name);
    return { label, total: available.length, loaded: available.length - missing.length, missing };
  });
}

const atlasTokens = catalog.tokens.filter((token) => token.atlas !== undefined);
const wanted = new Set([
  ...groups.flatMap(({ items }) => items.map((item) => imageKey(item.image))),
  ...aliases.values(),
  ...atlasTokens.map((token) => imageKey(token.atlas!.image)),
]);

export const isNameFile = (path: string): boolean => /^Localization[^\d]*\.txt$/i.test(basename(path));

export function isResource(path: string): boolean {
  const ext = path.split('.').at(-1)?.toLowerCase() ?? '';
  return isNameFile(path) || (Object.hasOwn(IMAGE_TYPES, ext) && wanted.has(imageKey(path)));
}

export async function archiveImageSources(buffer: ArrayBuffer): Promise<ImageSource[]> {
  const zip = await JSZip.loadAsync(buffer);
  return Object.values(zip.files).filter((entry) => !entry.dir && isResource(entry.name)).map((entry) => ({
    path: entry.name,
    read: async () => {
      const ext = entry.name.split('.').at(-1)?.toLowerCase() ?? '';
      return new Blob([await entry.async('arraybuffer')], { type: IMAGE_TYPES[ext] ?? 'text/plain' });
    },
  }));
}

export async function folderImageSources(root: FileSystemDirectoryHandle): Promise<ImageSource[]> {
  const sources: ImageSource[] = [];
  async function walk(dir: FileSystemDirectoryHandle, path: string) {
    for await (const entry of dir.values()) {
      const childPath = path + '/' + entry.name;
      if (entry.kind === 'directory') {
        if (!/^(download|editor|save|audio|fonts)$/i.test(entry.name)) await walk(entry as FileSystemDirectoryHandle, childPath);
      } else if (isResource(childPath)) {
        const file = entry as FileSystemFileHandle;
        sources.push({ path: childPath, read: () => file.getFile() });
      }
    }
  }
  await walk(root, root.name);
  return sources;
}

export function fileImageSources(files: FileList | File[]): ImageSource[] {
  return Array.from(files, (file) => ({ path: file.webkitRelativePath || file.name, read: async () => file }))
    .filter((entry) => isResource(entry.path));
}

type AtlasToken = typeof atlasTokens[number];
export function atlasGroups(sources: ImageSource[]): Map<ImageSource, AtlasToken[]> {
  const groups = new Map<ImageSource, AtlasToken[]>();
  for (const token of atlasTokens) {
    const key = imageKey(token.atlas!.image);
    const candidates = sources.filter((source) => imageKey(source.path) === key);
    const pack = packs.get(token.pack);
    const source = candidates.find(({ path }) => path.toLowerCase().split(/[\\/]/).includes(pack ?? '')) ??
      candidates.find(({ path }) => !path.toLowerCase().split(/[\\/]/).includes('base')) ??
      candidates[0];
    if (source) groups.set(source, [...(groups.get(source) ?? []), token]);
  }
  return groups;
}

export function isAtlas(path: string): boolean {
  return /spriteatlas/i.test(imageKey(path));
}

export async function cropAtlas(file: Blob, tokens: AtlasToken[]): Promise<Map<string, Blob>> {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const cropped = new Map<string, Blob>();
    if (!ctx) return cropped;
    for (const token of tokens) {
      const { x, y, width, height } = token.atlas!;
      const top = bitmap.height - y - height;
      if (x < 0 || top < 0 || width < 1 || height < 1 || x + width > bitmap.width || top + height > bitmap.height) continue;
      canvas.width = width;
      canvas.height = height;
      ctx.drawImage(bitmap, x, top, width, height, 0, 0, width, height);
      const portrait = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (portrait) cropped.set(imageKey(token.image), portrait);
    }
    return cropped;
  } finally {
    bitmap.close();
  }
}
