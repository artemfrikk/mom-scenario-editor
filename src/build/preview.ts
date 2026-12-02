import { getText } from '../model/ops';
import { newGame, NO_START, type GameState, type Rng } from '../model/game';
import { defaultLanguage, type Scenario } from '../format/scenario';
import { scenarioFromFiles } from '../format/valkyrie';

export interface PreviewChapter {
  path: string;
  title: string;
  scenario: Scenario;
}

export interface PreviewFrame {
  chapter: PreviewChapter;
  game: GameState;
}

function describeChapter(path: string, scenario: Scenario): PreviewChapter {
  return { path, scenario, title: getText(scenario, defaultLanguage(scenario), 'quest.name') || path };
}

export function rootChapter(s: Scenario): PreviewChapter {
  return describeChapter('quest.ini', s);
}

function normalized(path: string): string | undefined {
  const parts: string[] = [];
  for (const part of path.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (!parts.length) return undefined;
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join('/');
}

export function previewChapter(root: Scenario, target: string, from = 'quest.ini'): PreviewChapter | undefined {
  // Valkyrie resolves chapters from the package root. Also accept an unambiguous relative link.
  const relative = /^[\\/]/.test(target) ? undefined : normalized(from.slice(0, from.lastIndexOf('/') + 1) + target);
  const candidates = new Set([normalized(target), relative]);
  const paths = Object.keys(root.assets);
  for (const candidate of candidates) {
    if (!candidate) continue;
    if (candidate.toLowerCase() === 'quest.ini') return rootChapter(root);
    const path = paths.find((p) => p.toLowerCase() === candidate.toLowerCase());
    if (!path) continue;
    const prefix = path.slice(0, path.lastIndexOf('/') + 1);
    const files = Object.fromEntries(paths.filter((p) => p.startsWith(prefix)).map((p) => [p.slice(prefix.length), root.assets[p]]));
    try {
      return describeChapter(path, scenarioFromFiles(files));
    } catch {
      return undefined;
    }
  }
}

export function continuePreview(root: Scenario, frame: PreviewFrame, rng: Rng = Math.random): PreviewFrame {
  const { game } = frame;
  if (!game.chapterTarget) return frame;
  const chapter = previewChapter(root, game.chapterTarget, frame.chapter.path);
  if (!chapter) {
    return { ...frame, game: { ...game, log: [...game.log, `Не удалось открыть главу «${game.chapterTarget}».`] } };
  }
  const carried = Object.fromEntries(Object.entries(game.vars).filter(([name]) => name.startsWith('%') || name.startsWith('$%')));
  const next = newGame(chapter.scenario, game.heroes, rng, NO_START, carried);
  return { chapter, game: { ...next, log: [...game.log, `— ${chapter.title} —`, ...next.log] } };
}
