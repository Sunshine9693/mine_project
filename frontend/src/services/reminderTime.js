export const normalizeReminderTime = (value = '') => {
  const match = String(value).trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
  if (!match) return '';
  let hour = Number(match[1]);
  if (Number(match[2]) > 59 || (match[3] ? hour < 1 || hour > 12 : hour > 23)) return '';
  if (match[3]) hour = hour % 12 + (/pm/i.test(match[3]) ? 12 : 0);
  return `${String(hour).padStart(2, '0')}:${match[2]}`;
};
