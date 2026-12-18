import { useEffect, useRef, useState } from 'react';
import { LogOut, Settings2 } from 'lucide-react';
import { changeSettings, useSettings } from '../lib/settings';
import { useSession } from '../lib/session';
import { Button } from './ui/button';
import { VolumeSlider } from './volume-slider';
function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-2 text-xs font-medium">{label}</p>
      <div className="segments">
        {options.map(([option, name]) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === value}
            onClick={() => onChange(option)}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}
function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 text-sm">
      {label}
      <input
        type="checkbox"
        role="switch"
        className="switch"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}
export function ProfileMenu({
  onSignOut,
  signingOut,
}: {
  onSignOut: () => void;
  signingOut: boolean;
}) {
  const { user } = useSession();
  const settings = useSettings();
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  const name = user ? 'profile and settings' : 'settings';
  return (
    <div
      ref={menu}
      className="sm:relative"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        setOpen(false);
        button.current?.focus();
      }}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-label={`${open ? 'Close' : 'Open'} ${name}`}
        onClick={() => setOpen(!open)}
        className="profile-button"
      >
        {user ? (
          <span translate="no">{user.email.charAt(0).toUpperCase()}</span>
        ) : (
          <Settings2 size={18} />
        )}
      </button>
      {open && (
        <section aria-label="Settings" className="profile-panel">
          {user && (
            <p
              translate="no"
              className="truncate border-b border-border pb-4 text-sm font-medium"
              title={user.email}
            >
              {user.email}
            </p>
          )}
          <Choice
            label="Theme"
            value={settings.theme}
            options={[
              ['dark', 'Dark'],
              ['light', 'Light'],
              ['system', 'Automatic'],
            ]}
            onChange={(theme) => changeSettings({ theme })}
          />
          <Choice
            label="Text size"
            value={settings.text}
            options={[
              ['normal', 'Normal'],
              ['large', 'Large'],
              ['larger', 'Larger'],
            ]}
            onChange={(text) => changeSettings({ text })}
          />
          <Switch
            label="High contrast"
            checked={settings.contrast}
            onChange={(contrast) => changeSettings({ contrast })}
          />
          <Switch
            label="Less motion"
            checked={settings.calm}
            onChange={(calm) => changeSettings({ calm })}
          />
          <Switch
            label="Play trailers on hover"
            checked={settings.previews}
            onChange={(previews) => changeSettings({ previews })}
          />
          <Switch
            label="Preview sound"
            checked={settings.sound}
            onChange={(sound) => changeSettings({ sound })}
          />
          <VolumeSlider sound={settings.sound} />
          {user && (
            <div className="border-t border-border pt-3">
              <Button
                variant="ghost"
                className="w-full justify-start px-2"
                onClick={onSignOut}
                disabled={signingOut}
              >
                <LogOut />
                Sign out
              </Button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
