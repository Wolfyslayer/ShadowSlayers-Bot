import { useEffect, useState } from 'react';
import { exportLibraryTemplate, portableTemplateSchema, starterTemplates, templateLibraryLimit,
  type LibraryTemplate, type PortableTemplate } from '../../../packages/shared/src/template-library';
import type { ServerTemplate } from '../../../packages/shared/src/server-template';
import { apiRequest } from '../../lib/api';
import { useLocale } from '../../lib/LocaleProvider';

export function TemplateLibrary({ guildId, token, template, onLoad, disabled }: {
  guildId: string; token: string; template: ServerTemplate; onLoad: (template: ServerTemplate) => void; disabled: boolean;
}) {
  const { t } = useLocale();
  const [entries, setEntries] = useState<LibraryTemplate[]>();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endpoint = `/api/guild/${guildId}/template-library`;
  const full = (entries?.length ?? 0) >= templateLibraryLimit;

  useEffect(() => {
    let current = true;
    apiRequest<{ templates: LibraryTemplate[] }>(endpoint, { token })
      .then(({ templates }) => { if (current) setEntries(templates); })
      .catch(error => { if (current) setError(error instanceof Error ? error.message : 'Unable to load template library'); });
    return () => { current = false; };
  }, [endpoint, token]);

  async function save(source: unknown) {
    const parsed = portableTemplateSchema.safeParse(source);
    if (!parsed.success) {
      setError('Invalid portable template.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { entry } = await apiRequest<{ entry: LibraryTemplate }>(endpoint, {
        method: 'POST', token, body: parsed.data,
      });
      setEntries(current => [...(current ?? []), entry]);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to save library template');
    } finally {
      setBusy(false);
    }
  }

  async function importFile(file?: File) {
    if (!file) return;
    if (file.size > 64 * 1024) {
      setError('Invalid portable template.');
      return;
    }
    try {
      await save(JSON.parse(await file.text()));
    } catch {
      setError('Invalid portable template.');
    }
  }

  function download(entry: LibraryTemplate) {
    const portable = exportLibraryTemplate(entry);
    const url = URL.createObjectURL(new Blob([JSON.stringify(portable, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'server-template.json';
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <details className="rounded border border-white/10 p-4">
      <summary className="font-semibold">{t('Template library')}</summary>
      <fieldset disabled={disabled || busy} className="mt-4 space-y-3">
        <h3 className="font-semibold">{t('Starter templates')}</h3>
        <div className="flex flex-wrap gap-2">
          {starterTemplates.map(entry => (
            <button type="button" className="ss-button-secondary" key={entry.name}
              onClick={() => onLoad(entry.template)}>{t(entry.name)}</button>
          ))}
        </div>
        <h3 className="font-semibold">{t('Saved templates')}</h3>
        <ul className="space-y-2">
          {entries?.map(entry => (
            <li className="flex flex-wrap items-center gap-2" key={entry.id}>
              <span className="mr-auto">{entry.name}</span>
              <button type="button" className="ss-button-secondary" onClick={() => onLoad(entry.template)}>{t('Load into draft')}</button>
              <button type="button" className="ss-button-secondary" disabled={full}
                onClick={() => void save({ ...exportLibraryTemplate(entry), name: `${entry.name.slice(0, 54)} (${t('Copy')})` })}>{t('Duplicate')}</button>
              <button type="button" className="ss-button-secondary" onClick={() => download(entry)}>{t('Export JSON')}</button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-end gap-2">
          <label>
            {t('Template name')}
            <input className="app-input block" value={name} maxLength={64} onChange={event => setName(event.target.value)} />
          </label>
          <button type="button" className="ss-button-primary" disabled={!entries || full || !name.trim()}
            onClick={() => void save({ format: 'shadowslayers-template-v1', name, template } satisfies PortableTemplate)}>
            {t('Save draft to library')}
          </button>
        </div>
        <label className="block">
          {t('Import template JSON')}
          <input className="block" type="file" accept=".json,application/json" disabled={!entries || full} onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            void importFile(file);
          }} />
        </label>
        {full && <p role="status">{t('The template library is full.')}</p>}
      </fieldset>
      {error && <p role="alert" className="mt-2 text-red-300">{t(error)}</p>}
    </details>
  );
}
