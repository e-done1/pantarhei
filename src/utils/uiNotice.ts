export const DEFAULT_INFO_NOTICE_MS = 4500;

const STICKY_NOTICE_PATTERN =
  /UL Safety|Stop command failed|command failed|Could not delete|failed —|expired|rejected/i;

/**
 * Returns the auto-dismiss delay (ms) for a floating cockpit notice,
 * or `null` when the notice is empty or should stay pinned until dismissed.
 */
export function resolveNoticeAutoDismissMs(notice: string | null | undefined): number | null {
  if (!notice || !notice.trim()) return null;
  if (STICKY_NOTICE_PATTERN.test(notice)) return null;
  return DEFAULT_INFO_NOTICE_MS;
}
