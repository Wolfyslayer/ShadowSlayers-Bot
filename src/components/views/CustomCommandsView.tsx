import { useEffect, useState, type FormEvent } from 'react';
import {
  customCommandLimit, customCommandName, customCommandPermission, customCommandSchema,
  type CustomCommand, type CustomCommandRecord, type renderCustomCommand,
} from '../../../packages/shared/src/custom-command';
import { apiRequest } from '../../lib/api';
import { useLocale } from '../../lib/LocaleProvider';

const empty: CustomCommand = {
  description: '', visibility: 'private', response: { type: 'text', content: '' },
  access: { permissions: [], roleIds: [], channelIds: [] },
};
type Preview = {
  receipt: string;
  response: ReturnType<typeof renderCustomCommand>;
  visibility: CustomCommand['visibility'];
  link?: CustomCommand['link'];
  action?: CustomCommand['action'];
};

export function CustomCommandsView({ guildId, token }: { guildId: string; token: string }) {
  const { t } = useLocale();
  const [records, setRecords] = useState<CustomCommandRecord[] | null>(null);
  const [name, setName] = useState('');
  const [selectedName, setSelectedName] = useState<string>();
  const [definition, setDefinition] = useState(empty);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const endpoint = `/api/guild/${guildId}/custom-commands`;
  const selected = records?.find(record => record.name === selectedName);
  const saved = !!selected && selected.draft.definition === definition;

  useEffect(() => {
    let current = true;
    apiRequest<{ commands: CustomCommandRecord[] }>(endpoint, { token })
      .then(({ commands }) => { if (current) setRecords(commands); })
      .catch(error => { if (current) setError(error instanceof Error ? error.message : 'Unable to load custom commands'); });
    return () => { current = false; };
  }, [endpoint, token]);

  function select(record?: CustomCommandRecord) {
    setEditing(true);
    setName(record?.name ?? '');
    setSelectedName(record?.name);
    setDefinition(record?.draft.definition ?? empty);
    setPreview(null);
    setError('');
    setNotice('');
  }

  function update(patch: Partial<CustomCommand>) {
    setDefinition(current => ({ ...current, ...patch }));
    setPreview(null);
    setNotice('');
  }

  function store(record: CustomCommandRecord) {
    setSelectedName(record.name);
    setRecords(current => [...(current ?? []).filter(item => item.name !== record.name), record]);
    setDefinition(record.draft.definition);
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Custom command request failed');
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const parsed = customCommandSchema.safeParse(definition);
    if (!customCommandName.safeParse(name).success || !parsed.success) {
      setError(parsed.success ? 'Use a lowercase command name with letters, digits, hyphens or underscores.'
        : parsed.error.issues.map(issue => `${issue.path.join('.')}: ${t(issue.message)}`).join('\n'));
      return;
    }
    await run(async () => {
      const { command } = await apiRequest<{ command: CustomCommandRecord }>(`${endpoint}/${name}`, {
        method: 'PUT', token, body: { expectedRevision: selected?.draft.revision ?? null, definition: parsed.data },
      });
      setPreview(null);
      store(command);
      setNotice('Custom command draft saved.');
    });
  }

  const doPreview = () => {
    if (!saved) return;
    setPreview(null);
    void run(async () => {
      setPreview(await apiRequest<Preview>(`${endpoint}/${name}/preview`, {
        method: 'POST', token, body: { revision: selected.draft.revision },
      }));
    });
  };

  const setPublication = (publish: boolean) => {
    if (!selected || (publish && (!saved || !preview))) return;
    const revision = publish ? selected.draft.revision : selected.published?.revision;
    if (!revision) return;
    void run(async () => {
      const { command } = await apiRequest<{ command: CustomCommandRecord }>(`${endpoint}/${name}/publication`, {
        method: 'POST', token, body: { publish, revision, receipt: publish ? preview?.receipt : undefined },
      });
      setPreview(null);
      if (publish) store(command);
      else setRecords(current => (current ?? []).map(item => item.name === command.name ? command : item));
      setNotice(publish ? 'Published. Discord registration can take up to two minutes.' : 'Unpublished. The command can no longer be run.');
    });
  };

  return (
    <section className="app-panel space-y-4 p-4">
      <h2 className="text-xl font-semibold">{t('Custom commands')}</h2>
      {!records && !error && <p role="status">{t('Loading…')}</p>}
      <nav className="flex flex-wrap gap-2" aria-label={t('Custom commands')}>
        {records?.map(record => (
          <button type="button" className="ss-button-secondary" key={record.name} disabled={busy}
            aria-pressed={selected?.name === record.name} onClick={() => select(record)}>
            /{record.name}{record.published ? ` · ${t('Published')}` : ` · ${t('Draft')}`}
          </button>
        ))}
        <button type="button" className="ss-button-secondary" onClick={() => select()}
          disabled={busy || !records || records.length >= customCommandLimit}>{t('New custom command')}</button>
      </nav>
      {editing && (
        <form className="space-y-4" onSubmit={event => void save(event)}>
          <fieldset disabled={busy} className="space-y-4">
            <label className="block">
              <span>{t('Command name')}</span>
              <input className="app-input block w-full" value={name} maxLength={32} readOnly={!!selected}
                required onChange={event => setName(event.target.value)} />
            </label>
            <label className="block">
              <span>{t('Description')}</span>
              <input className="app-input block w-full" value={definition.description} maxLength={100}
                required onChange={event => update({ description: event.target.value })} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                {t('Reply format')}
                <select className="app-input block w-full" value={definition.response.type} onChange={event => {
                  const content = definition.response.content;
                  update({ response: event.target.value === 'embed' ? { type: 'embed', title: '', content } : { type: 'text', content } });
                }}>
                  <option value="text">{t('Text')}</option>
                  <option value="embed">{t('Embed')}</option>
                </select>
              </label>
              <label>
                {t('Visibility')}
                <select className="app-input block w-full" value={definition.visibility}
                  onChange={event => update({ visibility: event.target.value === 'public' ? 'public' : 'private' })}>
                  <option value="private">{t('Private reply')}</option>
                  <option value="public">{t('Public reply')}</option>
                </select>
              </label>
            </div>
            {definition.response.type === 'embed' && (
              <label className="block">
                {t('Embed title')}
                <input className="app-input block w-full" value={definition.response.title} maxLength={140} required
                  onChange={event => update({ response: { type: 'embed', title: event.target.value, content: definition.response.content } })} />
              </label>
            )}
            <label className="block">
              {t('Reply content')}
              <textarea className="app-input block w-full" value={definition.response.content} required rows={4}
                maxLength={definition.response.type === 'embed' ? 1800 : 1200}
                onChange={event => update({ response: { ...definition.response, content: event.target.value } })} />
            </label>
            <p className="text-sm text-slate-400">{t('Available variables')}{' · '}<code>{'{{user}} {{server}} {{channel}}'}</code></p>
            <label className="block">
              <input type="checkbox" checked={!!definition.link}
                onChange={event => update({ link: event.target.checked ? { label: '', url: '' } : undefined })} /> {t('Add HTTPS link button')}
            </label>
            {definition.link && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label>{t('Link label')}<input className="app-input block w-full" value={definition.link.label} maxLength={80} required
                  onChange={event => update({ link: { label: event.target.value, url: definition.link!.url } })} /></label>
                <label>{t('HTTPS URL')}<input type="url" className="app-input block w-full" value={definition.link.url} maxLength={512} required
                  onChange={event => update({ link: { label: definition.link!.label, url: event.target.value } })} /></label>
              </div>
            )}
            <fieldset className="space-y-2 rounded border border-white/10 p-3">
              <legend>{t('Required permissions')}</legend>
              <div className="flex flex-wrap gap-3">
                {customCommandPermission.options.map(permission => (
                  <label key={permission}>
                    <input type="checkbox" checked={definition.access.permissions.includes(permission)}
                      onChange={event => update({ access: {
                        ...definition.access, permissions: event.target.checked
                          ? [...definition.access.permissions, permission]
                          : definition.access.permissions.filter(item => item !== permission),
                      } })} /> {t(permission)}
                  </label>
                ))}
              </div>
              {(['roleIds', 'channelIds'] as const).map(field => (
                <label key={field} className="block">
                  {t(field === 'roleIds' ? 'Allowed role IDs, separated by commas' : 'Allowed channel IDs, separated by commas')}
                  <input key={`${selected?.draft.revision ?? name}-${field}`} className="app-input block w-full" maxLength={220}
                    defaultValue={definition.access[field].join(', ')}
                    onChange={event => update({ access: { ...definition.access, [field]: event.target.value.split(',').map(id => id.trim()).filter(Boolean) } })} />
                </label>
              ))}
            </fieldset>
            <label className="block">
              {t('Optional role action')}
              <select className="app-input block w-full" value={definition.action?.type ?? ''}
                onChange={event => {
                  const type = event.target.value;
                  update({ action: type === 'grant_role' || type === 'revoke_role' ? { type, roleId: definition.action?.roleId ?? '' } : undefined });
                }}>
                <option value="">{t('No role action')}</option>
                <option value="grant_role">{t('Grant role to caller')}</option>
                <option value="revoke_role">{t('Remove role from caller')}</option>
              </select>
            </label>
            {definition.action && (
              <label className="block">{t('Action role ID')}
                <input className="app-input block w-full" inputMode="numeric" value={definition.action.roleId} maxLength={20} required
                  onChange={event => update({ action: { type: definition.action!.type, roleId: event.target.value } })} />
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="ss-button-primary" disabled={saved}>{t('Save draft')}</button>
              <button type="button" className="ss-button-secondary" disabled={!saved} onClick={doPreview}>{t('Preview saved command')}</button>
              {selected?.published && (
                <button type="button" className="ss-button-secondary" onClick={() => setPublication(false)}>{t('Unpublish')}</button>
              )}
            </div>
          </fieldset>
        </form>
      )}
      {preview && saved && (
        <section className="space-y-3 rounded border border-white/10 p-4">
          <h3 className="font-semibold">{t('Command preview')} · {t(preview.visibility === 'public' ? 'Public reply' : 'Private reply')}</h3>
          {'content' in preview.response ? <p className="whitespace-pre-wrap">{preview.response.content}</p>
            : <div className="border-l-4 border-amber-500 pl-3">
                <strong>{preview.response.embeds[0].title}</strong>
                <p className="whitespace-pre-wrap">{preview.response.embeds[0].description}</p>
              </div>}
          {preview.link && <p className="break-all">{preview.link.label} · {preview.link.url}</p>}
          {preview.action && <p>{t(preview.action.type === 'grant_role' ? 'Grant role to caller' : 'Remove role from caller')} · {preview.action.roleId}</p>}
          <button type="button" className="ss-button-primary" disabled={busy} onClick={() => setPublication(true)}>
            {t('Confirm and publish')}
          </button>
        </section>
      )}
      {notice && <p role="status">{t(notice)}</p>}
      {error && <p role="alert" className="whitespace-pre-line text-red-300">{t(error)}</p>}
    </section>
  );
}
