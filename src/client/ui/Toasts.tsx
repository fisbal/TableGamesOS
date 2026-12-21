import { useCallback, useMemo, useState } from 'react';
import { useI18n } from '../i18n';

export function useToasts() {
  const [items, setItems] = useState<{ id: number; text: string }[]>([]);
  const push = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs.slice(-2), { id, text }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 2600);
  }, []);
  return useMemo(() => ({ items, push }), [items, push]);
}

export function Toasts({ items }: { items: { id: number; text: string }[] }) {
  const { t } = useI18n();
  return (
    <div className="toasts" aria-live="assertive">
      {items.map((x) => (
        <div key={x.id} className="toast">
          {x.text.includes(':') ? t(x.text.split(':')[0]!, { word: x.text.split(':').slice(1).join(':') }) : t(x.text)}
        </div>
      ))}
    </div>
  );
}
