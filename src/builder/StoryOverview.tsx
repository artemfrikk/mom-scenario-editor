import { useEffect, useMemo, useRef } from 'react';
import { useBuilder, type Step } from '../build/store';
import { storyOverview, type StoryLocation } from '../build/story';
import { plainText } from '../ui/options';
import { kindInfo, monsterTitle, tokenTitle } from './names';
import './story-overview.css';

type Navigate = (chapter: number, step: Step, piece?: string) => void;

const pieceName: NonNullable<Parameters<typeof storyOverview>[1]> = (piece) => {
  if (piece.title.trim()) return piece.title.trim();
  if (piece.kind === 'monster') return monsterTitle(piece.look);
  return piece.look ? tokenTitle(piece.look) : kindInfo(piece.kind).title;
};

function Action({ label, location, conditions, navigate }: {
  label: string;
  location: StoryLocation;
  conditions: string[];
  navigate: Navigate;
}) {
  return (
    <div className="story-overview-action">
      <button type="button" className="story-overview-link" onClick={() => navigate(location.chapter, location.step, location.piece)}>{label}</button>
      {conditions.length > 0 && <span className="hint">При условии «{conditions.join('» и «')}»</span>}
    </div>
  );
}

export function StoryOverview({ onNavigate }: { onNavigate: Navigate }) {
  const project = useBuilder((s) => s.project);
  const chapters = useBuilder((s) => s.chapters);
  const chapter = useBuilder((s) => s.chapter);
  const heading = useRef<HTMLHeadingElement>(null);
  const story = useMemo(() => {
    const active = chapters.length ? chapters.map((saved, index) => index === chapter ? project : saved) : [project];
    return storyOverview(active, pieceName);
  }, [project, chapters, chapter]);
  useEffect(() => heading.current?.focus(), []);

  return (
    <div className="story-overview">
      <div className="story-overview-content">
        <h1 id="story-overview-title" ref={heading} tabIndex={-1}>Сюжет</h1>
        {story.imported && <p className="hint">Для импортированной кампании здесь видны связи, заданные в конструкторе.</p>}
        <section aria-labelledby="story-chapters-title">
          <h2 id="story-chapters-title">Главы и финалы</h2>
          <ol className="story-overview-chapters">
            {story.chapters.map((entry, chapterIndex) => (
              <li key={chapterIndex} className="story-overview-chapter">
                <header className="story-overview-chapter-head">
                  <h3><button type="button" className="story-overview-link" onClick={() => onNavigate(chapterIndex, 'cover')}>{entry.title}</button></h3>
                  {story.chapters.length > 1 && chapterIndex === 0 && <span className="hint">Старт кампании</span>}
                  {!entry.reachable && <span className="story-overview-warning">Нет перехода из первой главы</span>}
                </header>
                <div className="story-overview-endings">
                  {entry.endings.map((ending) => (
                    <section key={ending.kind} className="story-overview-ending">
                      <div className="story-overview-route">
                        <h4><button type="button" className="story-overview-link" onClick={() => onNavigate(chapterIndex, 'endings')}>{ending.kind === 'win' ? 'Победа' : 'Поражение'}</button></h4>
                        <span aria-hidden="true">→</span>
                        {ending.next !== undefined
                          ? <button type="button" className="story-overview-link" aria-label={`Следующая глава: ${story.chapters[ending.next].title}`} onClick={() => onNavigate(ending.next!, 'cover')}>{story.chapters[ending.next].title}</button>
                          : <span className={ending.missing ? 'story-overview-warning' : 'hint'}>{ending.missing ? `Глава «${ending.missing}» отсутствует` : story.chapters.length > 1 ? 'Конец кампании' : 'Конец сценария'}</span>}
                      </div>
                      {ending.text.trim() && <p className="story-overview-ending-copy">{plainText(ending.text, 180)}</p>}
                      {ending.triggers.length ? (
                        <ul className="story-overview-actions" aria-label="Что приводит к финалу">
                          {ending.triggers.map((trigger) => <li key={trigger.id}><Action {...trigger} navigate={onNavigate} /></li>)}
                        </ul>
                      ) : <p className="story-overview-warning">Условие победы ещё не задано.</p>}
                    </section>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        </section>
        <section aria-labelledby="story-marks-title">
          <h2 id="story-marks-title">Решения и последствия</h2>
          {story.marks.length ? (
            <ul className="story-overview-marks">
              {story.marks.map((mark) => (
                <li key={mark.id} className="story-overview-mark">
                  <h3>{mark.label}</h3>
                  <div className="story-overview-mark-columns">
                    <div>
                      <h4>Как запоминается</h4>
                      {mark.setBy.length ? (
                        <ul className="story-overview-actions">
                          {mark.setBy.map((action) => (
                            <li key={action.id}>
                              <span className="hint">{story.chapters[action.location.chapter].title}</span>
                              <Action {...action} navigate={onNavigate} />
                            </li>
                          ))}
                        </ul>
                      ) : <p className="story-overview-warning">Ни одно действие не ставит эту отметку.</p>}
                    </div>
                    <div>
                      <h4>Что меняется</h4>
                      {mark.usedBy.length ? (
                        <ul className="story-overview-actions">
                          {mark.usedBy.map((action) => (
                            <li key={`${action.id}:${action.use}`}>
                              <span className="hint">{story.chapters[action.location.chapter].title} · {action.use === 'lock' ? 'Условие доступа' : 'Другой текст'}</span>
                              <Action {...action} navigate={onNavigate} />
                            </li>
                          ))}
                        </ul>
                      ) : <p className="hint">Отметка пока нигде не проверяется.</p>}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="hint">Чтобы решение повлияло на следующую главу, выберите на карте «Запомнить для следующих глав».</p>}
        </section>
      </div>
    </div>
  );
}
