import { describe, expect, it } from 'vitest';
import { chaptersOf } from './campaign';
import { emptyOutcome, newProject } from './project';
import { selfCheck } from './selfcheck';
import { storyOverview } from './story';

describe('the campaign story overview', () => {
  it('connects chapter endings, decisions and downstream conditions', () => {
    const story = storyOverview(chaptersOf(selfCheck()));
    const first = story.chapters[0];
    expect(first.endings[0]).toMatchObject({ kind: 'win', next: 1 });
    expect(first.endings[0].triggers.map((trigger) => trigger.label)).toContain('Культист-проверка');
    expect(first.endings[1].triggers.map((trigger) => trigger.label)).toContain('Событие раунда 15');
    expect(story.chapters[1].reachable).toBe(true);

    const butler = story.marks.find((mark) => mark.label === 'Дворецкому помогли');
    expect(butler?.setBy).toEqual([
      expect.objectContaining({ label: 'Дворецкий → «Помочь»', location: { chapter: 0, step: 'map', piece: expect.any(String) } }),
    ]);
    expect(butler?.usedBy).toEqual([
      expect.objectContaining({ label: 'Дворецкий', use: 'text', location: expect.objectContaining({ chapter: 1, step: 'map' }) }),
      expect.objectContaining({ label: 'Дверь для помогавших', use: 'lock', location: expect.objectContaining({ chapter: 1, step: 'map' }) }),
    ]);
    expect(story.chapters[1].endings[0].triggers.find((trigger) => trigger.label === 'Дверь для помогавших')?.conditions)
      .toEqual(['Дворецкому помогли']);
  });

  it('flags chapters cut off by a missing destination and marks with no source', () => {
    const first = { ...newProject(), chapter: 'ch1', next: { win: 'ch4' }, marks: [{ id: 'm1', label: 'Нет источника' }] };
    const second = {
      ...newProject(),
      chapter: 'ch2',
      next: { win: 'ch3' },
      timeline: [{ id: 'T1', round: 3, every: false, outcome: { ...emptyOutcome(), ifs: [{ id: 'i1', needs: ['%m1', '%unknown'], text: 'След' }] } }],
    };
    const third = { ...newProject(), chapter: 'ch3', next: { win: 'ch2' } };
    const disconnected = storyOverview([first, second, third]);
    expect(disconnected.chapters.map((chapter) => chapter.reachable)).toEqual([true, false, false]);
    expect(disconnected.chapters[0].endings[0]).toMatchObject({ kind: 'win', missing: 'ch4' });
    expect(disconnected.marks[0]).toMatchObject({ label: 'Нет источника', setBy: [], usedBy: [expect.objectContaining({ use: 'text' })] });
    expect(disconnected.marks[1]).toMatchObject({ label: 'unknown', setBy: [] });
    const connected = storyOverview([{ ...first, next: { win: 'ch2' } }, second, third]);
    expect(connected.chapters.map((chapter) => chapter.reachable)).toEqual([true, true, true]);
  });
});
