'use client';
import { useState, useEffect } from 'react';
import {
  BadgeCheck,
  MapPin,
  BriefcaseBusiness,
  Search,
  UsersRound,
  PenLine,
  Camera,
  UserPlus,
  Check,
  Lock,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import {
  mediaUrl,
  palettes,
  type Settings,
  type Color,
  type Member,
  type Person,
} from '@/lib/community';
import { parsePose, defaultPose } from '@/lib/knr-id';
import {
  usePageState,
  useResource,
  useSocial,
  Pages,
  Loading,
  PictureInput,
  usePreview,
} from './SocialState';
import { type Skin } from './Skin';
import { AvatarStage } from './AvatarStage';
import { Feed } from './Feed';

function Presence({ person }: { person: Person }) {
  const { onlineUserIds } = useAuth();
  if (!person.show_online) return null;
  const online = onlineUserIds.has(person.id);
  return (
    <span className="social-online" data-online={online}>
      {online ? 'В сети' : 'Не в сети'}
    </span>
  );
}
export function Panorama() {
  return (
    <svg
      className="knr-panorama"
      viewBox="0 0 400 90"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
    >
      <path fill="var(--flare)" opacity=".75" d="M281 12h25v25h-25z" />
      <path
        opacity=".48"
        fill="var(--shade)"
        d="M0 63 64 30 90 44 133 17 178 48 204 30 263 57 324 25 339 34 370 15 400 35V90H0Z"
      />
      <path
        opacity=".75"
        fill="var(--shade)"
        d="M0 32 70 60 122 45 198 69 239 51 267 65 349 42 400 53V90H0Z"
      />
      <path fill="var(--shade)" d="M0 66 51 72 116 62 172 75 204 70 250 78 325 65 400 55V90H0Z" />
      {[7, 30, 54, 87, 103, 113, 130, 150, 159, 199, 210, 218, 270, 285, 327, 346, 366, 390].map(
        (x, i) => (
          <path
            key={x}
            fill="var(--shade)"
            transform={
              'translate(' +
              x +
              ' ' +
              (i > 13 ? 61 : 76) +
              ') scale(' +
              (0.48 + ((i * 17) % 9) / 10) +
              ')'
            }
            d="M0-32 7-18H4L10-9H6L13 0H2V7H-2V0H-13L-6-9H-10L-4-18H-7Z"
          />
        )
      )}
      <path fill="var(--shade)" d="M232 75V45h-5V34h12V21h2v13h10v-7h2v7h5v11h-5v30z" />
      <path stroke="var(--flare)" strokeWidth="4" strokeDasharray="4 2" d="M230 39h25" />
    </svg>
  );
}
export function Directory() {
  const { go, revision, issued, settings } = useSocial();
  const [input, type] = usePageState('search', ''),
    [q, search] = useState(input.trim());
  const [offset, move] = usePageState('offset', 0);
  useEffect(() => {
    if (input.trim() === q) return;
    const timer = setTimeout(() => {
      search(input.trim());
      move(0);
    }, 220);
    return () => clearTimeout(timer);
  }, [input, q, move]);
  const { data, error } = useResource<Person[]>('people', { q, offset }, revision);
  return (
    <div className="social-stack">
      <label className="social-search">
        <Search size={17} />
        <input
          type="search"
          className="tactical-input"
          aria-label="Найти игрока"
          placeholder="Ник Minecraft"
          value={input}
          onChange={(e) => type(e.target.value)}
        />
      </label>
      {!data ? (
        <Loading error={error} />
      ) : data.length ? (
        <div className="member-grid">
          {data.slice(0, 20).map((u) => (
            <button
              key={u.id}
              className="member-tile"
              data-color={u.color}
              onClick={() => go({ name: 'member', id: u.id })}
            >
              <span className="tile-sky">
                <Panorama />
              </span>
              <span className="social-monogram">{u.nick.slice(0, 1)}</span>
              <span>
                <b>{u.nick}</b>
                <Presence person={u} />
                <small>{[u.profession, u.city].filter(Boolean).join(' · ') || 'Гражданин КНР'}</small>
                {u.bio && <span className="tile-bio">{u.bio}</span>}
                {u.following && <small>Вы подписаны</small>}
              </span>
              <ChevronRight size={16} />
            </button>
          ))}
        </div>
      ) : (
        <div className="civic-empty">
          {!q ? (
            <span className="tile-sky" data-color="ocean">
              <Panorama />
            </span>
          ) : (
            <UsersRound />
          )}
          <b>{q ? 'Игрок не найден' : 'Здесь появятся страницы игроков'}</b>
          <p>
            {q
              ? 'Проверьте ник. В поиске видны только открытые страницы.'
              : 'Каждый гражданин сам решает, что рассказать о своём персонаже.'}
          </p>
          {issued && !settings?.enabled && !q && (
            <button className="id-edit" onClick={() => go({ name: 'settings' })}>
              Создать свою страницу <ChevronRight size={15} />
            </button>
          )}
        </div>
      )}
      {data && <Pages offset={offset} step={20} move={move} more={data.length > 20} />}
    </div>
  );
}
export function MemberCard({ id }: { id: string }) {
  const { me, revision, send, busy, canPost } = useSocial();
  const { data: u, error } = useResource<Member>('member', { id }, revision);
  const { data: skin } = useResource<Skin>('skin', { id }, 0);
  const [turn, rotate] = useState<number | null>(null);
  if (!u) return <Loading error={error} />;
  const pose = parsePose(u.avatar_pose) || defaultPose;
  return (
    <div className="social-stack">
      <article className="member-hero" data-color={u.color}>
        <div
          className="member-cover"
          style={
            u.cover
              ? { backgroundImage: 'url(' + mediaUrl('cover', id, u.updated_at) + ')' }
              : undefined
          }
        />
        <div className="member-lead">
          <div className="member-kicker">КНР · ГРАЖДАНИН</div>
          <h3>{u.nick}</h3>
          <Presence person={u} />
          {id !== me && (
            <a className="id-edit" href={'/?app=messages&room=u:' + id}>
              Написать сообщение ↗
            </a>
          )}
          <div className="member-numbers">
            <span>
              Публикации <b>{u.posts}</b>
            </span>
            <span>
              Подписчики <b>{u.followers}</b>
            </span>
          </div>
          {id !== me && (
            <button
              disabled={busy}
              className="member-follow"
              onClick={() => canPost() && void send('follow', { id, value: !u.following })}
            >
              {u.following ? (
                <>
                  <Check size={16} />
                  Отписаться
                </>
              ) : (
                <>
                  <UserPlus size={16} />
                  Подписаться
                </>
              )}
            </button>
          )}
        </div>
        <AvatarStage
          nick={u.nick}
          skin={skin ?? null}
          mode="profile"
          pose={turn === null ? pose : { ...pose, spin: false, turn }}
          onTurn={rotate}
        />
      </article>
      <div className="member-about">
        <div className="member-badges">
          <span>
            <BadgeCheck />
            Паспорт КНР
          </span>
          {u.posts > 0 && (
            <span>
              <PenLine />
              Автор
            </span>
          )}
          {u.city && (
            <span>
              <MapPin />
              {u.city}
            </span>
          )}
          {u.profession && (
            <span>
              <BriefcaseBusiness />
              {u.profession}
            </span>
          )}
        </div>
        {u.bio && <p>{u.bio}</p>}
      </div>
      <Feed member={id} />
    </div>
  );
}

export function PageEditor({
  initial,
  nick,
  done,
}: {
  initial: Settings;
  nick: string;
  done: (enabled: boolean) => void;
}) {
  const { send, busy, back, me } = useSocial();
  const [enabled, toggle] = useState(initial.enabled ?? true);
  const [color, pick] = useState<Color>(initial.color || 'ocean');
  const [file, set] = useState<File | null>(null),
    [remove, clear] = useState(false);
  const preview = usePreview(file);
  const cover = preview || (!remove && initial.cover ? mediaUrl('cover', me, initial.updated_at) : '');
  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    form.set('value', String(enabled));
    form.set('color', color);
    if (file) form.set('image', file);
    if (remove) form.set('remove', 'true');
    void send('save', form, () => done(enabled));
  }
  return (
    <form onSubmit={save} className="social-stack public-form">
      <div className="member-hero preview" data-color={color}>
        <div
          className="member-cover"
          style={cover ? { backgroundImage: 'url(' + cover + ')' } : undefined}
        />
        <div className="member-lead">
          <div className="member-kicker">МОЯ СТРАНИЦА</div>
          <h3>{nick}</h3>
        </div>
      </div>
      <div className="social-tools">
        <Camera size={17} />
        <PictureInput label="Загрузить обложку" file={file} set={set} />
        {initial.cover && !file && (
          <button type="button" className="id-edit" onClick={() => clear(!remove)}>
            {remove ? 'Вернуть обложку' : 'Удалить обложку'}
          </button>
        )}
      </div>
      <div className="member-colors" aria-label="Цвет профиля">
        {(Object.keys(palettes) as Color[]).map((c) => (
          <button
            type="button"
            data-color={c}
            title={palettes[c]}
            aria-label={palettes[c]}
            aria-pressed={c === color}
            key={c}
            onClick={() => pick(c)}
          >
            {c === color && <Check size={16} />}
          </button>
        ))}
      </div>
      <label>
        О персонаже
        <textarea
          className="tactical-input"
          rows={2}
          name="bio"
          defaultValue={initial.bio || ''}
          placeholder="Чем занимаешься в КНР?"
          maxLength={300}
        />
      </label>
      <div className="privacy-box">
        <label>
          <input type="checkbox" checked={enabled} onChange={() => toggle(!enabled)} />
          Показывать страницу игрокам KNR OS
        </label>
        <p>
          {enabled
            ? 'Игроки увидят ник, скин, описание, публикации, ответы и понравившиеся записи.'
            : 'Страница, публикации и реакции будут скрыты до повторного открытия.'}
        </p>
        {(['show_city', 'show_job', 'show_online'] as const).map((key) => (
          <label key={key}>
            <input type="checkbox" name={key} value="true" defaultChecked={!!initial[key]} />
            {
              {
                show_city: 'Город прописки',
                show_job: 'Профессия персонажа',
                show_online: 'Статус в сети',
              }[key]
            }
          </label>
        ))}
      </div>
      <p className="social-tools">
        <Lock size={14} />
        Дневник, Discord, подпись и номер паспорта останутся закрытыми.
      </p>
      <div className="skin-actions">
        <button type="button" className="tool-button" onClick={back}>
          Отмена
        </button>
        <button className="btn-primary" disabled={busy}>
          {!enabled
            ? 'Сохранить закрытой'
            : initial.enabled
              ? 'Сохранить страницу'
              : 'Открыть страницу'}
        </button>
      </div>
    </form>
  );
}
