import { createContext, useContext, useState, type ReactNode } from 'react';

export type BarTab = 'chat' | 'conversations' | 'mail' | 'shortcuts';

export type MenuPage = 'today' | 'health' | 'calendar' | 'todos';

export type TabName = BarTab | MenuPage;

export const TABS: BarTab[] = ['chat', 'conversations', 'mail', 'shortcuts'];

export const MENU_PAGES: MenuPage[] = ['today', 'health', 'calendar', 'todos'];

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
