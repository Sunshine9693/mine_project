const scheduleError = (message) => Object.assign(new Error(message), { status: 400 });
const validateReminderSchedule = ({ date, time, enabled = true, completed = false }) => {
  if (!enabled || completed) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time || '')) throw scheduleError('An enabled reminder requires a valid date and time.');
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw scheduleError('Please enter a valid reminder date.');
};
module.exports = { validateReminderSchedule };
