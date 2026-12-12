import { useEffect, useState } from 'react';
import { serverTemplateSchema, type ServerTemplate, type ServerTemplateDraft } from '../../../packages/shared/src/server-template';
import { apiRequest } from '../../lib/api';
import { useLocale } from '../../lib/LocaleProvider';

const empty: ServerTemplate = { version: 1, roles: [], channels: [] };
type Channel = ServerTemplate['channels'][number];

export function ServerTemplateView({ guildId, token }: { guildId: string; token: string }) {
  const { t } = useLocale();
  const [template, setTemplate] = useState(empty);
  const [revision, setRevision] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const endpoint = `/api/guild/${guildId}/server-template`;

  useEffect(() => {
    let current = true;
    apiRequest<{ draft: ServerTemplateDraft | null }>(endpoint, { token })
      .then(({ draft }) => {
        if (!current) return;
        setTemplate(draft?.template ?? empty);
        setRevision(draft?.revision ?? null);
        setLoaded(true);
      })
      .catch(error => {
        if (current) setNotice(error.message);
      });
    return () => { current = false; };
  }, [endpoint, token]);

  const updateChannel = (key: string, patch: Partial<Channel>) => {
    setTemplate(current => ({
      ...current,
      channels: current.channels.map(channel => channel.key === key ? { ...channel, ...patch } : channel),
    }));
    setNotice('');
  };

  const addChannel = (kind: Channel['kind']) => {
    setTemplate(current => ({
      ...current,
      channels: [...current.channels, { key: `channel-${crypto.randomUUID()}`, name: '', kind, overwrites: [] }],
    }));
    setNotice('');
  };

  const removeChannel = (key: string) => {
    setTemplate(current => ({
      ...current,
      channels: current.channels.filter(channel => channel.key !== key)
        .map(channel => channel.parent === key ? { ...channel, parent: undefined } : channel),
    }));
    setNotice('');
  };

  const save = async () => {
    const parsed = serverTemplateSchema.safeParse(template);
    if (!parsed.success) {
      setNotice(parsed.error.issues.map(issue => `${issue.path.join('.')}: ${t(issue.message)}`).join('\n'));
      return;
    }
    setSaving(true);
    setNotice('');
    try {
      const { draft } = await apiRequest<{ draft: ServerTemplateDraft }>(endpoint, {
        method: 'PUT', token, body: { expectedRevision: revision, template: parsed.data },
      });
      setRevision(draft.revision);
      setTemplate(draft.template);
      setNotice(t('Template draft saved'));
    } catch (error) {
      setNotice(error instanceof Error ? t(error.message) : t('Unable to save template draft'));
    } finally {
      setSaving(false);
    }
  };

  const kinds = { category: t('Category'), text: t('Text channel'), voice: t('Voice channel') };
  const categories = template.channels.filter(channel => channel.kind === 'category');

  return (
    <section className="app-panel space-y-4 p-4">
      <h2 className="text-xl font-semibold">{t('Server template')}</h2>
      <fieldset disabled={!loaded || saving} className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {(['category', 'text', 'voice'] as const).map(kind => (
            <button type="button" className="ss-button-secondary" key={kind}
              disabled={template.channels.length >= 100} onClick={() => addChannel(kind)}>
              {t(kind === 'category' ? 'Add category' : kind === 'text' ? 'Add text channel' : 'Add voice channel')}
            </button>
          ))}
        </div>
        {template.channels.map(channel => (
          <fieldset key={channel.key} className="space-y-2 rounded border border-white/10 p-3">
            <legend className="px-1">{kinds[channel.kind]}</legend>
            <label className="block">
              <span>{t('Name')}</span>
              <input className="app-input block w-full" maxLength={100} value={channel.name}
                onChange={event => updateChannel(channel.key, { name: event.target.value })} />
            </label>
            {channel.kind !== 'category' && (
              <label className="block">
                <span>{t('Category')}</span>
                <select className="app-input block w-full" value={channel.parent ?? ''}
                  onChange={event => updateChannel(channel.key, { parent: event.target.value || undefined })}>
                  <option value="">{t('No category')}</option>
                  {categories.map(category => <option key={category.key} value={category.key}>{category.name || t('Untitled category')}</option>)}
                </select>
              </label>
            )}
            {channel.kind === 'text' && (
              <label className="block">
                <span>{t('Channel topic')}</span>
                <textarea className="app-input block w-full" maxLength={1024} value={channel.topic ?? ''}
                  onChange={event => updateChannel(channel.key, { topic: event.target.value || undefined })} />
              </label>
            )}
            <button type="button" className="ss-button-secondary" onClick={() => removeChannel(channel.key)}>
              {t('Remove from draft')}
            </button>
          </fieldset>
        ))}
        <button type="button" className="ss-button-primary" onClick={() => void save()}>{t('Save template draft')}</button>
      </fieldset>
      {!loaded && !notice && <p role="status">{t('Loading…')}</p>}
      {notice && <p role="status" className="whitespace-pre-line">{notice}</p>}
    </section>
  );
}
