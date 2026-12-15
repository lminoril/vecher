import { useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowRight } from 'lucide-react';

interface NamePromptProps {
  initialName?: string;
  onSave: (name: string) => void;
}

export function NamePrompt({ initialName = '', onSave }: NamePromptProps) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = name.trim().replace(/\s+/g, ' ');
    if (Array.from(clean).length < 2) {
      setError('Напиши хотя бы пару букв — так будет приятнее.');
      return;
    }
    onSave(clean.slice(0, 40));
  }

  return (
    <div className="name-prompt" role="dialog" aria-modal="true" aria-labelledby="name-prompt-title">
      <div className="name-prompt__glow" aria-hidden="true" />
      <form className="name-prompt__card" onSubmit={submit} noValidate>
        <span className="eyebrow">Давай познакомимся</span>
        <h2 id="name-prompt-title">Как тебя зовут?</h2>
        <p>
          Имя будет приветствовать тебя в «Вечере» и подставится в анкету, если захочешь
          создать аккаунт. Оно хранится только на этом устройстве — вход не нужен.
        </p>
        <label className="name-prompt__field">
          <span>Имя</span>
          <input
            autoFocus
            type="text"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError(null);
            }}
            placeholder="Например, Саша"
            maxLength={40}
            autoComplete="given-name"
            aria-invalid={Boolean(error)}
          />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn--primary btn--lg">
          Продолжить
          <ArrowRight size={17} />
        </button>
      </form>
    </div>
  );
}
