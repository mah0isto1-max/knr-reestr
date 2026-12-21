'use client';
import {
  Children,
  isValidElement,
  useId,
  useState,
  useRef,
  useLayoutEffect,
  type ReactNode,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

type Props = {
  children: ReactNode;
  className?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onValue?: (value: string) => void;
  required?: boolean;
  'aria-label'?: string;
};
export function Choice(props: Props) {
  const options = Children.toArray(props.children).flatMap((child) => {
    if (!isValidElement<{ children: ReactNode; value?: string }>(child)) return [];
    const text = Children.toArray(child.props.children).join('');
    return [{ text, value: child.props.value ?? text }];
  });
  const [current, set] = useState(props.defaultValue ?? options[0]?.value);
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === (props.value ?? current))
  );
  const selected = options[index];
  const button = useRef<HTMLButtonElement>(null),
    list = useRef<HTMLUListElement>(null);
  const [popup, place] = useState<{ dialog: HTMLDialogElement; style: CSSProperties } | null>(null);
  const [cursor, point] = useState(0);
  const id = useId();
  function close() {
    place(null);
  }
  function show() {
    const b = button.current!,
      dialog = b.closest('dialog');
    if (!dialog) return;
    const rect = b.getBoundingClientRect(),
      bounds = dialog.getBoundingClientRect();
    const below = bounds.bottom - rect.bottom - 14,
      above = rect.top - bounds.top - 14;
    const up = below < Math.min(245, options.length * 42 + 12) && above > below;
    point(index);
    place({
      dialog,
      style: {
        left: rect.left,
        width: rect.width,
        maxHeight: Math.min(260, up ? above : below),
        ...(up ? { bottom: window.innerHeight - rect.top + 5 } : { top: rect.bottom + 5 }),
      },
    });
  }
  function choose(i: number) {
    const option = options[i];
    if (!option) return;
    set(option.value);
    props.onValue?.(option.value);
    close();
    button.current?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    if (!popup) return;
    function outside(e: Event) {
      const target = e.target as Node;
      if (!list.current?.contains(target) && !button.current?.contains(target)) close();
    }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('scroll', outside, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('scroll', outside, true);
      window.removeEventListener('resize', close);
    };
  }, [popup]);
  useLayoutEffect(() => {
    if (popup) list.current?.children[cursor]?.scrollIntoView({ block: 'nearest' });
  }, [cursor, popup]);
  return (
    <>
      {props.name && <input type="hidden" name={props.name} value={selected?.value ?? ''} />}
      <button
        type="button"
        role="combobox"
        className={(props.className || '') + ' knr-choice'}
        ref={button}
        aria-label={props['aria-label']}
        aria-required={props.required}
        aria-expanded={!!popup}
        aria-controls={popup ? id : undefined}
        aria-activedescendant={popup ? id + cursor : undefined}
        onClick={() => (popup ? close() : show())}
        onKeyDown={(e) => {
          if (e.key === 'Tab') {
            close();
            return;
          }
          if (e.key === 'Escape' && popup) {
            e.preventDefault();
            e.stopPropagation();
            close();
            return;
          }
          if (!['ArrowUp', 'ArrowDown', 'Home', 'End', 'Enter', ' '].includes(e.key)) return;
          e.preventDefault();
          if (!popup) {
            show();
            return;
          }
          if (e.key === 'Enter' || e.key === ' ') choose(cursor);
          else
            point(
              e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? options.length - 1
                  : Math.max(0, Math.min(options.length - 1, cursor + (e.key === 'ArrowDown' ? 1 : -1)))
            );
        }}
      >
        <span>{selected?.text}</span>
        <ChevronDown size={15} />
      </button>
      {popup &&
        createPortal(
          <ul
            ref={list}
            id={id}
            role="listbox"
            style={popup.style}
            className="knr-options"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            {options.map((o, i) => (
              <li
                key={o.value}
                id={id + i}
                role="option"
                aria-selected={i === index}
                data-focus={cursor === i}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(i)}
              >
                <span>{o.text}</span>
                {i === index && <Check size={16} />}
              </li>
            ))}
          </ul>,
          popup.dialog
        )}
    </>
  );
}
