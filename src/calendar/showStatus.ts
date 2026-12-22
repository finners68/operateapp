/** Show booking status → design-system colour (confirmed / hold / cancelled). */
export function showStatusColor(status?: string | null): string {
  if (status === 'hold') return 'var(--orange)';
  if (status === 'cancelled') return 'var(--red)';
  return 'var(--green)';
}