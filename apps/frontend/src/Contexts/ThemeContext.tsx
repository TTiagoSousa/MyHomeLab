import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

type ThemeMode = 'dark' | 'light' | 'auto';
export type ThemeStyle = 'business' | 'jarvis';

interface ThemeContextType {
  mode: ThemeMode;
  style: ThemeStyle;
  isDark: boolean;
  handleDarkMode: () => void;
  handleLightMode: () => void;
  handleAutoMode: () => void;
  handleStyle: (style: ThemeStyle) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

interface ThemeProviderProps {
  children: ReactNode;
}

const AUTO_CHECK_INTERVAL_MS = 60 * 1000;
const BUSINESS_FONT_LINK_ID = 'business-style-font';
const BUSINESS_FONT_URL = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap';

const readStorage = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const storedStyle = (): ThemeStyle => (readStorage('style') === 'jarvis' ? 'jarvis' : 'business');

const storedMode = (): ThemeMode => {
  const value = readStorage('mode');
  return value === 'light' || value === 'auto' ? value : 'dark';
};

const isNightHour = () => {
  const hour = new Date().getHours();
  return hour >= 20 || hour < 7;
};

const resolveDark = (mode: ThemeMode) => mode === 'dark' || (mode === 'auto' && isNightHour());

const loadBusinessFont = () => {
  if (document.getElementById(BUSINESS_FONT_LINK_ID)) return;
  const link = document.createElement('link');
  link.id = BUSINESS_FONT_LINK_ID;
  link.rel = 'stylesheet';
  link.href = BUSINESS_FONT_URL;
  document.head.appendChild(link);
};

export function ThemeProvider({ children }: ThemeProviderProps) {
  const [mode, setMode] = useState<ThemeMode>(storedMode);
  const [style, setStyle] = useState<ThemeStyle>(storedStyle);
  const [isDark, setIsDark] = useState(() => resolveDark(storedMode()));

  useEffect(() => {
    setIsDark(resolveDark(mode));
    if (mode !== 'auto') return;
    const timer = window.setInterval(() => setIsDark(resolveDark('auto')), AUTO_CHECK_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [mode]);

  useEffect(() => {
    if (style === 'business') loadBusinessFont();
    document.body.className = `${isDark ? 'Dark_Mode' : 'Light_Mode'}${style === 'business' ? ' Business_Style' : ''}`;
  }, [isDark, style]);

  const saveMode = (next: ThemeMode) => {
    localStorage.setItem('mode', next);
    setMode(next);
  };

  const handleDarkMode = () => saveMode('dark');
  const handleLightMode = () => saveMode('light');
  const handleAutoMode = () => saveMode('auto');

  const handleStyle = (next: ThemeStyle) => {
    localStorage.setItem('style', next);
    setStyle(next);
  };

  return (
    <ThemeContext.Provider
      value={{
        mode,
        style,
        isDark,
        handleDarkMode,
        handleLightMode,
        handleAutoMode,
        handleStyle,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);

  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }

  return context;
}
