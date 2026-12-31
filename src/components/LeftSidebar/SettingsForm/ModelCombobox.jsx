import { useEffect, useMemo, useRef, useState } from 'react';
import styles from './ModelCombobox.module.css';

/**
 * Searchable replacement for a long <select>.
 * Props: id, models [{id, name, provider}], value (model id), onChange(id), disabled, placeholder
 */
export default function ModelCombobox({ id, models, value, onChange, disabled, placeholder = 'Search models...' }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const rootRef = useRef(null);
  const listRef = useRef(null);

  const label = (m) => `${m.provider}: ${m.name}`;
  const selected = models.find((m) => m.id === value);

  const filtered = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return models;
    return models.filter((m) => {
      const haystack = `${m.provider} ${m.name} ${m.id}`.toLowerCase();
      return terms.every((t) => haystack.includes(t));
    });
  }, [models, query]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const choose = (model) => {
    onChange(model.id);
    setOpen(false);
    setQuery('');
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && open && filtered[active]) {
      e.preventDefault();
      choose(filtered[active]);
    } else if (e.key === 'Escape') {
      if (open) e.preventDefault(); // the list takes it, not Settings
      setOpen(false);
      setQuery('');
    }
  };

  return (
    <div className={styles.root} ref={rootRef}>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        autoComplete="off"
        className={styles.input}
        disabled={disabled}
        placeholder={selected ? label(selected) : placeholder}
        value={open ? query : selected ? label(selected) : value || ''}
        onFocus={(e) => {
          setOpen(true);
          setActive(0);
          e.target.select();
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
      />
      {open && !disabled && (
        <ul className={styles.list} id={`${id}-list`} role="listbox" ref={listRef}>
          {filtered.length === 0 ? (
            <li className={styles.empty}>No models match</li>
          ) : (
            filtered.map((m, i) => (
              <li
                key={m.id}
                role="option"
                aria-selected={m.id === value}
                className={`${styles.option} ${i === active ? styles.active : ''} ${m.id === value ? styles.selected : ''}`}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(m);
                }}
              >
                {label(m)}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
