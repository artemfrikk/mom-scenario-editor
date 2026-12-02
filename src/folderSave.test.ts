import { describe, expect, it } from 'vitest';
import { writeScenarioToFolder } from './folderSave';

function directory() {
  const files = new Map<string, Blob>();
  const fail = new Set<string>();
  const handle = (prefix = ''): FileSystemDirectoryHandle => ({
    name: 'Download',
    getDirectoryHandle: async (name: string) => handle(prefix + name + '/'),
    getFileHandle: async (name: string, options?: { create?: boolean }) => {
      const path = prefix + name;
      if (!files.has(path) && !options?.create) throw new DOMException('Missing file', 'NotFoundError');
      return {
        getFile: async () => files.get(path),
        createWritable: async () => {
          let pending: Blob;
          return {
            write: async (contents: Blob) => {
              if (fail.has(prefix || path)) throw new Error('Write failed');
              pending = contents;
            },
            close: async () => files.set(path, pending),
            abort: async () => undefined,
          };
        },
      };
    },
  }) as unknown as FileSystemDirectoryHandle;
  return { dir: handle(), files, fail };
}

describe('saving to the Valkyrie folder', () => {
  it('creates a recovery copy for each replacement', async () => {
    const { dir, files } = directory();
    const name = 'test.valkyrie';
    await expect(writeScenarioToFolder(dir, name, new Blob(['one']))).resolves.toEqual({});
    const { backup: first } = await writeScenarioToFolder(dir, name, new Blob(['two']));
    const { backup: second } = await writeScenarioToFolder(dir, name, new Blob(['three']));
    expect(first).not.toBe(second);
    expect(await files.get(first!)?.text()).toBe('one');
    expect(await files.get(second!)?.text()).toBe('two');
    expect(await files.get(name)?.text()).toBe('three');
  });

  it('leaves the existing scenario alone if the recovery copy cannot be written', async () => {
    const { dir, files, fail } = directory();
    const name = 'test.valkyrie';
    files.set(name, new Blob(['original']));
    fail.add('_editor-backups/');
    await expect(writeScenarioToFolder(dir, name, new Blob(['replacement']))).rejects.toThrow('Write failed');
    expect(await files.get(name)?.text()).toBe('original');
  });
});
