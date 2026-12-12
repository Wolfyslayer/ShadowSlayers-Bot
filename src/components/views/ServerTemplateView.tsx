import { TemplateLibrary } from './TemplateLibrary';
import type { GuildModulesConfig } from '../../../packages/shared/src/types';
import { useEffect, useState } from 'react';
import { serverTemplateSchema, templateChannelModules, templateChannelOverwrites, templatePermission, type TemplateChannelPurpose, type ServerTemplate, type ServerTemplateDraft, type ServerTemplatePreview, type ServerTemplateResult } from '../../../packages/shared/src/server-template';
import { apiRequest } from '../../lib/api';
import { useLocale } from '../../lib/LocaleProvider';

const empty: ServerTemplate = { version: 1, roles: [], channels: [] };
type Channel = ServerTemplate['channels'][number];

export function ServerTemplateView({ guildId, token, modules }: { guildId: string; token: string; modules: GuildModulesConfig }) {
  const { t } = useLocale();
  const [template, setTemplate] = useState(empty);
  const [revision, setRevision] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<ServerTemplatePreview | null>(null);
  const [result, setResult] = useState<ServerTemplateResult | null>(null);
  const [savedTemplate, setSavedTemplate] = useState<ServerTemplate | null>(null);
  const [notice, setNotice] = useState('');
  const endpoint = `/api/guild/${guildId}/server-template`;

  useEffect(() => {
    let current = true;
    apiRequest<{ draft: ServerTemplateDraft | null }>(endpoint, { token })
      .then(({ draft }) => {
        if (!current) return;
        setTemplate(draft?.template ?? empty);
        setRevision(draft?.revision ?? null);
        setSavedTemplate(draft?.template ?? null);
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
      targets: Object.fromEntries(Object.entries(current.targets ?? {}).filter(([, channelKey]) => channelKey !== key)),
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
      setSavedTemplate(draft.template);
      setPreview(null);
      setResult(null);
      setTemplate(draft.template);
      setNotice(t('Template draft saved'));
    } catch (error) {
      setNotice(error instanceof Error ? t(error.message) : t('Unable to save template draft'));
    } finally {
      setSaving(false);
    }
  };

  const requestPreview = async () => {
    setSaving(true);
    setNotice('');
    setPreview(null);
    setResult(null);
    try {
      const response = await apiRequest<{ preview: ServerTemplatePreview }>(`${endpoint}/preview`, {
        method: 'POST', token, body: { revision },
      });
      setPreview(response.preview);
    } catch (error) {
      setNotice(error instanceof Error ? t(error.message) : t('Unable to preview template'));
    } finally {
      setSaving(false);
    }
  };

  const apply = async () => {
    if (!preview) return;
    setSaving(true);
    setNotice('');
    setPreview(null);
    try {
      const response = await apiRequest<{ result: ServerTemplateResult }>(`${endpoint}/apply`, {
        method: 'POST', token, body: { confirmed: true, revision: preview.revision, fingerprint: preview.fingerprint },
      });
      setResult(response.result);
    } catch (error) {
      setNotice(error instanceof Error ? t(error.message) : t('Unable to apply template'));
    } finally {
      setSaving(false);
    }
  };

  const unchanged = template === savedTemplate;
  const kinds = { category: t('Category'), text: t('Text channel'), voice: t('Voice channel') };
  const categories = template.channels.filter(channel => channel.kind === 'category');

  const roles = template.roles;
  const setRoles = (next: ServerTemplate['roles']) => {
    const keys = new Set(next.map(role => role.key));
    setTemplate(current => ({
      ...current,
      roles: next,
      channels: current.channels.map(channel => ({
        ...channel,
        overwrites: channel.overwrites.filter(rule => rule.role === '@everyone' || keys.has(rule.role)),
      })),
    }));
    setNotice('');
  };

  const purposes = Object.keys(templateChannelModules) as TemplateChannelPurpose[];
  const purposeLabels = {
    welcome: t('Welcome'), logs: t('Logs'), moderation: t('Moderation'),
    tickets: t('Tickets'), recruitment: t('Recruitment'), community: t('Community'),
  };
  return (
    <section className="app-panel space-y-4 p-4">
      <h2 className="text-xl font-semibold">{t('Server template')}</h2>
      <TemplateLibrary guildId={guildId} token={token} template={template} disabled={!loaded || saving}
        onLoad={next => {
          if (!window.confirm(t('Replace the editor contents with this template?'))) return;
          setTemplate(next);
          setPreview(null);
          setResult(null);
          setNotice(t('Template loaded into the editor. Save the draft to keep it.'));
        }} />
      <fieldset disabled={!loaded || saving} className="space-y-4">
        <h3 className="font-semibold">{t('Template roles')}</h3>
        <button type="button" className="ss-button-secondary" disabled={roles.length >= 50}
          onClick={() => setRoles([...roles, { key: `role-${crypto.randomUUID()}`, name: '', permissions: [] }])}>
          {t('Add role')}
        </button>
        {roles.map((role, index) => (
          <fieldset key={role.key} className="space-y-2 rounded border border-white/10 p-3">
            <legend>{role.name || t('Role')}</legend>
            <label className="block">
              <span>{t('Name')}</span>
              <input className="app-input block w-full" maxLength={100} value={role.name} onChange={event => {
                const name = event.target.value;
                setRoles(roles.map((item, position) => position === index ? { ...item, name } : item));
              }} />
            </label>
            <div className="flex flex-wrap gap-3">
              {templatePermission.options.map(permission => (
                <label key={permission}>
                  <input type="checkbox" checked={role.permissions.includes(permission)} onChange={event => {
                    const permissions = event.target.checked
                      ? [...role.permissions, permission] : role.permissions.filter(value => value !== permission);
                    setRoles(roles.map(item => item.key === role.key ? { ...item, permissions } : item));
                  }} /> {t(permission)}
                </label>
              ))}
            </div>
            <button type="button" className="ss-button-secondary" onClick={() => setRoles(roles.filter(item => item.key !== role.key))}>
              {t('Remove from draft')}
            </button>
          </fieldset>
        ))}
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
            <details>
              <summary>{t('Channel permission overwrites')}</summary>
              {[{ key: '@everyone', name: '@everyone' }, ...roles].map(role => {
                const rule = channel.overwrites.find(item => item.role === role.key);
                return (
                  <fieldset key={role.key} className="mt-2 grid gap-2 sm:grid-cols-2">
                    <legend>{role.name || t('Role')}</legend>
                    {templatePermission.options.map(permission => (
                      <label key={permission} className="flex flex-wrap items-center justify-between gap-2">
                        {t(permission)}
                        <select className="app-input" value={rule?.allow.includes(permission) ? 'allow' : rule?.deny.includes(permission) ? 'deny' : ''}
                          onChange={event => {
                            const choice = event.target.value;
                            const allow = (rule?.allow ?? []).filter(value => value !== permission);
                            const deny = (rule?.deny ?? []).filter(value => value !== permission);
                            if (choice === 'allow') allow.push(permission);
                            if (choice === 'deny') deny.push(permission);
                            const overwrites = channel.overwrites.filter(item => item.role !== role.key);
                            if (allow.length || deny.length) overwrites.push({ role: role.key, allow, deny });
                            updateChannel(channel.key, { overwrites });
                          }}>
                          <option value="">{t('Inherit')}</option>
                          <option value="allow">{t('Allow')}</option>
                          <option value="deny">{t('Deny')}</option>
                        </select>
                      </label>
                    ))}
                  </fieldset>
                );
              })}
            </details>
            <button type="button" className="ss-button-secondary" onClick={() => removeChannel(channel.key)}>
              {t('Remove from draft')}
            </button>
          </fieldset>
        ))}
        {purposes.some(purpose => modules[templateChannelModules[purpose]] || template.targets?.[purpose]) && (
          <fieldset className="space-y-2 rounded border border-white/10 p-3">
            <legend>{t('Module channels')}</legend>
            {purposes.filter(purpose => modules[templateChannelModules[purpose]] || template.targets?.[purpose]).map(purpose => (
              <label className="block" key={purpose}>
                {purposeLabels[purpose]}
                <select className="app-input block w-full" value={template.targets?.[purpose] ?? ''} onChange={event => {
                  const value = event.target.value || undefined;
                  setTemplate(current => ({ ...current, targets: { ...current.targets, [purpose]: value } }));
                }}>
                  <option value="">{t('Keep current assignment')}</option>
                  {template.channels.filter(channel => channel.kind === 'text').map(channel => (
                    <option disabled={!modules[templateChannelModules[purpose]]} key={channel.key} value={channel.key}>
                      {channel.name || t('Text channel')}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </fieldset>
        )}
        <button type="button" className="ss-button-primary" onClick={() => void save()}>{t('Save template draft')}</button>
        <button type="button" className="ss-button-secondary" disabled={!revision || !unchanged}
          onClick={() => void requestPreview()}>{t('Preview Discord changes')}</button>
        {preview && unchanged && (
          <section aria-label={t('Preview Discord changes')} className="space-y-3">
            <ul className="space-y-2">
              {preview.entries.map(entry => {
                const channel = template.channels.find(item => item.key === entry.key);
                const role = template.roles.find(item => item.key === entry.key);
                const parent = template.channels.find(item => item.key === channel?.parent);
                const action = { create: 'Create', keep: 'Keep', conflict: 'Conflict' }[entry.action];
                return (
                  <li key={`${entry.kind}-${entry.key}`} className="rounded border border-white/10 p-3">
                    <strong>{t(action)} · {entry.name}</strong>
                    <div className="text-sm">{entry.kind === 'role' ? t('Role') : kinds[entry.kind]}{parent ? ` · ${parent.name}` : ''}</div>
                    {channel?.topic && <p>{channel.topic}</p>}
                    {entry.kind === 'role' && role?.permissions.map(permission => t(permission)).join(', ')}
                    {entry.kind !== 'role' && channel && templateChannelOverwrites(template, channel).map(rule => (
                      <p key={rule.role}>
                        {template.roles.find(item => item.key === rule.role)?.name ?? rule.role}
                        {rule.allow.length > 0 && ` · ${t('Allow')} ${rule.allow.map(permission => t(permission)).join(', ')}`}
                        {rule.deny.length > 0 && ` · ${t('Deny')} ${rule.deny.map(permission => t(permission)).join(', ')}`}
                      </p>
                    ))}
                  </li>
                );
              })}
            </ul>
            {preview.assignments.map(({ purpose, key, previousId }) => (
              <p key={purpose}>
                {purposeLabels[purpose]} · {previousId && <>{previousId} → </>}
                {template.channels.find(channel => channel.key === key)?.name}
              </p>
            ))}
            {preview.entries.some(entry => entry.action === 'conflict') && <p>{t('Resolve conflicts in the draft before applying.')}</p>}
            {(preview.assignments.length > 0 || preview.entries.some(entry => entry.action === 'create')) && !preview.entries.some(entry => entry.action === 'conflict') && (
              <button type="button" className="ss-button-primary" onClick={() => void apply()}>{t('Confirm template changes')}</button>
            )}
          </section>
        )}
        {result && (
          <section aria-label={t('Discord result')}>
            <p role="status">{t({
              complete: 'Discord template applied',
              partial: 'Some changes did not complete. Preview again before retrying.',
              stale: 'Discord changed. Preview again before retrying.',
              conflict: 'Resolve conflicts in the draft before applying.',
            }[result.status])}</p>
            {result.assignmentsSaved === false && <p>{t('Module channel assignments were not saved.')}</p>}
            <ul>
              {result.entries.map(entry => (
                <li key={`${entry.kind}-${entry.key}`}>
                  {(entry.kind === 'role' ? template.roles : template.channels).find(item => item.key === entry.key)?.name ?? entry.key}
                  {' · '}{t({ created: 'Created', kept: 'Kept', failed: 'Failed', skipped: 'Skipped' }[entry.status])}
                </li>
              ))}
            </ul>
          </section>
        )}
      </fieldset>
      {!loaded && !notice && <p role="status">{t('Loading…')}</p>}
      {notice && <p role="status" className="whitespace-pre-line">{notice}</p>}
    </section>
  );
}
