// Game graphics and names are imported locally and kept in the browser's private IndexedDB.
import { clear, createStore, entries, setMany } from 'idb-keyval';
import { create } from 'zustand';
import catalog from './content/catalog.json';
import { ddsToPng } from './dds';
import { parseLocalization } from './format/localization';
import {
  archiveImageSources, atlasGroups, cropAtlas, fileImageSources, folderImageSources,
  imageKey, isAtlas, isNameFile, type ImageSource,
} from './imageLibrary';

export { imageKey, imageUrl, tokenImage } from './imageLibrary';

const ROOT_KEY = 'mse-valkyrie-root';
const DEFAULT_ROOT = '%APPDATA%\\Valkyrie';

export const valkyrieRoot = (() => {
  try {
    return localStorage.getItem(ROOT_KEY) || DEFAULT_ROOT;
  } catch {
    return DEFAULT_ROOT;
  }
})();

export function importPath(root: string): string {
  const clean = root.trim().replace(/[\\/]+$/, '') || DEFAULT_ROOT;
  try {
    localStorage.setItem(ROOT_KEY, clean);
  } catch {
    // remembering is optional
  }
  return clean + '\\MoM\\import';
}

const store = createStore('mse-images', 'files');
const namesStore = createStore('mse-names', 'files');
const WANTED_KEYS = new Set([...catalog.tiles, ...catalog.monsters, ...catalog.items].map((x) => x.nameKey).filter(Boolean) as string[]);

type Names = Record<string, Record<string, string>>;
function pickNames(text: string): { language: string; names: Record<string, string> } | null {
  const file = parseLocalization(text);
  const names: Record<string, string> = {};
  for (const [k, v] of file.entries) if (WANTED_KEYS.has(k)) names[k] = v;
  return Object.keys(names).length ? { language: file.language, names } : null;
}

type Status = 'unknown' | 'none' | 'loading' | 'ready';
interface ImagesState {
  status: Status;
  urls: Record<string, string>;
  count: number;
  names: Names;
  found: number;
  error: string;
  restore: () => Promise<void>;
  fromHandle: (dir: FileSystemDirectoryHandle) => Promise<void>;
  fromFiles: (files: FileList | File[]) => Promise<void>;
  fromArchive: (file: Blob) => Promise<void>;
  forget: () => Promise<void>;
}

export const useImages = create<ImagesState>((set, get) => {
  function addUrls(blobs: Map<string, Blob>) {
    const urls = { ...get().urls };
    for (const [key, blob] of blobs) {
      if (urls[key]) URL.revokeObjectURL(urls[key]);
      urls[key] = URL.createObjectURL(blob);
    }
    return urls;
  }

  async function importSources(source: () => Promise<ImageSource[]>) {
    if (get().status === 'loading') return;
    set({ status: 'loading', error: '', found: 0 });
    const blobs = new Map<string, Blob>();
    const names: Names = { ...get().names };
    let failed = 0;
    try {
      const sources = await source();
      for (const entry of sources) {
        try {
          if (isNameFile(entry.path)) {
            const found = pickNames(await (await entry.read()).text());
            if (found) names[found.language] = { ...names[found.language], ...found.names };
            continue;
          }
          if (isAtlas(entry.path)) continue;
          const key = imageKey(entry.path);
          if (blobs.has(key)) continue;
          const file = await entry.read();
          const dds = /\.dds$/i.test(entry.path);
          const readable = dds ? await ddsToPng(file) : file;
          if (!readable?.size) {
            failed++;
            continue;
          }
          if (!dds) (await createImageBitmap(readable)).close();
          blobs.set(key, readable);
          if (blobs.size % 10 === 0) set({ found: blobs.size });
        } catch {
          failed++;
        }
      }
      for (const [atlas, tokens] of atlasGroups(sources)) {
        try {
          const cropped = await cropAtlas(await atlas.read(), tokens);
          failed += tokens.length - cropped.size;
          for (const [key, blob] of cropped) if (!blobs.has(key)) blobs.set(key, blob);
        } catch {
          failed += tokens.length;
        }
      }
    } catch (e) {
      set({ status: get().count ? 'ready' : 'none', error: 'Не удалось прочитать ресурсы. ' + (e as Error).message });
      return;
    }

    const messages: string[] = [];
    if (!blobs.size && Object.keys(names).length === Object.keys(get().names).length) {
      messages.push('Картинки игры в этих файлах не найдены.');
    }
    if (failed) messages.push('Не удалось прочитать файлов или фрагментов: ' + failed + '.');
    try {
      await Promise.all([setMany([...blobs], store), setMany(Object.entries(names), namesStore)]);
      void navigator.storage?.persist?.().catch(() => {});
    } catch {
      messages.push('Браузер не смог запомнить новые файлы. Они доступны до закрытия вкладки.');
    }
    const urls = addUrls(blobs);
    const count = Object.keys(urls).length;
    set({ status: count ? 'ready' : 'none', urls, count, names, error: messages.join(' '), found: blobs.size });
  }

  return {
    status: 'unknown',
    urls: {},
    count: 0,
    names: {},
    found: 0,
    error: '',
    restore: async () => {
      try {
        const [saved, names] = await Promise.all([entries<string, Blob>(store), entries<string, Record<string, string>>(namesStore)]);
        if (get().status !== 'unknown') return;
        const urls = addUrls(new Map(saved));
        set({ status: saved.length ? 'ready' : 'none', urls, count: saved.length, names: Object.fromEntries(names) });
      } catch {
        if (get().status === 'unknown') set({ status: 'none' });
      }
    },
    fromHandle: (root) => importSources(() => folderImageSources(root)),
    fromFiles: (files) => importSources(async () => fileImageSources(files)),
    fromArchive: (file) => importSources(async () => archiveImageSources(await file.arrayBuffer())),
    forget: async () => {
      if (get().status === 'loading') return;
      await Promise.all([clear(store), clear(namesStore)]).catch(() => {});
      for (const url of Object.values(get().urls)) URL.revokeObjectURL(url);
      set({ status: 'none', urls: {}, count: 0, names: {}, found: 0, error: '' });
    },
  };
});

export const canPickFolder = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

export async function pickFolder(id = 'valkyrie-img'): Promise<boolean> {
  const w = window as unknown as {
    showDirectoryPicker: (o?: { id?: string; mode?: string }) => Promise<FileSystemDirectoryHandle>;
  };
  try {
    const dir = await w.showDirectoryPicker({ id, mode: 'read' });
    await useImages.getState().fromHandle(dir);
    return true;
  } catch (e) {
    if ((e as DOMException).name === 'AbortError') return false;
    useImages.setState({
      error: 'Браузер не разрешил открыть папку. Выберите папку через обычное окно загрузки или откройте ZIP.',
    });
    return false;
  }
}

// Remove symbols from Valkyrie's font that browsers otherwise render as boxes.
export function localName(names: Names, key: string | undefined, language = 'Russian'): string | undefined {
  const v = key ? names[language]?.[key] : undefined;
  return v?.replace(/[\uE000-\uF8FF]|\{[a-z]+\}/g, '').replace(/\s{2,}/g, ' ').trim() || undefined;
}
