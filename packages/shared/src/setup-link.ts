export function createSetupLink(dashboardUrl: string, ticket: string): string {
  const dashboard = new URL(dashboardUrl);
  if (dashboard.protocol !== 'https:' || dashboard.username || dashboard.password || dashboard.search || dashboard.hash) {
    throw new Error('Invalid dashboard URL.');
  }
  dashboard.hash = new URLSearchParams({ setup: ticket }).toString();
  return dashboard.href;
}

export function readSetupTicket(fragment: string): string | null {
  return new URLSearchParams(fragment.replace(/^#/, '')).get('setup');
}
