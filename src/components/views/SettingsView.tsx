import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { getRankHierarchyTable } from '../../../packages/permissions/src/hierarchy';
import { guildRolePolicySchema } from '../../../packages/permissions/src/discord-guild-access';
import type { GuildModulesConfig, GuildState } from '../../../packages/shared/src/types';
import { getGuildModuleManifest, planGuildModuleChange, type BuiltInCommandOption, type GuildFeaturePatch } from '../../../packages/shared/src/guild-modules';
import { useLocale } from '../../lib/LocaleProvider';

interface SettingsViewProps {
  guild: GuildState;
  databaseAdapter: string;
  canManageRolePolicy: boolean;
  commandCatalogue: BuiltInCommandOption[];
  onSaveSettings: (patch: GuildFeaturePatch) => Promise<void>;
  onDownloadBackup: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  guild,
  databaseAdapter,
  canManageRolePolicy,
  commandCatalogue,
  onSaveSettings,
  onDownloadBackup,
}) => {
  const { t } = useLocale();
  const modules = guild.modules;
  const [savingFeatures, setSavingFeatures] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [policyJson, setPolicyJson] = useState(() => JSON.stringify(guild.rolePolicy ?? {}, null, 2));
  const [savingPolicy, setSavingPolicy] = useState(false);
  const hierarchy = getRankHierarchyTable();

  const saveFeatures = async (patch: GuildFeaturePatch) => {
    setError(null);
    setFeedback(null);
    setSavingFeatures(true);
    try {
      await onSaveSettings(patch);
      setFeedback(t('Guild feature settings saved.'));
    } catch (err) {
      setError(err instanceof Error ? t(err.message) : t('Save failed'));
    } finally {
      setSavingFeatures(false);
    }
  };

  const toggleModule = (key: keyof GuildModulesConfig) => {
    const patch = { [key]: !modules[key] };
    const plan = planGuildModuleChange(modules, patch);
    if (plan.enabledDependents.length && !window.confirm(t('Also disable these dependent modules: {{modules}}?', {
      modules: plan.enabledDependents.map(id => t(id)).join(', '),
    }))) return;
    void saveFeatures({ modules: patch, confirmedDependents: plan.enabledDependents });
  };

  const moduleDescriptions: Record<keyof GuildModulesConfig, string> = {
    discovery: 'Review the server structure and permissions.',
    multilingual: 'Manage languages, translations and language channels.',
    onboarding: 'Manage rules acceptance and onboarding roles.',
    roles: 'Manage role panels and role assignments.',
    moderation: 'Manage moderation actions and cases.',
    automod: 'Apply configured message moderation rules.',
    logging: 'Manage audit log retention and routing.',
    progression: 'Track member activity and progression.',
    recruitment: 'Manage application forms and reviews.',
    tickets: 'Manage support requests and replies.',
    community: 'Manage polls, giveaways and custom responses.',
    clan: 'Enable optional clan ranks and game tools.',
    scheduler: 'Run scheduled community reminders and events.',
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-800 bg-[#121620] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-100">{t('System Settings, RBAC & Hosting')}</h2>
          <p className="text-sm text-slate-400 mt-1">
            {t('Module toggles, clan hierarchy permissions, database adapter state, and encrypted-free JSON snapshot export.')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setError(null);
            onDownloadBackup().catch((err) => setError(err instanceof Error ? t(err.message) : t('Backup export failed')));
          }}
          className="px-4 py-2 rounded-lg border border-slate-700 bg-[#171C28] hover:bg-[#1E2535] text-sm font-medium text-slate-200 flex items-center gap-2 cursor-pointer whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          <span>{t('Export Backup JSON')}</span>
        </button>
      </div>

      {feedback && <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-950/20 text-sm text-amber-200">{feedback}</div>}
      {error && <div className="p-3 rounded-lg border border-red-500/40 bg-red-950/30 text-sm text-red-200" role="alert">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Modules */}
        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#121620] p-6 space-y-4">
          <h3 className="font-display text-lg font-semibold text-slate-100">{t('Platform Modules')}</h3>
          <div className="divide-y divide-slate-800/70">
            {(Object.keys(modules) as (keyof GuildModulesConfig)[]).map(key => {
              const { dependencies, botPermissions } = getGuildModuleManifest(key);
              const blocked = !modules[key] && dependencies.some(id => !modules[id]);
              return (
                <label key={key} className="flex items-start justify-between gap-3 py-3">
                  <span>
                    <span className="block capitalize font-medium">{t(key)}</span>
                    <span className="block text-sm text-slate-400">{t(moduleDescriptions[key])}</span>
                    {dependencies.length > 0 && <span className="block text-sm">{t('Requires')}{' · '}{dependencies.map(id => t(id)).join(', ')}</span>}
                    {botPermissions.length > 0 && <span className="block text-sm">{t('Bot permissions')}{' · '}{botPermissions.join(', ')}</span>}
                  </span>
                  <input type="checkbox" checked={modules[key]} disabled={savingFeatures || blocked}
                    onChange={() => toggleModule(key)} className="mt-1 h-4 w-4 accent-amber-500" />
                </label>
              );
            })}
          </div>
        </div>

        {/* RBAC & Hosting Info */}
        <div className="lg:col-span-7 space-y-6">
          <section className="app-panel space-y-3 p-6">
            <h3 className="font-semibold">{t('Built-in Discord commands')}</h3>
            <p className="text-sm text-slate-400">{t('Discord can take up to two minutes to show changes after saving. /setup is always available.')}</p>
            <div className="divide-y divide-slate-800/70">
              {commandCatalogue.map(({ root, requiredModules, subcommands }) => {
                const allowedByModules = requiredModules.every(id => modules[id]);
                const enabled = !guild.disabledCommandRoots?.includes(root);
                return (
                  <label key={root} className="flex items-start justify-between gap-3 py-3">
                    <span>
                      <code>/{root}</code>
                      {subcommands.length > 0 && <span className="block text-sm text-slate-400">{subcommands.join(', ')}</span>}
                      {requiredModules.length > 0 && <span className="block text-sm">{t('Requires')}{' · '}{requiredModules.map(id => t(id)).join(', ')}</span>}
                    </span>
                    <input type="checkbox" checked={allowedByModules && enabled} disabled={savingFeatures || !allowedByModules}
                      className="mt-1 h-4 w-4 accent-amber-500"
                      onChange={() => void saveFeatures({ command: { root, enabled: !enabled } })} />
                  </label>
                );
              })}
            </div>
          </section>
          {canManageRolePolicy && <form className="app-panel space-y-3 p-6" onSubmit={async (event) => {
            event.preventDefault();
            if (savingPolicy) return;
            setSavingPolicy(true);
            setError(null);
            setFeedback(null);
            try {
              const rolePolicy = guildRolePolicySchema.parse(JSON.parse(policyJson));
              await onSaveSettings({ rolePolicy });
              setFeedback(t('Guild role rules saved.'));
            } catch (failure) {
              setError(failure instanceof Error ? t(failure.message) : t('Save failed'));
            } finally {
              setSavingPolicy(false);
            }
          }}>
            <label htmlFor="role-policy" className="block font-semibold">{t('Discord role rules')}</label>
            <p className="text-sm text-slate-400">{t('Map each capability to allowed Discord role IDs. Omit a capability to use Discord permissions alone.')}</p>
            <textarea id="role-policy" className="app-input w-full font-mono" rows={6}
              value={policyJson} onChange={(event) => setPolicyJson(event.target.value)} />
            <button type="submit" className="ss-button-primary" disabled={savingPolicy}>{t('Save')}</button>
          </form>}
          {guild.modules.clan && <div className="rounded-xl border border-slate-800 bg-[#121620] p-6">
            <h3 className="font-display text-lg font-semibold text-slate-100 mb-3">{t('Clan Rank Permission Matrix')}</h3>
            <div className="divide-y divide-slate-800/70">
              {hierarchy.map((row) => (
                <div key={row.rank} className="py-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold text-amber-300">{t(row.rank)}</span>
                    <span className="font-mono-tabular text-xs text-slate-400">{t('Weight')} {row.weight}</span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">{row.capabilities.join(' · ')}</p>
                </div>
              ))}
            </div>
          </div>}

          <div className="rounded-xl border border-slate-800 bg-[#121620] p-6 space-y-2 text-xs text-slate-300">
            <h3 className="font-display text-base font-semibold text-slate-100">{t('Hosting & Security Posture')}</h3>
            <p>{t('Active Database Adapter:')} <span className="font-mono-tabular text-amber-400">{databaseAdapter}</span></p>
            <p>{t('Dashboard API Origin:')} <span className="font-mono-tabular text-slate-200">{import.meta.env.VITE_API_BASE_URL || t('Not configured')}</span></p>
            <p>{t('Bot Architecture: Single centralized Discord Gateway client in')} <span className="font-mono-tabular">apps/bot/src/index.ts</span></p>
            <p>{t('AI Functionality: Disabled by design (0% AI dependencies)')}</p>
          </div>
        </div>
      </div>
    </div>
  );
};
