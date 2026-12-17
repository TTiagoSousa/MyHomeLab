import { createContext, useContext, useState, type ReactNode } from 'react';

export type TabName = 'chat' | 'conversations' | 'shortcutOne' | 'shortcutTwo';

export const TABS: TabName[] = ['chat', 'conversations', 'shortcutOne', 'shortcutTwo'];

interface TabValue {
  tab: TabName;
  setTab: (tab: TabName) => void;
}

const TabContext = createContext<TabValue | null>(null);

export const TabProvider = ({ children }: { children: ReactNode }) => {
  const [tab, setTab] = useState<TabName>('chat');
  return <TabContext.Provider value={{ tab, setTab }}>{children}</TabContext.Provider>;
};

export const useTab = () => {
  const value = useContext(TabContext);
  if (!value) throw new Error('useTab outside TabProvider');
  return value;
};
