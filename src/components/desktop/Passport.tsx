'use client';

import { useEffect, useState, useRef } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  Search,
  ShieldCheck,
  Box,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { KnrBoxLogo } from '@/components/Icons';
import { createClient } from '@/lib/supabase/client';
import { SkinEditor, useSkin, type Skin, type SkinState } from './Skin';

import { normalizeRecord, type IdentityRecord as Document, type Character } from '@/lib/knr-id';
import { AvatarStage } from './AvatarStage';
import { Citizenship } from './Citizenship';
import { CharacterSheet, Autograph } from './CharacterSheet';
const listFields = 'profile_id, serial, issued_at, profile:profiles!inner(minecraft_nick)';
const documentFields =
  'profile_id,serial,issued_at,citizenship,submitted_at,decision_note,city_id,registered_at,requested_city_id,review_id,move_note,avatar_pose,character_info,profile:profiles!inner(minecraft_nick,joined_at,discord_username,discord_id,secondary_rank)';
type Entry = Pick<Document, 'profile_id' | 'serial'> & { profile: { minecraft_nick: string } };

export function useDocument(profileId: string, revision = 0) {
  const [record, setRecord] = useState<Document | null>(null);
  const [error, setError] = useState(false);
  const [retry, refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    function schedulePoll() {
      timer = setTimeout(() => {
        if (document.hidden) schedulePoll();
        else refresh((n) => n + 1);
      }, 5000);
    }

    setError(false);
    createClient()
      .from('knr_passports')
      .select(documentFields)
      .eq('profile_id', profileId)
      .abortSignal(controller.signal)
      .single()
      .then(({ data, error }) => {
        if (controller.signal.aborted) return;
        // Schedule after the response so a slow connection never interrupts a pending check.
        if (data?.citizenship === 'pending' || error) schedulePoll();
        if (error || !data) setError(true);
        else setRecord(normalizeRecord(data as unknown as Document));
      });
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [profileId, retry, revision]);

  const placeholder = error ? (
    <div className="os-guest">
      <p role="alert">Не удалось загрузить паспорт.</p>
      <button className="tool-button" onClick={() => refresh((n) => n + 1)}>
        Повторить
      </button>
    </div>
  ) : (
    <div className="id-loading" role="status">
      Загрузка документа…
    </div>
  );
  return { record, setRecord, placeholder, error };
}

export function passportNumber(serial: number) {
  return 'KNR-' + String(serial).padStart(6, '0');
}

export function PassportCard({
  doc,
  state,
  save,
  studio,
  onApply,
}: {
  doc: Document;
  state: SkinState;
  save?: (info: Character) => Promise<void>;
  studio?: () => void;
  onApply?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const [closeUp, setCloseUp] = useState(false);
  const [draft, preview] = useState<Skin | null>(null);
  const [editing, setEditing] = useState(false);
  const issued = doc.citizenship === 'issued';
  const locked = doc.citizenship === 'pending';
  const wasPending = useRef(locked);
  const [newlyIssued, celebrate] = useState(false);
  useEffect(() => {
    if (issued && wasPending.current && onApply) celebrate(true);
    wasPending.current = locked;
  }, [issued, locked, onApply]);
  const serial = passportNumber(doc.serial);
  const skin = (!locked && draft) || state.skin;
  useEffect(() => {
    if (locked) {
      setEditing(false);
      preview(null);
    }
  }, [locked]);
  const nick = doc.profile.minecraft_nick;
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2200);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(serial);
      setCopied(true);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }

  return (
    <>
      {!issued && onApply && <Citizenship doc={doc} apply={onApply} unsaved={!!draft || editing} />}
      <div className="id-grid">
        <div className="passport">
          <article
            className={newlyIssued ? 'new-document' : undefined}
            onPointerMove={
              issued
                ? (e) => {
                    const el = e.currentTarget;
                    const bounds = el.getBoundingClientRect();
                    el.style.setProperty('--shine-x', e.clientX - bounds.x + 'px');
                    el.style.setProperty('--shine-y', e.clientY - bounds.y + 'px');
                  }
                : undefined
            }
            data-issued={issued}
            data-background={doc.avatar_pose.backdrop}
            aria-label={issued ? 'Паспорт гражданина КНР' : 'Заявление на гражданство'}
          >
            <svg
              className="passport-ridge"
              viewBox="0 0 460 86"
              aria-hidden="true"
              preserveAspectRatio="none"
            >
              <path
                fill="currentColor"
                opacity=".26"
                d="M0 51 63 15 116 46 154 24 204 50 242 29 263 41 312 5 370 47 415 30 460 55V86H0Z"
              />
              <path
                fill="currentColor"
                opacity=".4"
                d="M0 54 56 29 95 51 125 40 179 66 264 40 291 51 352 22 426 56 460 37V86H0Z"
              />
              <path
                stroke="white"
                strokeOpacity=".26"
                fill="none"
                d="M0 51 63 15 116 46 154 24 204 50 242 29 263 41 312 5 370 47 415 30 460 55"
              />
            </svg>
            {issued && <span aria-hidden="true" className="passport-shine" />}
            <div className="passport-head">
              <KnrBoxLogo className="size-8" />
              <span>
                Картонная Народная
                <br />
                Республика
              </span>
              <b>
                <ShieldCheck size={17} /> KNR ID
              </b>
            </div>
            <div className="passport-person">
              <div>
                <span>{issued ? 'Паспорт гражданина' : 'Анкета на гражданство'}</span>
                <strong className={nick.length > 12 ? 'id-long' : ''}>{nick}</strong>
                {!!doc.character_info.signature.length && (
                  <Autograph value={doc.character_info.signature} />
                )}
              </div>
              <button
                type="button"
                className="passport-photo"
                aria-busy={!skin && !state.failed}
                disabled={!skin && !state.failed}
                aria-label={closeUp ? 'Показать скин целиком' : 'Приблизить портрет'}
                data-zoom={closeUp}
                onClick={() => setCloseUp(!closeUp)}
              >
                <AvatarStage mode="card" pose={doc.avatar_pose} skin={skin} nick={nick} />
                {(skin || state.failed) &&
                  (closeUp ? <ZoomOut aria-hidden size={14} /> : <ZoomIn aria-hidden size={14} />)}
              </button>
            </div>
            {issued && doc.issued_at ? (
              <div className="passport-data">
                <div>
                  <span>Номер паспорта</span>
                  <button title="Скопировать номер" aria-label="Скопировать номер" onClick={copy}>
                    <b>{serial}</b>
                    {copied ? <Check size={15} /> : <Copy size={14} />}
                  </button>
                </div>
                <div>
                  <span>Дата выдачи</span>
                  <b>{new Date(doc.issued_at).toLocaleDateString('ru-RU', { timeZone: 'UTC' })}</b>
                </div>
              </div>
            ) : (
              <div className="passport-data">
                <b>{locked ? 'На проверке' : 'Не выдан'}</b>
                <span>Образец</span>
              </div>
            )}
          </article>
          {newlyIssued && (
            <p className="id-success" role="status">
              <Check size={15} />
              Паспорт выдан
            </p>
          )}
          {copied && <p role="status">Номер скопирован</p>}
          {failed && <p role="alert">Не удалось скопировать. Выделите номер на карточке.</p>}
          {studio && !locked && (
            <button className="id-studio-link" onClick={studio}>
              <Box size={17} /> Настроить 3D-аватар <ChevronRight size={16} />
            </button>
          )}
          {save && !locked ? (
            <SkinEditor state={state} draft={draft} preview={preview} />
          ) : state.failed || (state.skin?.unavailable && !state.skin.png) ? (
            <p role="alert">Не удалось загрузить скин.</p>
          ) : state.skin?.missing && !state.skin.png ? (
            <p>Скин не найден.</p>
          ) : null}
        </div>
        <CharacterSheet
          key={String(locked)}
          onEditing={setEditing}
          info={doc.character_info}
          profile={doc.profile}
          doc={doc}
          save={locked ? undefined : save}
        />
      </div>
    </>
  );
}

export function RegistryCard({ profileId }: { profileId: string }) {
  const state = useSkin(profileId);
  const { record, placeholder } = useDocument(profileId);
  return record ? <PassportCard doc={record} state={state} /> : placeholder;
}

export function PassportBook({
  userId,
  own,
  skin,
}: {
  userId: string;
  own: Document | null;
  skin: SkinState;
}) {
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [selected, setSelected] = useState<Entry | null>(null);
  const [query, setQuery] = useState('');
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const db = createClient();
      const items: Entry[] = [];
      const size = 250;
      while (!controller.signal.aborted) {
        const request = db
          .from('knr_passports')
          .select(listFields)
          .eq('citizenship', 'issued')
          .order('serial')
          .range(items.length, items.length + size - 1);
        const { data, error } = await request.abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error) {
          setFailed(true);
          return;
        }
        items.push(...(data as unknown as Entry[]));
        if (data.length < size) break;
      }
      setRows(items);
    }
    void load();
    return () => controller.abort();
  }, [userId, attempt]);

  if (failed)
    return (
      <div className="os-guest">
        <p role="alert">Не удалось загрузить документы.</p>
        <button
          className="tool-button"
          onClick={() => {
            setFailed(false);
            setAttempt(attempt + 1);
          }}
        >
          Повторить
        </button>
      </div>
    );
  if (!rows)
    return (
      <div className="id-loading" role="status">
        Загрузка документов…
      </div>
    );
  if (selected)
    return (
      <>
        <button className="passport-back" onClick={() => setSelected(null)}>
          <ArrowLeft size={16} /> Все паспорта
        </button>
        {selected.profile_id === userId && own ? (
          <PassportCard doc={own} state={skin} />
        ) : (
          <RegistryCard key={selected.profile_id} profileId={selected.profile_id} />
        )}
      </>
    );

  const term = query.trim().toLowerCase();
  const results = rows.filter(({ serial, profile }) =>
    [passportNumber(serial), profile.minecraft_nick].join(' ').toLowerCase().includes(term)
  );
  return (
    <div className="passport-list">
      <div className="credential">
        <Search size={17} />
        <input
          className="tactical-input"
          value={query}
          type="search"
          aria-label="Найти паспорт"
          placeholder="Ник Minecraft или номер"
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <p role="status">
        {results.length ? 'Паспортов найдено — ' + results.length : 'Паспорта не найдены'}
      </p>
      {results.map((doc) => (
        <button key={doc.serial} onClick={() => setSelected(doc)}>
          <span>{doc.profile.minecraft_nick}</span>
          <b>{passportNumber(doc.serial)}</b>
          <ChevronRight size={16} />
        </button>
      ))}
    </div>
  );
}
