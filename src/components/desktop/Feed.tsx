'use client';
import { useState, useEffect, useRef } from 'react';
import {
  Expand,
  X,
  Heart,
  MessageCircle,
  MapPin,
  ImagePlus,
  Trash2,
  Pin,
  PinOff,
  Send,
  Newspaper,
  PenLine,
} from 'lucide-react';
import { mediaUrl, type Post, type Reply, type Thread } from '@/lib/community';
import { createClient } from '@/lib/supabase/client';
import {
  usePageState,
  useSocial,
  useResource,
  Pages,
  Loading,
  PictureInput,
  usePreview,
} from './SocialState';

function Composer({ posted }: { posted: () => void }) {
  const { send, busy } = useSocial();
  const [file, set] = usePageState<File | null>('photo', null),
    [body, write] = usePageState('body', ''),
    [place, choose] = usePageState('place', '');
  const [places, list] = useState<{ id: number; name: string }[]>([]);
  const preview = usePreview(file);
  useEffect(() => {
    const controller = new AbortController();
    createClient()
      .from('civil_places')
      .select('id,name')
      .eq('status', 'approved')
      .order('name')
      .abortSignal(controller.signal)
      .then(({ data }) => {
        if (data && !controller.signal.aborted) list(data);
      });
    return () => controller.abort();
  }, []);
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const form = new FormData();
    form.set('body', body.trim());
    form.set('place', place);
    if (file) form.set('image', file);
    void send('publish', form, () => {
      write('');
      set(null);
      choose('');
      posted();
    });
  }
  return (
    <form className="social-write" onSubmit={submit}>
      <textarea
        disabled={busy}
        value={body}
        onChange={(e) => write(e.target.value)}
        aria-label="Текст публикации"
        maxLength={800}
        rows={2}
        placeholder="Что нового в КНР?"
      />
      {preview && <img src={preview} alt="Предпросмотр фотографии" />}
      <fieldset disabled={busy} className="social-tools">
        <ImagePlus size={17} />
        <PictureInput file={file} set={set} label="Фото" />
        {(places.length > 0 || place) && (
          <select aria-label="Место на карте" value={place} onChange={(e) => choose(e.target.value)}>
            <option value="">Место</option>
            {place && !places.some((p) => String(p.id) === place) && (
              <option value={place}>Место недоступно</option>
            )}
            {places.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        <button className="btn-primary" disabled={busy || (!body.trim() && !file)}>
          <Send size={15} />
          Опубликовать
        </button>
      </fieldset>
      {body.length > 600 && <small className="draft-count">{body.length} / 800</small>}
      <small>Запись увидят игроки KNR OS. Личные записи оставляйте в дневнике.</small>
    </form>
  );
}
function Author({ item }: { item: Reply }) {
  const { go } = useSocial();
  return (
    <button
      className="social-author"
      onClick={() => go({ name: 'member', id: item.author })}
      data-color={item.color}
    >
      <span className="social-monogram">{item.nick.slice(0, 1)}</span>
      <span>
        <b>{item.nick}</b>
        <small>
          {new Date(item.created_at).toLocaleString('ru-RU', {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </small>
      </span>
    </button>
  );
}
function Remove({ id, comment = false, after }: { id: string; comment?: boolean; after?: () => void }) {
  const { busy, send } = useSocial();
  const [confirm, set] = useState(false);
  return confirm ? (
    <div className="social-tools">
      <button className="id-edit" onClick={() => set(false)}>
        Отмена
      </button>
      <button
        disabled={busy}
        className="id-edit"
        onClick={() => void send(comment ? 'removeComment' : 'delete', { id }, after)}
      >
        Удалить
      </button>
    </div>
  ) : (
    <button
      aria-label={comment ? 'Удалить комментарий' : 'Удалить публикацию'}
      className="social-icon"
      onClick={() => set(true)}
    >
      <Trash2 size={16} />
    </button>
  );
}
function Viewer({ post, close }: { post: Post; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      aria-label="Просмотр фотографии"
      className="knr-viewer"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <img alt={'Фото · ' + post.nick} src={mediaUrl('photo', post.id)} />
      <div>
        <b>{post.nick}</b>
        {post.place && <span>{post.place}</span>}
        <button aria-label="Закрыть фото" onClick={close}>
          <X size={20} />
        </button>
      </div>
    </dialog>
  );
}
function Entry({ post, detail = false }: { post: Post; detail?: boolean }) {
  const { me, manager, go, canPost, send, busy, back } = useSocial();
  const [large, expand] = useState(false);
  const own = post.author === me;
  return (
    <article className="social-post">
      <div className="social-top">
        <Author item={post} />
        <div className="social-tools">
          {own && (
            <button
              className="social-icon"
              disabled={busy}
              aria-label={post.pinned ? 'Открепить' : 'Закрепить в профиле'}
              title={post.pinned ? 'Открепить' : 'Закрепить в профиле'}
              onClick={() => void send('pin', { id: post.id, value: !post.pinned })}
            >
              {post.pinned ? <PinOff size={16} /> : <Pin size={16} />}
            </button>
          )}
          {(own || manager) && <Remove id={post.id} after={detail ? back : undefined} />}
        </div>
      </div>
      {post.pinned && (
        <small className="social-tools">
          <Pin size={12} />
          Закреплено в профиле
        </small>
      )}
      {post.body && <p className="social-text">{post.body}</p>}
      {post.photo && (
        <>
          <button
            className="social-photo"
            aria-label="Открыть фото"
            aria-haspopup="dialog"
            onClick={() => expand(true)}
          >
            <img loading="lazy" alt="Фотография из игры" src={mediaUrl('photo', post.id)} />
            <Expand size={17} />
          </button>
          {large && <Viewer post={post} close={() => expand(false)} />}
        </>
      )}
      {post.place_id && (
        <a target="_blank" className="id-edit" rel="noopener" href={'/atlas?place=' + post.place_id}>
          <MapPin size={16} />
          {post.place}
        </a>
      )}
      {post.answer && <p className="social-quote">Ответ · {post.answer}</p>}
      <div className="post-actions">
        <button
          aria-label="Нравится"
          aria-pressed={post.liked}
          disabled={busy}
          onClick={() => canPost() && void send('like', { id: post.id, value: !post.liked })}
        >
          <Heart size={17} fill={post.liked ? 'currentColor' : 'none'} />
          {post.likes}
        </button>
        <button
          aria-label="Комментарии"
          onClick={(e) =>
            detail
              ? e.currentTarget.closest('.social-stack')?.querySelector('input')?.focus()
              : go({ name: 'thread', id: post.id })
          }
        >
          <MessageCircle size={17} />
          {post.comments}
        </button>
      </div>
    </article>
  );
}

export function Discussion({ id }: { id: string }) {
  const { revision, me, manager, send, canPost, busy, settings } = useSocial();
  const [offset, move] = usePageState('offset', 0);
  const [body, write] = usePageState('body', '');
  const { data, error } = useResource<Thread>('thread', { id, offset }, revision);
  if (!data) return <Loading error={error} />;
  return (
    <div className="social-stack">
      <Entry post={data.post} detail />
      {settings?.enabled ? (
        <form
          className="social-reply"
          onSubmit={(e) => {
            e.preventDefault();
            if (canPost())
              void send('comment', { id, body: body.trim() }, () => {
                write('');
                move(0);
              });
          }}
        >
          <input
            className="tactical-input"
            disabled={busy}
            placeholder="Написать комментарий"
            value={body}
            onChange={(e) => write(e.target.value)}
            aria-label="Комментарий"
            maxLength={400}
            required
          />
          <button
            className="btn-primary"
            aria-label="Отправить комментарий"
            disabled={busy || !body.trim()}
          >
            <Send size={17} />
          </button>
        </form>
      ) : (
        <button className="id-edit" onClick={canPost}>
          Открыть профиль для комментариев
        </button>
      )}
      {data.comments.slice(0, 30).map((reply) => (
        <article className="social-comment" key={reply.id}>
          <div className="social-top">
            <Author item={reply} />
            {(reply.author === me || data.post.author === me || manager) && (
              <Remove id={reply.id} comment />
            )}
          </div>
          <p className="social-text">{reply.body}</p>
        </article>
      ))}
      <Pages offset={offset} step={30} move={move} more={data.comments.length > 30} />
    </div>
  );
}

export function Feed({ member }: { member?: string }) {
  const { revision, settings, issued, go } = useSocial();
  const [mode, select] = usePageState('mode', 'all');
  const [offset, move] = usePageState('offset', 0);
  const { data, error } = useResource<Post[]>('feed', { mode, offset, id: member || '' }, revision);
  const tabs = member
    ? { all: 'Публикации', replies: 'Ответы', media: 'Медиа', likes: 'Нравится' }
    : { all: 'Все записи', following: 'Подписки' };
  function change(next: string) {
    select(next);
    move(0);
  }
  return (
    <div className="social-stack">
      {!member &&
        (settings?.enabled ? (
          <Composer posted={() => change('all')} />
        ) : (
          issued && (
            <button className="social-invite" onClick={() => go({ name: 'settings' })}>
              <PenLine size={18} />
              Откройте свою страницу, чтобы писать в ленту
            </button>
          )
        ))}
      <div className="id-pills social-tabs">
        {Object.entries(tabs).map(([value, label]) => (
          <button key={value} aria-pressed={mode === value} onClick={() => change(value)}>
            {label}
          </button>
        ))}
      </div>
      {!data ? (
        <Loading error={error} />
      ) : data.length ? (
        data.slice(0, 12).map((post) => <Entry key={post.id} post={post} />)
      ) : (
        <div className="civic-empty">
          <Newspaper />
          <b>
            {mode === 'following'
              ? 'Пока нет записей от ваших подписок'
              : mode === 'likes'
                ? 'Пока нет отметок «Нравится»'
                : mode === 'replies'
                  ? 'Пока нет ответов'
                  : mode === 'media'
                    ? 'Пока нет фотографий'
                    : 'Пока нет публикаций'}
          </b>
          {mode === 'following' && (
            <button className="id-edit" onClick={() => go({ name: 'people' })}>
              Найти игроков
            </button>
          )}
          {!member && mode === 'all' && <p>Здесь появятся фотографии, новости и истории игроков.</p>}
        </div>
      )}
      {data && <Pages offset={offset} step={12} move={move} more={data.length > 12} />}
    </div>
  );
}
