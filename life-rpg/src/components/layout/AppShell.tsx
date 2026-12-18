import { Suspense, useLayoutEffect } from 'react';
import { useLocation, useOutlet } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/db';
import { BottomNav } from './BottomNav';
import { InlineLoading } from '@/components/ui/LoadingScreen';

/** Marco de la app: contenido con transición entre pantallas + barra de navegación inferior. */
export function AppShell() {
  const location = useLocation();
  const outlet = useOutlet();
  const inSystem = location.pathname.startsWith('/system');

  const unread =
    useLiveQuery(async () => {
      const settings = await db.settings.get('settings');
      const last = await db.systemMessages.orderBy('createdAt').last();
      if (!last || last.role !== 'system') return false;
      return last.createdAt > (settings?.systemSeenAt ?? '');
    }, []) ?? false;

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        <motion.main
          key={location.pathname}
          className="relative z-10"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
        >
          <Suspense fallback={<div className="page"><InlineLoading /></div>}>{outlet}</Suspense>
        </motion.main>
      </AnimatePresence>
      <BottomNav systemUnread={unread && !inSystem} />
    </>
  );
}
