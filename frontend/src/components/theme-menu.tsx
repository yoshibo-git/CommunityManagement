'use client';

import { useId, useRef, useState } from 'react';
import { Icon } from './icon';
import { themes, type Theme } from '@/lib/theme';

const icons = { light: 'sun', dark: 'moon', 'eye-care': 'eye' } as const;
const options = Object.keys(themes) as Theme[];

function persistTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.cookie = `cm_theme=${theme}; Path=/; SameSite=Lax; Max-Age=31536000${location.protocol === 'https:' ? '; Secure' : ''}`;
}

export function ThemeMenu({ initialTheme }: { initialTheme: Theme }) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [theme, setTheme] = useState(initialTheme);
  const [open, setOpen] = useState(false);

  function select(value: Theme) {
    setTheme(value);
    persistTheme(value);
    panel.current?.hidePopover();
    trigger.current?.focus();
  }

  return <div className="theme-menu">
    <button ref={trigger} type="button" className="icon-button theme-trigger" popoverTarget={id}
      aria-label={`Giao diện: ${themes[theme]}`} title="Giao diện" aria-expanded={open} aria-controls={id}>
      <Icon name={icons[theme]} />
    </button>
    <div id={id} ref={panel} popover="auto" className="theme-popover surface" onToggle={(event) => {
      const shown = event.newState === 'open';
      setOpen(shown);
      if (shown && trigger.current && panel.current) {
        const edge = trigger.current.getBoundingClientRect();
        panel.current.style.setProperty('--theme-menu-top', `${edge.bottom + 8}px`);
        panel.current.style.setProperty('--theme-menu-end', `${Math.max(12, document.documentElement.clientWidth - edge.right)}px`);
        panel.current.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
      }
    }}>
      <div className="theme-popover-title">Giao diện</div>
      <div role="menu" aria-label="Chọn giao diện" onKeyDown={(event) => {
        const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = { ArrowDown: (index + 1) % buttons.length, ArrowUp: (index + buttons.length - 1) % buttons.length, Home: 0, End: buttons.length - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        buttons[next]?.focus();
      }}>
        {options.map((value) => <button key={value} type="button" role="menuitemradio" aria-checked={theme === value}
          tabIndex={theme === value ? 0 : -1} className="theme-option" onClick={() => select(value)}>
          <Icon name={icons[value]} /><span>{themes[value]}</span>{theme === value && <Icon name="check" />}
        </button>)}
      </div>
    </div>
  </div>;
}
