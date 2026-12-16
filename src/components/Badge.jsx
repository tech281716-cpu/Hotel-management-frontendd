import { STATUS_COLOR } from '../data/mock';

export default function Badge({ color, type, children }) {
  const c = color || type || 'grey';
  return <span className={`badge b-${c}`}>{children}</span>;
}

/**
 * Intelligent Status Badge resolver
 * Maps standard operational statuses, incident statuses, resolution codes,
 * and priority indicators to semantic theme colors.
 */
export function resolveStatusColor(status) {
  if (!status) return 'grey';
  if (STATUS_COLOR[status]) return STATUS_COLOR[status];

  const s = String(status).toLowerCase().trim();

  if (s === 'not_eligible' || s === 'not eligible') {
    return 'grey';
  }
  if (s === 'eligible') {
    return 'teal';
  }
  if (s === 'processing') {
    return 'brass';
  }
  if (s === 'processed') {
    return 'green';
  }

  // Green: Resolved, Success, Paid, Active, Completed, Low risk
  if (
    s.includes('resolve') ||
    s.includes('success') ||
    s.includes('paid') ||
    s.includes('active') ||
    s.includes('complete') ||
    s.includes('deliver') ||
    s.includes('cleared') ||
    s.includes('passed') ||
    s.includes('granted') ||
    s.includes('normal') ||
    s === 'low'
  ) {
    return 'green';
  }

  // Red: Cancelled, Failed, Urgent, Critical, High, Breach, Terminated, Denied, Overdue
  if (
    s.includes('cancel') ||
    s.includes('fail') ||
    s.includes('urgent') ||
    s.includes('critical') ||
    s.includes('high') ||
    s.includes('denied') ||
    s.includes('breach') ||
    s.includes('lost') ||
    s.includes('revoked') ||
    s.includes('overdue') ||
    s.includes('blacklist')
  ) {
    return 'red';
  }

  // Brass (Amber/Gold): Pending, In Progress, Under Review, Investigation, Medium, Partial
  if (
    s.includes('pend') ||
    s.includes('progress') ||
    s.includes('investigat') ||
    s.includes('review') ||
    s.includes('medium') ||
    s.includes('partial') ||
    s.includes('elevated') ||
    s.includes('schedule') ||
    s.includes('wait') ||
    s.includes('open')
  ) {
    return 'brass';
  }

  // Blue: Settled, Refunded, Modified, Replaced, Info
  if (
    s.includes('settle') ||
    s.includes('refund') ||
    s.includes('modifi') ||
    s.includes('replac') ||
    s.includes('issued') ||
    s.includes('dispatched')
  ) {
    return 'blue';
  }

  // Teal: Checked-in, Ready, Assigned
  if (
    s.includes('checked-in') ||
    s.includes('checkin') ||
    s.includes('ready') ||
    s.includes('assigned')
  ) {
    return 'teal';
  }

  return 'grey';
}

export function StatusBadge({ status }) {
  const displayStatus = status !== undefined && status !== null && String(status).trim() !== '' ? status : '—';
  const color = resolveStatusColor(displayStatus);
  return <Badge color={color}>{displayStatus}</Badge>;
}
