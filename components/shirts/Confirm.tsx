'use client';

import { useState } from 'react';
import styles from './admin.module.css';

/** A button that needs a second click before it does anything destructive. */
export function Confirm({ label, confirm, disabled, onConfirm }: { label: string; confirm: string; disabled?: boolean; onConfirm: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <button
      type="button"
      disabled={disabled}
      className={sure ? styles.danger : undefined}
      onClick={() => {
        if (sure) onConfirm();
        setSure(!sure);
      }}
      onBlur={() => setSure(false)}
      onMouseLeave={() => setSure(false)}
    >
      {sure ? confirm : label}
    </button>
  );
}
