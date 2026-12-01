import styles from './Placeholder.module.css';

/** Clearly-marked stand-in shown until real photographs are added to /public/images. */
export function Placeholder({ label, variant }: { label: string; variant: 'group' | 'portrait' }) {
  const folder = variant === 'group' ? 'images/group/' : 'images/individual/';
  return (
    <div className={`${styles.placeholder} ${styles[variant]}`} role="img" aria-label={`${label} — placeholder`}>
      <svg className={styles.icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden>
        {variant === 'group' ? (
          <>
            <circle cx="8" cy="9" r="2.6" />
            <circle cx="16" cy="9" r="2.6" />
            <path d="M3 19c.6-3 2.6-4.6 5-4.6s4.4 1.6 5 4.6M11 19c.6-3 2.6-4.6 5-4.6s4.4 1.6 5 4.6" />
          </>
        ) : (
          <>
            <circle cx="12" cy="8.5" r="3.4" />
            <path d="M5 20c.9-4 3.6-6 7-6s6.1 2 7 6" />
          </>
        )}
      </svg>
      <span className={styles.label}>{label}</span>
      <span className={styles.hint}>add to {folder}</span>
    </div>
  );
}
