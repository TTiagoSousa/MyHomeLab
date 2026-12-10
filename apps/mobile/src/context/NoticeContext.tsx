import { createContext, useContext, useState, type ReactNode } from 'react';
import Toast, { type ToastKind } from '../components/Toast';

interface Notice {
  id: number;
  message: string;
  kind: ToastKind;
}

interface NoticeValue {
  notify: (message: string, kind?: ToastKind) => void;
}

const NoticeContext = createContext<NoticeValue | null>(null);

export const NoticeProvider = ({ children }: { children: ReactNode }) => {
  const [notice, setNotice] = useState<Notice | null>(null);

  const notify = (message: string, kind: ToastKind = 'info') => setNotice({ id: Date.now(), message, kind });

  return (
    <NoticeContext.Provider value={{ notify }}>
      {children}
      <Toast key={notice?.id} message={notice?.message ?? null} kind={notice?.kind ?? 'info'} onHide={() => setNotice(null)} />
    </NoticeContext.Provider>
  );
};

export const useNotice = () => {
  const value = useContext(NoticeContext);
  if (!value) throw new Error('useNotice outside NoticeProvider');
  return value;
};
