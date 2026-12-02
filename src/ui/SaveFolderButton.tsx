import { useEffect, useRef, useState } from 'react';
import { chooseFolder, savedFolder } from '../folderSave';
import './save-folder.css';

export function SaveFolderButton({
  busy, onSave,
}: {
  busy: boolean;
  onSave: (dir: FileSystemDirectoryHandle) => Promise<string | undefined>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [folder, setFolder] = useState<FileSystemDirectoryHandle>();
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
  const locked = busy || picking;

  useEffect(() => {
    let active = true;
    void savedFolder().then((dir) => { if (active && dir) setFolder(dir); });
    return () => { active = false; };
  }, []);

  const pick = async () => {
    setPicking(true);
    setError('');
    try {
      const selected = await chooseFolder();
      if (selected) setFolder(selected);
    } catch (reason) {
      setError('Не удалось выбрать папку. ' + (reason instanceof Error ? reason.message : String(reason)));
    } finally {
      setPicking(false);
    }
  };

  return (
    <>
      <button className="ghost" title="Сохранить в папку Valkyrie" aria-label="Сохранить в папку Valkyrie" disabled={busy} onClick={() => {
        setError('');
        dialog.current?.showModal();
      }}>
        📁<span className="tl"> В Valkyrie</span>
      </button>
      <dialog ref={dialog} className="folder-save" aria-labelledby="folder-save-title" onCancel={(event) => { if (locked) event.preventDefault(); }}>
        <h2 id="folder-save-title">Сохранить в папку Valkyrie</h2>
        <p>Выберите папку <code>Valkyrie\Download</code>, из которой Valkyrie загружает сценарии.</p>
        {folder && <p>Выбрана папка <b>{folder.name}</b>. При замене файла предыдущая версия останется в <code>_editor-backups</code>.</p>}
        {error && <p role="alert">{error}</p>}
        <div className="row">
          <button type="button" className="ghost" disabled={locked} onClick={() => dialog.current?.close()}>Закрыть</button>
          <button type="button" className={folder ? '' : 'primary'} disabled={locked} onClick={pick}>
            {picking ? 'Выбор папки…' : folder ? 'Сменить папку…' : 'Выбрать папку…'}
          </button>
          {folder && (
            <button type="button" className="primary" disabled={locked} onClick={async () => {
              setError('');
              const reason = await onSave(folder);
              if (reason) setError(reason);
              else dialog.current?.close();
            }}>
              {busy ? 'Сохраняю…' : 'Сохранить'}
            </button>
          )}
        </div>
      </dialog>
    </>
  );
}
