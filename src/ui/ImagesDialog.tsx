import { useMemo, useRef, useState } from 'react';
import { ALL_PACKS } from '../build/owned';
import { imageCoverage } from '../imageLibrary';
import { canPickFolder, importPath, pickFolder, useImages, valkyrieRoot } from '../images';
import { useImagesDialog } from './imagesDialogStore';

export function ImagesButton() {
  const status = useImages((s) => s.status);
  const count = useImages((s) => s.count);
  const found = useImages((s) => s.found);
  const show = useImagesDialog((s) => s.show);
  if (status === 'loading') return <button onClick={show} aria-label="Загрузка ресурсов">🖼<span className="tl"> Загрузка ресурсов</span><span className="resource-count"> {found}</span></button>;
  return (
    <button className={count ? 'ghost' : ''} onClick={show} title="Подключить картинки и названия игровых компонентов" aria-label="Игровые ресурсы">
      🖼<span className="tl">{count ? ' Ресурсы' : ' Подключить ресурсы'}</span>{count > 0 && <span className="resource-count"> {count}</span>}
    </button>
  );
}

export function ImagesDialog({ auto }: { auto: boolean }) {
  const status = useImages((s) => s.status);
  const found = useImages((s) => s.found);
  const error = useImages((s) => s.error);
  const urls = useImages((s) => s.urls);
  const fromFiles = useImages((s) => s.fromFiles);
  const fromArchive = useImages((s) => s.fromArchive);
  const open = useImagesDialog((s) => s.open);
  const dismissed = useImagesDialog((s) => s.dismissed);
  const hide = useImagesDialog((s) => s.hide);
  const show = useImagesDialog((s) => s.show);
  const archive = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const [root, setRoot] = useState(valkyrieRoot);
  const imgPath = importPath(root);
  const coverage = useMemo(() => imageCoverage(urls, ALL_PACKS), [urls]);
  const loading = status === 'loading';
  const visible = open || (auto && status === 'none' && !dismissed);
  if (!visible) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(imgPath);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // The path can also be selected and copied manually.
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal settings" role="dialog" aria-modal="true" aria-labelledby="resource-dialog-title">
        <h2 id="resource-dialog-title">Игровые ресурсы</h2>
        <p>Откройте ZIP или выберите папку с распакованными файлами. Редактор сохранит изображения и названия в этом браузере.</p>
        <div className="row">
          <button className="primary" disabled={loading} onClick={() => archive.current?.click()}>Открыть ZIP</button>
          <button disabled={loading} onClick={() => folder.current?.click()}>Выбрать папку с ресурсами</button>
        </div>
        <input ref={archive} type="file" accept=".zip,application/zip" hidden onChange={(e) => {
          const selected = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (selected) {
            show();
            void fromArchive(selected);
          }
        }} />
        <input
          ref={folder}
          type="file"
          multiple
          // @ts-expect-error webkitdirectory is supported by browsers but missing from React's types
          webkitdirectory=""
          hidden
          onChange={(e) => {
            const files = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = '';
            if (files.length) {
              show();
              void fromFiles(files);
            }
          }}
        />
        <p role="status" aria-live="polite">
          {loading ? 'Загружаю изображения: ' + found : 'Подключено изображений по каталогу'}
        </p>
        <ul>
          {coverage.map(({ label, loaded, total }) => <li key={label}>{label} — {loaded} из {total}</li>)}
        </ul>
        {!loading && status === 'ready' && coverage.some((group) => group.missing.length) && (
          <details>
            <summary>Каких изображений не хватает</summary>
            {coverage.filter((group) => group.missing.length > 0).map(({ label, missing }) => (
              <p className="hint" key={label}><b>{label}</b> {missing.join(', ')}</p>
            ))}
          </details>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <details>
          <summary>Подключить файлы из установленной Valkyrie</summary>
          <p>В папке данных Valkyrie выберите <code>MoM\\import</code>. Для жетонов и персонажей также подключите
            <code> Valkyrie_Data\\StreamingAssets\\content\\MoM</code> из папки программы. Редактор объединит обе папки.</p>
          <label>
            Папка данных Valkyrie
            <input value={root} onChange={(e) => setRoot(e.target.value)} />
          </label>
          <div className="path">
            <code>{imgPath}</code>
            <button className="small" onClick={() => void copy()}>{copied ? 'Скопировано' : 'Копировать путь'}</button>
          </div>
          {canPickFolder() && (
            <button disabled={loading} onClick={() => { show(); void pickFolder(); }}>Открыть каталог Valkyrie</button>
          )}
        </details>
        <div className="row" style={{ marginTop: 16 }}>
          <button className="auto ghost" onClick={hide}>Закрыть</button>
        </div>
      </div>
    </div>
  );
}
