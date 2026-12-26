import { createContext, useContext, useState, type ReactNode } from 'react';
import Toast, { type ToastAction, type ToastKind } from '../components/Toast';

interface Notice {
  id: number;
  message: string;
  kind: ToastKind;
  action?: ToastAction;
}

interface NoticeValue {
  notify: (message: string, kind?: ToastKind, action?: ToastAction) => void;
}

const NoticeContext = createContext<NoticeValue | null>(null);

export const NoticeProvider = ({ children }: { children: ReactNode }) => {
  const [notice, setNotice] = useState<Notice | null>(null);

  const notify = (message: string, kind: ToastKind = 'info', action?: ToastAction) =>
    setNotice({ id: Date.now(), message, kind, action });

  return (
    <NoticeContext.Provider value={{ notify }}>
      {children}
      <Toast
        key={notice?.id}
        message={notice?.message ?? null}
        kind={notice?.kind ?? 'info'}
        action={notice?.action}
        onHide={() => setNotice(null)}
      />
    </NoticeContext.Provider>
  );
};

export const useNotice = () => {
  const value = useContext(NoticeContext);
  if (!value) throw new Error('useNotice outside NoticeProvider');
  return value;
};
