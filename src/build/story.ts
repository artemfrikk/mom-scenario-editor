import type { Outcome, Piece, Project } from './project';

export interface StoryLocation {
  chapter: number;
  step: 'map' | 'threat' | 'endings';
  piece?: string;
}

interface StoryAction {
  id: string;
  label: string;
  location: StoryLocation;
  conditions: string[];
}

interface MarkUse extends StoryAction {
  use: 'lock' | 'text';
}

interface StoryMark {
  id: string;
  label: string;
  setBy: StoryAction[];
  usedBy: MarkUse[];
}

type EndingKind = 'win' | 'lose';

interface StoryEnding {
  kind: EndingKind;
  text: string;
  next?: number;
  missing?: string;
  triggers: StoryAction[];
}

interface StoryChapter {
  title: string;
  reachable: boolean;
  endings: StoryEnding[];
}

const endingKinds: EndingKind[] = ['win', 'lose'];

export function storyOverview(chapters: Project[], pieceName: (piece: Piece) => string = (piece) => piece.title || piece.look || piece.id) {
  const chapterIds = new Map(chapters.map((chapter, index) => [chapter.chapter ?? (index === 0 ? 'ch1' : undefined), index]));
  const marks = new Map<string, StoryMark>();
  const markOf = (id: string) => {
    let mark = marks.get(id);
    if (!mark) {
      mark = { id, label: id, setBy: [], usedBy: [] };
      marks.set(id, mark);
    }
    return mark;
  };
  for (const chapter of chapters) {
    for (const mark of chapter.marks ?? []) markOf(mark.id).label = mark.label.trim() || mark.id;
  }

  const overview: StoryChapter[] = chapters.map((chapter, index) => {
    const pieces = new Map(chapter.pieces.map((piece) => [piece.id, piece]));
    const wins: StoryAction[] = [];
    const losses: StoryAction[] = [];
    const describeNeed = (need: string): string => {
      if (need.startsWith('%')) return markOf(need.slice(1)).label;
      const [pieceId, choiceId] = need.split('.');
      const piece = pieces.get(pieceId);
      if (!piece) return need;
      const choice = piece.outcome.choices?.find((answer) => answer.id === choiceId);
      return choice?.label.trim() ? `${pieceName(piece)} → «${choice.label.trim()}»` : pieceName(piece);
    };
    const condition = (action: StoryAction, use: MarkUse['use'], id: string, needs: string[]) => {
      for (const need of new Set(needs)) {
        if (need.startsWith('%')) {
          markOf(need.slice(1)).usedBy.push({ ...action, id, use, conditions: needs.map(describeNeed) });
        }
      }
    };
    const record = (action: StoryAction, outcome: Outcome) => {
      for (const mark of new Set(outcome.remember ?? [])) markOf(mark).setBy.push(action);
      for (const alternate of outcome.ifs ?? []) {
        if (alternate.text.trim()) condition(action, 'text', `${action.id}.${alternate.id}`, alternate.needs);
      }
      if (outcome.win) wins.push(action);
    };

    for (const piece of chapter.pieces) {
      if (piece.kind === 'start' || piece.kind === 'mark') continue;
      const label = pieceName(piece);
      const id = `${index}:${piece.id}`;
      const location: StoryLocation = { chapter: index, step: 'map', piece: piece.id };
      const needs = piece.outcome.lock?.needs ?? [];
      const conditions = needs.map(describeNeed);
      const action = { id, label, location, conditions };
      condition(action, 'lock', id, needs);
      const choices = piece.outcome.choices?.filter((choice) => choice.label.trim()) ?? [];
      if (choices.length) {
        for (const choice of choices) record({ ...action, id: `${id}.${choice.id}`, label: `${label} → «${choice.label.trim()}»` }, choice.outcome);
      } else {
        const extra = piece.outcome.puzzle ? 'Решить головоломку' : piece.outcome.test ? 'Пройти проверку' : '';
        record({ ...action, conditions: extra ? [...conditions, extra] : conditions }, piece.outcome);
      }
    }

    const threat: StoryLocation = { chapter: index, step: 'threat' };
    for (const event of chapter.timeline ?? []) {
      const label = `Событие раунда ${event.round}`;
      const conditions = chapter.mythos?.adapt ? ['Раунд зависит от числа сыщиков'] : [];
      const action = { id: `${index}:${event.id}`, label, location: threat, conditions };
      record(action, event.outcome);
      if (event.lose) losses.push(action);
    }
    for (const event of chapter.mythos?.own ?? []) {
      if (!event.outcome.text.trim() && !event.outcome.test) continue;
      const label = event.from > 1 ? `Событие мифа с раунда ${event.from}` : 'Событие мифа';
      const conditions = event.outcome.test ? ['Пройти проверку'] : [];
      record({ id: `${index}:${event.id}`, label, location: threat, conditions }, event.outcome);
    }

    const endings = endingKinds.map((kind) => {
      const target = chapter.next?.[kind];
      const next = target ? chapterIds.get(target) : undefined;
      return {
        kind,
        text: kind === 'win' ? chapter.winText : chapter.loseText,
        next,
        missing: next === undefined ? target : undefined,
        triggers: kind === 'win' ? wins : [{ id: `${index}:eliminated`, label: 'Выбыли все сыщики', location: { chapter: index, step: 'endings' } as const, conditions: [] }, ...losses],
      };
    });
    const title = chapter.chapterTitle?.trim() || (chapters.length === 1 && chapter.title.trim()) || `Глава ${index + 1}`;
    return { title, endings, reachable: false };
  });

  const pending = overview.length ? [0] : [];
  while (pending.length) {
    const chapter = overview[pending.pop()!];
    if (chapter.reachable) continue;
    chapter.reachable = true;
    for (const ending of chapter.endings) {
      if (ending.next !== undefined) pending.push(ending.next);
    }
  }
  return { chapters: overview, marks: [...marks.values()], imported: chapters.some((chapter) => !!chapter.raw) };
}
