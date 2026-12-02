import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import catalog from './content/catalog.json';
import { archiveImageSources, atlasGroups, imageCoverage, imageKey, imageUrl, tokenImage } from './imageLibrary';
import { tokenLabel } from './ui/labels';

describe('the game-resource catalog', () => {
  it('uses the installed art when a character is missing an individually declared image', () => {
    expect(tokenImage('TokenBruceDarzi')).toBe('TokenBruceDarzi');
    expect(imageUrl({ 'unrelated': '' }, 'TokenBruceDarzi')).toBeUndefined();
    expect(imageUrl({ 'unrelated': '', person_brucedarzi: 'portrait' }, 'TokenBruceDarzi')).toBe('portrait');
    expect(imageUrl({ tokenbrucedarzi: 'counter', person_brucedarzi: 'portrait' }, 'TokenBruceDarzi')).toBe('counter');
    expect(imageUrl({ person_delphiniabell: 'portrait' }, tokenImage('TokenDephinaBell'))).toBe('portrait');
    expect(imageUrl({ monster_star_vampire: 'monster' }, tokenImage('TokenStarVampire'))).toBe('monster');
  });

  it('reports coverage by catalog component, including missing chips', () => {
    const coverage = imageCoverage({ person_brucedarzi: 'portrait' }, ['BtT']);
    expect(coverage.find((group) => group.label === 'Жетоны и персонажи')).toMatchObject({ loaded: 1, total: 8 });
  });

  it('resolves each map mark to its own art and a Russian label', () => {
    const marks = [
      ['TokenRift', 'rift_token', 'Разлом'],
      ['TokenWater', 'water_token', 'Вода'],
      ['TokenOvergrowth', 'overgrowth_token', 'Заросли'],
      ['TokenRubble', 'rubble_token', 'Завал'],
    ];
    const urls = Object.fromEntries(marks.map(([, key]) => [key, 'blob:' + key]));
    for (const [id, key, label] of marks) {
      expect(imageUrl(urls, tokenImage(id))).toBe('blob:' + key);
      expect(tokenLabel(id)).toBe(label);
    }
  });

  it('has a Russian display label for every token and a localization key for every item', () => {
    for (const token of catalog.tokens) expect(tokenLabel(token.id), token.id).toMatch(/[А-Яа-яЁё]/);
    for (const item of catalog.items) expect(item.nameKey, item.id).toBeTruthy();
  });

  it('prefers the source atlas for each character’s pack regardless of ZIP order', () => {
    const read = async () => new Blob();
    const base = { path: 'program/MoM/base/img/SpriteAtlasTexture-token.png', read };
    const btt = { path: 'program/MoM/btt/img/SpriteAtlasTexture-token.png', read };
    const soa = { path: 'program/MoM/soa/img/SpriteAtlasTexture-token.png', read };
    const groups = atlasGroups([base, soa, btt]);
    expect(groups.get(btt)?.map((token) => token.id)).toContain('TokenBruceDarzi');
    expect(groups.get(soa)?.map((token) => token.id)).toContain('TokenSadieSheldon');
  });

  it('finds known resources and preserves nested paths inside a ZIP', async () => {
    const zip = new JSZip();
    zip.file('MoM/import/img/Person_BruceDarzi.png', new Uint8Array([1, 2, 3]));
    zip.file('MoM/import/text/Localization_ru.txt', 'KEY,Russian');
    zip.file('Valkyrie_Data/StreamingAssets/content/MoM/btt/img/SpriteAtlasTexture-token.png', new Uint8Array([4]));
    zip.file('Valkyrie_Download/notes.png', new Uint8Array([5]));
    const sources = await archiveImageSources(await zip.generateAsync({ type: 'arraybuffer' }));
    expect(sources.map((source) => imageKey(source.path))).toEqual(['person_brucedarzi', 'localization_ru', 'spriteatlastexture-token']);
    expect(new Uint8Array(await (await sources[0].read()).arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(sources[2].path).toContain('/btt/img/');
  });
});
