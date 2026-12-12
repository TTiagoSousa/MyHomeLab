import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { menuItems } from "../../Containers/Navigation/Home_Navigation/Menu_Itins";

const APP_NAME = 'MyHomeLab';

const menuEntries = menuItems.flatMap((item) => [
  ...(item.path ? [{ path: item.path, labelKey: item.labelKey }] : []),
  ...(item.subItems ?? []).filter((sub) => sub.path).map((sub) => ({ path: sub.path!, labelKey: sub.labelKey })),
]);

const HOME_PATHS = ['/', '/MyHomeLab', '/MyHomeLab/'];

const labelKeyFor = (pathname: string) =>
  HOME_PATHS.includes(pathname) ? 'menu.today' : menuEntries
    .filter((entry) => pathname === entry.path || pathname.startsWith(`${entry.path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0]?.labelKey;

export const useDocumentTitle = () => {
  const { t } = useTranslation('nav');
  const { pathname } = useLocation();

  useEffect(() => {
    const labelKey = labelKeyFor(pathname);
    document.title = labelKey ? `${t(labelKey)} · ${APP_NAME}` : APP_NAME;
  }, [pathname, t]);
};
