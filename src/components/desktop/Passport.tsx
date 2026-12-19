'use client';

import { useEffect, useState } from 'react';
import { ArrowLeft, Check, ChevronRight, Copy, Search, ShieldCheck } from 'lucide-react';
import { KnrBoxLogo } from '@/components/Icons';
import { createClient } from '@/lib/supabase/client';

type Document = {
  serial: number;
  issued_at: string;
  profile: { minecraft_nick: string; callsign: string };
};

function number(serial: number) {
  return 'KNR-' + String(serial).padStart(6, '0');
}

function PassportCard({ doc }: { doc: Document }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const serial = number(doc.serial);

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
          <ShieldCheck size={21} />
        </div>
        <div className="passport-person">
          <span>Паспорт гражданина</span>
          <strong>{doc.profile.minecraft_nick}</strong>
          {doc.profile.callsign && <div>«{doc.profile.callsign}»</div>}
        </div>
        <div className="passport-data">
          <div>
            <span>Номер</span>
            <b>{serial}</b>
          </div>
          <div>
            <span>Дата выдачи</span>
            <b>{new Date(doc.issued_at).toLocaleDateString('ru-RU', { timeZone: 'UTC' })}</b>
          </div>
        </div>
      </article>
      <button className="tool-button" onClick={copy}>
        {copied ? <Check size={16} /> : <Copy size={16} />}
        {copied ? 'Номер скопирован' : 'Скопировать номер'}
      </button>
      {failed && <p role="alert">Браузер запретил копирование. Выделите номер на карточке.</p>}
    </div>
  );
}

export function PassportBook({ userId, registry }: { userId: string; registry: boolean }) {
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
          .select('serial, issued_at, profile:profiles!inner(minecraft_nick, callsign)')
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
  if (!rows) return <p role="status">Загрузка документов…</p>;
  if (!registry) return rows[0] ? <PassportCard doc={rows[0]} /> : <p>Паспорт ещё не выдан.</p>;
  if (selected)
    return (
      <>
        <button className="passport-back" onClick={() => setSelected(null)}>
          <ArrowLeft size={16} /> Все паспорта
        </button>
        <PassportCard doc={selected} />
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
