'use client';

import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  Search,
  ShieldCheck,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { KnrBoxLogo } from '@/components/Icons';
import { createClient } from '@/lib/supabase/client';
import { Portrait, SkinEditor, useSkin, type Skin, type SkinState } from './Skin';

type Document = {
  profile_id: string;
  serial: number;
  issued_at: string;
  profile: { minecraft_nick: string; callsign: string };
};

function number(serial: number) {
  return 'KNR-' + String(serial).padStart(6, '0');
}

function PassportCard({
  doc,
  state,
  editable = false,
}: {
  doc: Document;
  state: SkinState;
  editable?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const [closeUp, setCloseUp] = useState(false);
  const [draft, preview] = useState<Skin | null>(null);
  const serial = number(doc.serial);
  const skin = draft || state.skin;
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
    <div className="passport">
      <article aria-label="Паспорт гражданина КНР">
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
            <span>Паспорт гражданина</span>
            <strong className={nick.length > 12 ? 'id-long' : ''}>{nick}</strong>
            {doc.profile.callsign && <div>«{doc.profile.callsign}»</div>}
          </div>
          <button
            type="button"
            className="passport-photo"
            aria-busy={!skin && !state.failed}
            disabled={!skin?.png}
            aria-label={closeUp ? 'Показать скин целиком' : 'Приблизить портрет'}
            data-zoom={closeUp}
            onClick={() => setCloseUp(!closeUp)}
          >
            <Portrait skin={skin} nick={nick} />
            {skin?.png &&
              (closeUp ? <ZoomOut aria-hidden size={14} /> : <ZoomIn aria-hidden size={14} />)}
          </button>
        </div>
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
      </article>
      {copied && <p role="status">Номер скопирован</p>}
      {failed && <p role="alert">Не удалось скопировать. Выделите номер на карточке.</p>}
      {editable ? (
        <SkinEditor state={state} draft={draft} preview={preview} />
      ) : state.failed || state.skin?.unavailable ? (
        <p role="alert">Не удалось загрузить скин.</p>
      ) : state.skin?.missing ? (
        <p>Скин Mojang не найден.</p>
      ) : null}
    </div>
  );
}

function RegistryCard({ doc }: { doc: Document }) {
  const state = useSkin(doc.profile_id);
  return <PassportCard doc={doc} state={state} />;
}

export function PassportBook({
  userId,
  registry,
  skin,
}: {
  userId: string;
  registry: boolean;
  skin: SkinState;
}) {
  const [rows, setRows] = useState<Document[] | null>(null);
  const [selected, setSelected] = useState<Document | null>(null);
  const [query, setQuery] = useState('');
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const db = createClient();
      const items: Document[] = [];
      const size = 250;
      while (!controller.signal.aborted) {
        let request = db
          .from('knr_passports')
          .select('profile_id, serial, issued_at, profile:profiles!inner(minecraft_nick, callsign)')
          .order('serial')
          .range(items.length, items.length + size - 1);
        if (!registry) request = request.eq('profile_id', userId);
        const { data, error } = await request.abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error) {
          setFailed(true);
          return;
        }
        items.push(...(data as unknown as Document[]));
        if (data.length < size) break;
      }
      setRows(items);
    }
    void load();
    return () => controller.abort();
  }, [userId, registry, attempt]);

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
  if (!registry)
    return rows[0] ? (
      <PassportCard doc={rows[0]} state={skin} editable />
    ) : (
      <p>Паспорт ещё не выдан.</p>
    );
  if (selected)
    return (
      <>
        <button className="passport-back" onClick={() => setSelected(null)}>
          <ArrowLeft size={16} /> Все паспорта
        </button>
        {selected.profile_id === userId ? (
          <PassportCard doc={selected} state={skin} />
        ) : (
          <RegistryCard doc={selected} />
        )}
      </>
    );

  const term = query.trim().toLowerCase();
  const results = rows.filter(({ serial, profile }) =>
    [number(serial), profile.minecraft_nick, profile.callsign].join(' ').toLowerCase().includes(term)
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
          placeholder="Ник, позывной или номер"
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <p role="status">
        {results.length ? 'Паспортов найдено — ' + results.length : 'Паспорта не найдены'}
      </p>
      {results.map((doc) => (
        <button key={doc.serial} onClick={() => setSelected(doc)}>
          <span>{doc.profile.minecraft_nick}</span>
          <b>{number(doc.serial)}</b>
          <ChevronRight size={16} />
        </button>
      ))}
    </div>
  );
}
