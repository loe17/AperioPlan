import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Field, Modal } from './ui';

export interface PromptOptions {
  title: string;
  label?: string;
  placeholder?: string;
  defaultValue?: string;
  hint?: string;
  type?: 'text' | 'password' | 'url';
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  /** Wenn true, bleibt der Bestätigen-Button bei leerem Text deaktiviert */
  required?: boolean;
}

export function PromptModal({
  title,
  label,
  placeholder,
  defaultValue = '',
  hint,
  type = 'text',
  confirmLabel = 'OK',
  cancelLabel = 'Abbrechen',
  danger = false,
  required = false,
  onSubmit,
  onCancel,
}: PromptOptions & { onSubmit: (value: string) => void; onCancel: () => void }) {
  const [val, setVal] = useState(defaultValue);
  const canSubmit = !required || Boolean(val.trim());
  const submit = () => { if (canSubmit) onSubmit(val); };

  return (
    <Modal
      size="sm"
      title={title}
      onClose={onCancel}
      footer={(
        <>
          <button type="button" className="btn" onClick={onCancel}>{cancelLabel}</button>
          <button type="button" className={`btn ${danger ? 'danger' : 'primary'}`} disabled={!canSubmit} onClick={submit}>{confirmLabel}</button>
        </>
      )}
    >
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field label={label ?? ''} hint={hint} required={required}>
          <input
            autoFocus
            type={type}
            value={val}
            placeholder={placeholder}
            autoComplete={type === 'password' ? 'off' : undefined}
            onChange={(e) => setVal(e.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}

type AskFn = (opts: PromptOptions) => Promise<string | null>;

const PromptCtx = createContext<AskFn>(async () => null);

/** Öffnet einen barrierefreien Eingabe-Dialog (ersetzt window.prompt). Abbrechen liefert null. */
export const usePrompt = () => useContext(PromptCtx);

export function PromptProvider({ children }: { children: ReactNode }) {
  const [req, setReq] = useState<{ opts: PromptOptions; resolve: (v: string | null) => void } | null>(null);

  const ask = useCallback<AskFn>((opts) => new Promise((resolve) => {
    setReq((prev) => {
      prev?.resolve(null);
      return { opts, resolve };
    });
  }), []);

  return (
    <PromptCtx.Provider value={ask}>
      {children}
      {req && (
        <PromptModal
          {...req.opts}
          onSubmit={(v) => { const r = req.resolve; setReq(null); r(v); }}
          onCancel={() => { const r = req.resolve; setReq(null); r(null); }}
        />
      )}
    </PromptCtx.Provider>
  );
}
