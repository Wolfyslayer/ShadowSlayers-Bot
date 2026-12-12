import { useEffect, useState, type FormEvent } from 'react';
import { automationLimit, automationRuleSchema, type AutomationRule, type AutomationRun, type SavedAutomation } from '../../../packages/shared/src/guild-automation';
import type { ServerDiscoverySnapshot } from '../../../packages/shared/src/types';
import { apiRequest } from '../../lib/api';
import { useLocale } from '../../lib/LocaleProvider';

const empty: AutomationRule = {
  name: '', enabled: false, trigger: { type: 'member_join' },
  action: { type: 'send_message', channelId: '', text: '' },
};

type AutomationData = { rules: SavedAutomation[]; runs: AutomationRun[] };

export function GuildAutomationsView({ guildId, token, discovery, isOwner }: {
  guildId: string; token: string; discovery: ServerDiscoverySnapshot; isOwner: boolean;
}) {
  const { t, locale } = useLocale();
  const [data, setData] = useState<AutomationData>();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(empty);
  const [identity, setIdentity] = useState<{ id: string; revision: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const endpoint = `/api/guild/${guildId}/reusable-automations`;
  const channels = new Map([...discovery.categories.flatMap(category => category.channels),
    ...discovery.uncategorizedChannels, ...discovery.optionalChannels]
    .filter(channel => channel.type === 'text' || channel.type === 'announcement')
    .flatMap(channel => channel.discordChannelId ? [[channel.discordChannelId, channel.name] as const] : []));

  useEffect(() => {
    let current = true;
    apiRequest<AutomationData>(endpoint, { token })
      .then(result => { if (current) setData(result); })
      .catch(error => { if (current) setError(error instanceof Error ? error.message : 'Unable to load automation rules'); });
    return () => { current = false; };
  }, [endpoint, token]);

  function select(saved?: SavedAutomation) {
    if (saved) {
      const { id, revision, ...rule } = saved;
      setIdentity({ id, revision });
      setDraft(rule);
    } else {
      setIdentity(undefined);
      setDraft(empty);
    }
    setError('');
    setNotice('');
    setEditing(true);
  }

  async function refreshHistory() {
    setBusy(true);
    setError('');
    try {
      setData(await apiRequest<AutomationData>(endpoint, { token }));
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to load automation rules');
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const parsed = automationRuleSchema.safeParse(draft);
    if (!parsed.success) {
      setError(parsed.error.issues.map(issue => `${issue.path.join('.')}: ${t(issue.message)}`).join('\n'));
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { rule } = await apiRequest<{ rule: SavedAutomation }>(endpoint, {
        method: 'PUT', token, body: { id: identity?.id ?? null, expectedRevision: identity?.revision ?? null, rule: parsed.data },
      });
      setData(current => ({ runs: current?.runs ?? [], rules: [...(current?.rules ?? []).filter(item => item.id !== rule.id), rule] }));
      select(rule);
      setNotice('Automation rule saved.');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to save automation rule');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="app-panel space-y-4 p-4">
      <h2 className="text-xl font-semibold">{t('Reusable automations')}</h2>
      {!data && !error && <p role="status">{t('Loading…')}</p>}
      <div className="flex flex-wrap gap-2">
        {data?.rules.map(rule => (
          <button type="button" className="ss-button-secondary" key={rule.id} disabled={busy}
            aria-pressed={identity?.id === rule.id} onClick={() => select(rule)}>
            {rule.name} · {t(rule.enabled ? 'enabled' : 'disabled')}
          </button>
        ))}
        <button type="button" className="ss-button-secondary" disabled={!data || busy || data.rules.length >= automationLimit}
          onClick={() => select()}>{t('New automation rule')}</button>
      </div>
      {editing && (
        <form onSubmit={event => void save(event)}>
          <fieldset disabled={busy} className="space-y-3">
            <label className="block">
              {t('Name')}
              <input className="app-input block w-full" value={draft.name} required maxLength={64}
                onChange={event => setDraft({ ...draft, name: event.target.value })} />
            </label>
            <label className="block">
              {t('Trigger')}
              <select className="app-input block w-full" value={draft.trigger.type} onChange={event =>
                setDraft({ ...draft, trigger: event.target.value === 'message_equals'
                  ? { type: 'message_equals', channelId: '', text: '' } : { type: 'member_join' } })}>
                <option value="member_join">{t('A member joins')}</option>
                <option value="message_equals">{t('A message matches exactly')}</option>
              </select>
            </label>
            <datalist id="automation-channels">
              {[...channels].map(([id, name]) => <option value={id} key={id}>{name}</option>)}
            </datalist>
            {draft.trigger.type === 'message_equals' && (
              <>
                <label className="block">{t('Trigger channel ID')}
                  <input className="app-input block w-full" list="automation-channels" inputMode="numeric"
                    value={draft.trigger.channelId} required maxLength={20} onChange={event => {
                      if (draft.trigger.type === 'message_equals')
                        setDraft({ ...draft, trigger: { ...draft.trigger, channelId: event.target.value } });
                    }} />
                </label>
                <label className="block">{t('Exact message text')}
                  <input className="app-input block w-full" value={draft.trigger.text} required maxLength={100}
                    onChange={event => {
                      if (draft.trigger.type === 'message_equals')
                        setDraft({ ...draft, trigger: { ...draft.trigger, text: event.target.value } });
                    }} />
                </label>
              </>
            )}
            <label className="block">{t('Send to channel ID')}
              <input className="app-input block w-full" value={draft.action.channelId} list="automation-channels"
                inputMode="numeric" required maxLength={20}
                onChange={event => setDraft({ ...draft, action: { ...draft.action, channelId: event.target.value } })} />
            </label>
            <label className="block">{t('Message to send')}
              <textarea className="app-input block w-full" value={draft.action.text} required maxLength={1000} rows={3}
                onChange={event => setDraft({ ...draft, action: { ...draft.action, text: event.target.value } })} />
            </label>
            <label className="block">
              <input type="checkbox" checked={draft.enabled} disabled={!isOwner && !draft.enabled}
                onChange={event => setDraft({ ...draft, enabled: event.target.checked })} /> {t('Enable automation')}
            </label>
            {!isOwner && <p className="text-sm text-slate-400">{t('Only the Discord server owner may enable automation rules.')}</p>}
            <button type="submit" className="ss-button-primary" disabled={draft.enabled && !isOwner}>{t('Save automation rule')}</button>
          </fieldset>
        </form>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{t('Execution history')}</h3>
        <button type="button" className="ss-button-secondary" disabled={busy} onClick={() => void refreshHistory()}>{t('Refresh history')}</button>
      </div>
      {data && !data.runs.length && <p>{t('No automation runs yet.')}</p>}
      <ul className="space-y-2">
        {data?.runs.map(run => (
          <li key={run.id} className="flex flex-wrap justify-between gap-2 rounded border border-white/10 p-2">
            <span>{run.ruleName} · {t({ started: 'Outcome unconfirmed', sent: 'Message sent', failed: 'Failed' }[run.status])}</span>
            <time dateTime={new Date(run.startedAt).toISOString()}>{new Date(run.startedAt).toLocaleString(locale)}</time>
          </li>
        ))}
      </ul>
      {notice && <p role="status">{t(notice)}</p>}
      {error && <p role="alert" className="whitespace-pre-line text-red-300">{t(error)}</p>}
    </section>
  );
}
