'use client';

import { useEffect, useId, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { hasPermission } from '@/lib/permissions';
import { createClient } from '@/lib/supabase/client';
import type { Profession } from '@/types/database';

// Suggestions are shared. A citizen's profession is just text in their passport.
export function ProfessionField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { profile } = useAuth();
  const manage = hasPermission(profile, 'manage_ranks');
  const list = useId();
  const [options, setOptions] = useState<Profession[]>([]);
  const [name, setName] = useState('');
  const [description, describe] = useState('');
  const [confirm, ask] = useState('');
  const [busy, wait] = useState(false);
  const [error, notify] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    createClient()
      .from('professions')
      .select('*')
      .order('name')
      .abortSignal(abort.signal)
      .then(({ data }) => {
        if (data && !abort.signal.aborted) setOptions(data);
      });
    return () => abort.abort();
  }, []);
  async function change(id?: string) {
    if (!manage || busy || (!id && !name.trim())) return;
    wait(true);
    notify('');
    try {
      const db = createClient().from('professions');
      const action = id
        ? db.delete().eq('id', id)
        : db.insert({ name: name.trim(), description: description.trim() });
      const { data, error } = await action.select('*').single();
      if (error || !data) throw error;
      if (id) setOptions((prev) => prev.filter((item) => item.id !== id));
      else {
        setOptions((prev) => [...prev, data].sort((a, b) => a.name.localeCompare(b.name, 'ru')));
        setName('');
        describe('');
      }
      ask('');
    } catch {
      notify('Не удалось обновить справочник профессий.');
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <label>
        Профессия
        <input
          className="tactical-input"
          value={value}
          autoComplete="off"
          list={list}
          onChange={(e) => onChange(e.target.value)}
          maxLength={64}
          placeholder="Чем занимается персонаж"
        />
      </label>
      <datalist id={list}>
        {options.map((p) => (
          <option key={p.id} value={p.name}>
            {p.description}
          </option>
        ))}
      </datalist>
      {manage && (
        <details className="profession-catalog">
          <summary>Справочник профессий</summary>
          <p>
            Подсказки для всех граждан. Изменения в справочнике сохраняются сразу и не затрагивают
            выданные паспорта.
          </p>
          {options.map((p) => (
            <div className="id-row" key={p.id}>
              <span>
                {p.name}
                {p.description && <small> · {p.description}</small>}
              </span>
              {confirm === p.id ? (
                <>
                  <button type="button" onClick={() => ask('')}>
                    Отмена
                  </button>
                  <button type="button" disabled={busy} onClick={() => change(p.id)}>
                    Удалить
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  aria-label={'Удалить из справочника ' + p.name}
                  onClick={() => ask(p.id)}
                >
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          ))}
          <input
            className="tactical-input"
            placeholder="Название профессии"
            aria-label="Название профессии"
            maxLength={64}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            className="tactical-input"
            placeholder="Описание"
            aria-label="Описание профессии"
            maxLength={200}
            value={description}
            onChange={(e) => describe(e.target.value)}
          />
          <button
            type="button"
            disabled={busy || !name.trim()}
            className="id-edit"
            onClick={() => change()}
          >
            <Plus size={15} />
            Добавить в справочник
          </button>
          {error && <p role="alert">{error}</p>}
        </details>
      )}
    </>
  );
}
