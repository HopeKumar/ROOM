/**
 * Centralized Media Time Formatter for ROOM
 * 
 * Rules:
 * - invalid (null, undefined, NaN, Infinity, < 0) -> "00:00"
 * - 0–59 seconds -> "00:42"
 * - 1–59 minutes -> "12:34"
 * - 1+ hours -> "01:12:35"
 */
export function formatMediaTime(seconds: number | undefined | null): string {
  if (
    seconds === undefined ||
    seconds === null ||
    typeof seconds !== 'number' ||
    isNaN(seconds) ||
    !isFinite(seconds) ||
    seconds < 0
  ) {
    return '00:00';
  }

  const totalSeconds = Math.floor(seconds);
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;

  if (hrs > 0) {
    const paddedHrs = hrs < 10 ? `0${hrs}` : `${hrs}`;
    const paddedMins = mins < 10 ? `0${mins}` : `${mins}`;
    const paddedSecs = secs < 10 ? `0${secs}` : `${secs}`;
    return `${paddedHrs}:${paddedMins}:${paddedSecs}`;
  }

  const paddedMins = mins < 10 ? `0${mins}` : `${mins}`;
  const paddedSecs = secs < 10 ? `0${secs}` : `${secs}`;
  return `${paddedMins}:${paddedSecs}`;
}
