import styles from './loading.module.css';

export default function AppLoading() {
  return (
    <div className={styles.page} aria-busy="true" aria-label="Carregando página">
      <div className={styles.headerBlock}>
        <div className={`${styles.titleSkeleton} ${styles.shimmer}`} />
        <div className={`${styles.subSkeleton} ${styles.shimmer}`} />
      </div>

      <div className={styles.cardsGrid}>
        <div className={`${styles.cardSkeleton} ${styles.shimmer}`} />
        <div className={`${styles.cardSkeleton} ${styles.shimmer}`} />
        <div className={`${styles.cardSkeleton} ${styles.shimmer}`} />
      </div>

      <div className={`${styles.panelSkeleton} ${styles.shimmer}`} />
      <div className={`${styles.panelSkeleton} ${styles.shimmer}`} />
    </div>
  );
}
