import { stat, readFile, writeFile } from 'node:fs/promises';
import { prepareLocalGuildRestore } from '../packages/database/src/local-restore.ts';

async function main() {
  const [guildId, backupPath, outputPath, ...extra] = process.argv.slice(2);
  if (!guildId || !backupPath || extra.length) {
    throw new Error('Usage: npx tsx scripts/rehearse-guild-restore.ts <guild-id> <backup.json> [new-local-output.json]');
  }
  const input = await stat(backupPath);
  if (!input.isFile() || input.size > 32 * 1024 * 1024) throw new Error('Expected a backup file under 32 MiB.');
  const result = prepareLocalGuildRestore(JSON.parse(await readFile(backupPath, 'utf8')), guildId);
  if (outputPath) {
    await writeFile(outputPath, JSON.stringify(result, null, 2), { flag: 'wx', mode: 0o600 });
  }
  console.info(JSON.stringify({
    ok: true, mode: outputPath ? 'local-rehearsal' : 'validation-only', guildCount: Object.keys(result.guilds).length,
  }));
}

main().catch(error => {
  // Avoid printing JSON parsing/validation details that may contain private backup contents.
  const reason = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'invalid backup or arguments';
  console.error(JSON.stringify({ ok: false, event: 'local_restore_rehearsal_failed', reason }));
  process.exitCode = 1;
});
