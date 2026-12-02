// Saving straight into a folder of the person's choice (for example the one Valkyrie reads scenarios from).
// Chrome and Edge only; the folder handle is remembered in the browser, so the choice is made once.

import { del, get, set } from 'idb-keyval';

const KEY = 'mse-save-folder';

interface Handle extends FileSystemDirectoryHandle {
  queryPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>;
}

export const canSaveToFolder = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

export async function savedFolder(): Promise<FileSystemDirectoryHandle | undefined> {
  try {
    return await get<FileSystemDirectoryHandle>(KEY);
  } catch {
    return undefined;
  }
}

export async function forgetFolder(): Promise<void> {
  await del(KEY).catch(() => {});
}

// Returns null when the person cancels the dialog.
export async function chooseFolder(): Promise<FileSystemDirectoryHandle | null> {
  const w = window as unknown as { showDirectoryPicker: (o?: { id?: string; mode?: string }) => Promise<FileSystemDirectoryHandle> };
  try {
    const dir = await w.showDirectoryPicker({ id: 'valkyrie-quests', mode: 'readwrite' });
    await set(KEY, dir).catch(() => {});
    return dir;
  } catch (e) {
    if ((e as DOMException).name === 'AbortError') return null;
    throw e;
  }
}

// Call while the click can still grant permission, before building the scenario ZIP.
export async function requestFolderAccess(dir: FileSystemDirectoryHandle): Promise<boolean> {
  const h = dir as Handle;
  const options = { mode: 'readwrite' } as const;
  return (await h.queryPermission?.(options)) === 'granted' || (await h.requestPermission?.(options)) === 'granted';
}

async function writeFile(file: FileSystemFileHandle, contents: Blob) {
  const stream = await file.createWritable();
  try {
    await stream.write(contents);
    await stream.close();
  } catch (error) {
    await stream.abort().catch(() => {});
    throw error;
  }
}

const BACKUPS = '_editor-backups';

export async function writeToFolder(dir: FileSystemDirectoryHandle, name: string, blob: Blob): Promise<boolean> {
  if (!(await requestFolderAccess(dir))) return false;
  await writeFile(await dir.getFileHandle(name, { create: true }), blob);
  return true;
}

export async function writeScenarioToFolder(dir: FileSystemDirectoryHandle, name: string, blob: Blob): Promise<{ backup?: string }> {
  const write = async () => {
    const existing = await dir.getFileHandle(name).catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'NotFoundError') return undefined;
      throw error;
    });
    let backup: string | undefined;
    if (existing) {
      const previous = await existing.getFile();
      const backups = await dir.getDirectoryHandle(BACKUPS, { create: true });
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupName = `${name}.${timestamp}.${crypto.randomUUID().slice(0, 8)}.bak`;
      await writeFile(await backups.getFileHandle(backupName, { create: true }), previous);
      backup = `${BACKUPS}/${backupName}`;
    }
    const target = existing ?? await dir.getFileHandle(name, { create: true });
    try {
      await writeFile(target, blob);
    } catch (error) {
      if (!existing) await dir.removeEntry(name).catch(() => {});
      throw error;
    }
    return backup ? { backup } : {};
  };
  const locks = globalThis.navigator?.locks;
  return locks ? locks.request(`mse-write:${dir.name}/${name.toLowerCase()}`, write) : write();
}
