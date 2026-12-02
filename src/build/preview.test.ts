import { describe, expect, it } from 'vitest';
import { newScenario } from '../format/scenario';
import { scenarioToFiles } from '../format/valkyrie';
import { choose, newGame } from '../model/game';
import { continuePreview, rootChapter } from './preview';

const rng = () => 0;

describe('campaign preview', () => {
  it('only follows the chapter when it is the selected button target', () => {
    const root = newScenario('Russian');
    root.components[0].data.event1 = 'EventClue ch2/quest.ini';
    const clue = { name: 'EventClue', type: 'Event' as const, source: 'events.ini', data: { buttons: '1' } as Record<string, string> };
    root.components.push(clue);
    root.texts.Russian['EventClue.text'] = 'Где искать улику.';

    const press = (random = rng) => choose(root, newGame(root, ['Ада'], rng), 1, random);
    expect(press().current).toBe('EventClue');
    expect(press().chapterTarget).toBeNull();
    root.components[0].data.randomevents = 'true';
    expect(press(() => 0.99).chapterTarget).toBe('ch2/quest.ini');
    root.components[0].data.randomevents = 'false';
    clue.data.vartests = 'VarOperation:%locked,==,1';
    expect(press().chapterTarget).toBe('ch2/quest.ini');
  });

  it('starts the linked chapter with the same investigators and campaign variables during its opening event', () => {
    const root = newScenario('Russian');
    root.components[0].data.event1 = 'ch2/quest.ini';
    root.components[0].data.operations = '%helped,=,1 $%key,=,2 clue,=,3';
    const second = newScenario('Russian');
    second.components[0].data.vartests = 'VarOperation:%helped,==,1 VarOperation:$%key,==,2';
    const secondFiles = scenarioToFiles(second);
    for (const [name, bytes] of Object.entries(secondFiles)) root.assets['ch2/' + name] = bytes;
    const chapter = rootChapter(root);
    const first = newGame(root, ['Ада'], rng);
    const pending = choose(root, first, 1, rng);

    const next = continuePreview(root, { chapter, game: pending }, rng);
    expect(next.chapter.path).toBe('ch2/quest.ini');
    expect(next.game.heroes).toEqual(['Ада']);
    expect(next.game.vars).toMatchObject({ '%helped': 1, '$%key': 2, '#round': 1 });
    expect(next.game.vars.clue).toBeUndefined();
    expect(next.game.current).toBe('EventStart');
    expect(next.game.ended).toBe(false);
  });

  it('opens relative chapter links and reports a missing chapter without discarding the current state', () => {
    const root = newScenario('Russian');
    root.components[0].data.event1 = 'series/ch2/quest.ini';
    const second = newScenario('Russian');
    second.components[0].data.event1 = '../ch3/quest.ini';
    const third = newScenario('Russian');
    third.components[0].data.event1 = '../ch4/quest.ini';
    for (const [folder, s] of Object.entries({ 'series/ch2/': second, 'series/ch3/': third })) {
      for (const [name, bytes] of Object.entries(scenarioToFiles(s))) root.assets[folder + name] = bytes;
    }

    let frame = { chapter: rootChapter(root), game: newGame(root, ['Ада'], rng) };
    const press = () => {
      frame = continuePreview(root, { ...frame, game: choose(frame.chapter.scenario, frame.game, 1, rng) }, rng);
    };
    press();
    expect(frame.chapter.path).toBe('series/ch2/quest.ini');
    press();
    expect(frame.chapter.path).toBe('series/ch3/quest.ini');
    press();
    expect(frame.chapter.path).toBe('series/ch3/quest.ini');
    expect(frame.game.log.at(-1)).toContain('../ch4/quest.ini');
    expect(frame.game.ended).toBe(true);
  });
});
