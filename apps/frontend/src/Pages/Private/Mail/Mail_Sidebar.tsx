import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as Icon from '../../../Imports/icons';
import type { MailLabel } from '../../../Hooks/Mail/mailTypes';

export interface Sidebar_Label {
  key: string;
  name: string;
  color: string | null;
  unread: number | null;
  label: MailLabel | null;
  accountId: string | null;
  targets: { accountId: string; id: string }[];
}

interface Tree_Node {
  path: string;
  segment: string;
  depth: number;
  item: Sidebar_Label | null;
  children: Tree_Node[];
}

interface Mail_Sidebar_Props {
  folderCounts: Record<string, number>;
  labels: Sidebar_Label[];
  loading: boolean;
  activeKey: string;
  onFolder: (labelId: string) => void;
  onLabel: (item: Sidebar_Label) => void;
  onNewLabel: () => void;
  onEditLabel: (item: Sidebar_Label) => void;
  onVisible: (targets: { accountId: string; id: string }[]) => void;
}

const FOLDERS = ['INBOX', 'STARRED', 'IMPORTANT', 'SENT', 'DRAFT', 'ALL', 'SPAM', 'TRASH'];
const EXPANDED_KEY = 'mail:expanded';
const MAX_MATCHES = 120;

const FOLDER_ICONS: Record<string, () => React.JSX.Element> = {
  INBOX: () => <Icon.Inbox />,
  STARRED: () => <Icon.Star />,
  IMPORTANT: () => <Icon.Spark />,
  SENT: () => <Icon.Send />,
  DRAFT: () => <Icon.Pencil />,
  ALL: () => <Icon.Archive />,
  SPAM: () => <Icon.Shield />,
  TRASH: () => <Icon.Trash />,
};

const buildTree = (labels: Sidebar_Label[]) => {
  const roots: Tree_Node[] = [];
  const byPath = new Map<string, Tree_Node>();
  [...labels]
    .sort((left, right) => left.name.localeCompare(right.name))
    .forEach((label) => {
      const parts = label.name.split('/').filter(Boolean);
      parts.forEach((segment, index) => {
        const path = parts.slice(0, index + 1).join('/');
        const key = path.toLowerCase();
        let node = byPath.get(key);
        if (!node) {
          node = { path, segment, depth: index, item: null, children: [] };
          byPath.set(key, node);
          if (index === 0) roots.push(node);
          else byPath.get(parts.slice(0, index).join('/').toLowerCase())?.children.push(node);
        }
        if (index === parts.length - 1) node.item = label;
      });
    });
  return roots;
};

const hasUnreadBelow = (node: Tree_Node): boolean => node.children.some((child) => (child.item?.unread ?? 0) > 0 || hasUnreadBelow(child));

const readExpanded = () => {
  try {
    return JSON.parse(localStorage.getItem(EXPANDED_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
};

const Mail_Sidebar = ({ folderCounts, labels, loading, activeKey, onFolder, onLabel, onNewLabel, onEditLabel, onVisible }: Mail_Sidebar_Props) => {
  const { t } = useTranslation('mail');
  const [expanded, setExpanded] = useState<string[]>(readExpanded);
  const [filter, setFilter] = useState('');
  const tree = buildTree(labels);
  const needle = filter.trim().toLowerCase();
  const matches = needle ? labels.filter((item) => item.name.toLowerCase().includes(needle)).slice(0, MAX_MATCHES) : [];

  const shown: Tree_Node[] = [];
  const walk = (nodes: Tree_Node[]) =>
    nodes.forEach((node) => {
      shown.push(node);
      if (expanded.includes(node.path.toLowerCase())) walk(node.children);
    });
  walk(tree);

  const visibleTargets = (needle ? matches : shown.map((node) => node.item).filter((item): item is Sidebar_Label => Boolean(item))).flatMap((item) => item.targets);
  const visibleKey = visibleTargets.map((target) => `${target.accountId}:${target.id}`).join(',');

  useEffect(() => {
    if (visibleTargets.length) onVisible(visibleTargets);
  }, [visibleKey]);

  const toggle = (path: string) => {
    const key = path.toLowerCase();
    const next = expanded.includes(key) ? expanded.filter((item) => item !== key) : [...expanded, key];
    setExpanded(next);
    localStorage.setItem(EXPANDED_KEY, JSON.stringify(next));
  };

  const renderRow = (item: Sidebar_Label | null, label: string, depth: number, node: Tree_Node | null) => {
    const open = node ? expanded.includes(node.path.toLowerCase()) : false;
    const children = node ? node.children.length > 0 : false;
    const key = item?.key ?? `path:${node?.path}`;
    return (
      <div key={key} className={`Mail_Tree_Row${item && activeKey === item.key ? ' active' : ''}`} style={{ ['--depth' as string]: depth }}>
        {children ? (
          <button type='button' className={`Mail_Tree_Toggle${open ? ' open' : ''}`} onClick={() => node && toggle(node.path)} aria-expanded={open} aria-label={t(open ? 'labels.collapse' : 'labels.expand', { name: label })}>
            <Icon.Chevron />
          </button>
        ) : (
          <span className='Mail_Tree_Spacer' />
        )}
        <button
          type='button'
          className='Mail_Tree_Main'
          onClick={() => (item ? onLabel(item) : node && toggle(node.path))}
          title={item?.name ?? node?.path ?? label}
        >
          <span className='Mail_Label_Dot' style={item?.color ? { background: item.color } : undefined} />
          <span className='Mail_Folder_Name'>{label}</span>
          {(item?.unread ?? 0) > 0 ? (
            <span className='Mail_Folder_Count'>{item?.unread}</span>
          ) : (
            node && !open && hasUnreadBelow(node) && <span className='Mail_Tree_Hint' aria-label={t('labels.unreadInside')} />
          )}
        </button>
        {item?.label && (
          <button type='button' className='Mail_Folder_Edit' onClick={() => onEditLabel(item)} aria-label={t('labels.edit', { name: item.name })} title={t('labels.edit', { name: item.name })}>
            <Icon.Pencil />
          </button>
        )}
      </div>
    );
  };

  return (
    <nav className='Mail_Sidebar' aria-label={t('folders.label')}>
      <div className='Mail_Sidebar_Folders'>
        {FOLDERS.map((folder) => (
          <button key={folder} type='button' className={`Mail_Folder${activeKey === `folder:${folder}` ? ' active' : ''}`} onClick={() => onFolder(folder)}>
            <span className='Mail_Folder_Icon'>{FOLDER_ICONS[folder]()}</span>
            <span className='Mail_Folder_Name'>{t(`folders.${folder}`)}</span>
            {(folderCounts[folder] ?? 0) > 0 && <span className='Mail_Folder_Count'>{folderCounts[folder].toLocaleString()}</span>}
          </button>
        ))}
      </div>

      <div className='Mail_Sidebar_Labels'>
        <div className='Mail_Sidebar_Head'>
          <span className='Mail_Sidebar_Label'>{t('labels.label')}</span>
          <span className='Mail_Sidebar_Total'>{labels.length > 0 && labels.length}</span>
          <button type='button' className='Mail_Icon_Button small' onClick={onNewLabel} aria-label={t('labels.new')} title={t('labels.new')}>
            <Icon.Plus />
          </button>
        </div>
        {labels.length > 8 && (
          <label className='Mail_Sidebar_Filter'>
            <Icon.Search />
            <input type='search' value={filter} placeholder={t('labels.filter')} aria-label={t('labels.filter')} onChange={(event) => setFilter(event.target.value)} />
          </label>
        )}
        <div className='Mail_Tree'>
          {labels.length === 0 && <span className='Mail_Sidebar_Empty'>{t(loading ? 'labels.loading' : 'labels.none')}</span>}
          {needle
            ? matches.length
              ? matches.map((item) => renderRow(item, item.name, 0, null))
              : <span className='Mail_Sidebar_Empty'>{t('labels.noMatch')}</span>
            : shown.map((node) => renderRow(node.item, node.segment, node.depth, node))}
        </div>
      </div>
    </nav>
  );
};

export default Mail_Sidebar;
