export const motions = {
  idle: { label: 'Спокойствие', duration: 4, loop: true, still: 0.14 },
  watch: { label: 'На посту', duration: 5, loop: true, still: 0.18 },
  wave: { label: 'Приветствие', duration: 2.6, loop: false, still: 0.46 },
  march: { label: 'Марш', duration: 1.35, loop: true, still: 0.21 },
  run: { label: 'Бег', duration: 0.86, loop: true, still: 0.22 },
  jump: { label: 'Прыжок', duration: 1.6, loop: false, still: 0.5 },
  bow: { label: 'Поклон', duration: 2, loop: false, still: 0.55 },
  cheer: { label: 'Победа', duration: 2.3, loop: false, still: 0.54 },
  guard: { label: 'Боевая стойка', duration: 2.7, loop: true, still: 0.35 },
  dance: { label: 'В такт', duration: 2.4, loop: true, still: 0.22 },
  point: { label: 'Указание', duration: 2.5, loop: false, still: 0.55 },
  nod: { label: 'Кивок', duration: 1.8, loop: false, still: 0.49 },
  relax: { label: 'Вполоборота', duration: 5, loop: true, still: 0.23 },
  stretch: { label: 'Разминка', duration: 4.8, loop: true, still: 0.48 },
  balance: { label: 'Равновесие', duration: 3.8, loop: true, still: 0.25 },
} as const;

export type Motion = keyof typeof motions;
export const colors = {
  arctic: 'Полярная ночь',
  lagoon: 'Лагуна',
  sunset: 'Закат',
  violet: 'Сирень',
} as const;
export type Pose = {
  motion: Motion;
  speed: number;
  turn: number;
  spin: boolean;
  look: boolean;
  freeze: boolean;
  frame: number;
  backdrop: keyof typeof colors;
};
export const defaultPose: Pose = {
  motion: 'idle',
  speed: 1,
  turn: -24,
  spin: false,
  look: true,
  freeze: false,
  frame: motions.idle.still,
  backdrop: 'arctic',
};
export type Signature = number[][];
export type Character = {
  sex: string;
  birthday: string;
  city: string;
  profession: string;
  bio: string;
  signature: Signature;
};
export const blank: Character = {
  sex: '',
  birthday: '',
  city: '',
  profession: '',
  bio: '',
  signature: [],
};
export type IdentityRecord = {
  profile_id: string;
  serial: number;
  issued_at: string | null;
  citizenship: 'draft' | 'issued' | 'pending' | 'rejected';
  submitted_at: string | null;
  decision_note: string | null;
  city_id: string | null;
  registered_at: string | null;
  requested_city_id: string | null;
  review_id: string | null;
  move_note: string | null;
  character_info: Character;
  avatar_pose: Pose;
  profile: {
    minecraft_nick: string;
    joined_at: string;
    discord_username?: string;
    discord_id?: string;
    secondary_rank?: string;
  };
};
export function parsePose(value: unknown): Pose | null {
  if (!value || typeof value !== 'object') return null;
  const { motion, speed, turn, spin, look, freeze, frame, backdrop } = value as Pose;
  if (
    typeof motion !== 'string' ||
    !Object.hasOwn(motions, motion) ||
    typeof backdrop !== 'string' ||
    !Object.hasOwn(colors, backdrop) ||
    !Number.isFinite(speed) ||
    speed < 0.25 ||
    speed > 2 ||
    !Number.isFinite(turn) ||
    Math.abs(turn) > 180 ||
    !Number.isFinite(frame) ||
    frame < 0 ||
    frame > 1 ||
    typeof spin !== 'boolean' ||
    typeof look !== 'boolean' ||
    typeof freeze !== 'boolean'
  )
    return null;
  return { motion, speed, turn, spin, look, freeze, frame, backdrop };
}
export function parseCharacter(value: unknown): Character | null {
  if (!value || typeof value !== 'object') return null;
  const { sex, birthday, city, profession = '', bio, signature } = value as Character;
  if (
    !['', 'Мужской', 'Женский'].includes(sex) ||
    typeof city !== 'string' ||
    city.length > 48 ||
    typeof profession !== 'string' ||
    profession.length > 64 ||
    typeof bio !== 'string' ||
    bio.length > 300 ||
    typeof birthday !== 'string'
  )
    return null;
  if (
    birthday &&
    (!/^\d{4}-\d\d-\d\d$/.test(birthday) ||
      !Number.isFinite(Date.parse(birthday)) ||
      new Date(birthday).toISOString().slice(0, 10) !== birthday)
  )
    return null;
  if (!Array.isArray(signature) || signature.length > 48) return null;
  let size = 0;
  for (const stroke of signature) {
    if (
      !Array.isArray(stroke) ||
      stroke.length < 4 ||
      stroke.length % 2 ||
      (size += stroke.length) > 4800 ||
      !stroke.every((n, i) => Number.isInteger(n) && n >= 0 && n <= (i % 2 ? 144 : 480))
    )
      return null;
  }
  return {
    sex,
    birthday,
    city: city.trim(),
    profession: profession.trim(),
    bio: bio.trim(),
    signature,
  };
}

export function normalizeRecord(row: IdentityRecord): IdentityRecord {
  const character = parseCharacter(row.character_info) ?? blank;
  const profession =
    row.character_info?.profession === undefined
      ? (row.profile.secondary_rank?.trim().slice(0, 64) ?? '')
      : character.profession;
  return {
    ...row,
    avatar_pose: parsePose(row.avatar_pose) ?? defaultPose,
    character_info: { ...character, profession },
  };
}
