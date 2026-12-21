export type City = {
  id: string;
  name: string;
  mayor: string;
  description: string;
  place_id: number | null;
  photo: boolean;
  crest: boolean;
  population: number;
  updated_at: string;
};
export type Job = {
  organization_id: string | null;
  dismissal: string | null;
  id: string;
  title: string;
  employer: string;
  starts: string;
  ends: string | null;
  proposed_end: string | null;
  state: 'pending' | 'approved' | 'rejected' | 'closing';
  note: string | null;
};
export type Review = {
  id: string;
  profile_id: string;
  nick: string;
  kind: 'passport' | 'job' | 'move';
  sent: string;
  city_id: string | null;
  requested_city_id: string | null;
  job: Job | null;
};
export type CivicData = { cities: City[]; jobs: Job[]; requests: Review[] };
export type CivicAction =
  | { action: 'apply' }
  | { action: 'move'; city: string }
  | { action: 'cancelMove'; id: string; city: string }
  | { action: 'job'; title: string; employer: string; starts: string; ends: string }
  | { action: 'closeJob'; id: string; ends: string }
  | { action: 'review'; id: string; kind: Review['kind']; approve: boolean; reason: string };

export const civicErrors: Record<string, string> = {
  denied: 'Недостаточно прав.',
  incomplete: 'Для подачи нужны пол, дата рождения и подпись персонажа.',
  citizen: 'Сначала получите паспорт гражданина КНР.',
  stale: 'Заявка уже изменена. Обновите данные.',
  reason: 'Укажите причину отказа.',
  dates: 'Проверьте даты работы. Будущие даты указать нельзя.',
  duplicate: 'Такая запись уже есть в трудовой книжке.',
  invalid: 'Проверьте заполненные поля.',
};
export function shortDate(value: string) {
  return new Date(value).toLocaleDateString('ru-RU', { timeZone: 'UTC' });
}
export function today() {
  return new Date().toISOString().slice(0, 10);
}
// Inclusive calendar days, counting simultaneous jobs only once.
export function experience(jobs: Job[], until = today()) {
  let days = 0;
  let cursor = Number.NEGATIVE_INFINITY;
  const day = (date: string) => Date.parse(date) / 86400000;
  const confirmed = jobs
    .filter((j) => j.state === 'approved' || j.state === 'closing')
    .sort((a, b) => a.starts.localeCompare(b.starts));
  for (const job of confirmed) {
    const from = Math.max(cursor, day(job.starts));
    const end = day(job.ends || until) + 1;
    days += Math.max(0, end - from);
    cursor = Math.max(cursor, end);
  }
  return days;
}
