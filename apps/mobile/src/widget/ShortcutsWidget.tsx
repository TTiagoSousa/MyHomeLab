import { FlexWidget, SvgWidget, TextWidget } from 'react-native-android-widget';
import type { QuickShortcut } from '../api/shortcuts';
import { iconSvg } from '../components/Icon';
import i18n from '../i18n';
import { shortcutIcon, shortcutTitle, shortcutToday } from '../screens/shortcuts/shortcutLook';

export const SHORTCUTS_WIDGET = 'Shortcuts';
export const RUN_SHORTCUT = 'RUN_SHORTCUT';
export const WIDGET_SHORTCUTS = 4;

const COLORS = {
  background: '#191A1F',
  tile: '#22232A',
  text: '#F1F2F4',
  faint: '#8A8F99',
  accent: '#6B93FF',
} as const;

export const asksValue = (shortcut: QuickShortcut) => shortcut.kind === 'WEIGHT' || shortcut.kind === 'MOOD';

const Tile = ({ shortcut }: { shortcut: QuickShortcut }) => (
  <FlexWidget
    clickAction={asksValue(shortcut) ? 'OPEN_APP' : RUN_SHORTCUT}
    clickActionData={{ id: shortcut.id }}
    accessibilityLabel={shortcutTitle(shortcut)}
    style={{
      flex: 1,
      height: 'match_parent',
      marginHorizontal: 3,
      borderRadius: 14,
      backgroundColor: COLORS.tile,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'column',
      padding: 4,
    }}
  >
    <SvgWidget svg={iconSvg(shortcutIcon(shortcut.icon), COLORS.accent)} style={{ height: 24, width: 24 }} />
    <TextWidget text={shortcutTitle(shortcut)} maxLines={1} truncate='END' style={{ fontSize: 11, color: COLORS.text, marginTop: 4 }} />
    <TextWidget text={shortcutToday(shortcut) || ' '} maxLines={1} style={{ fontSize: 10, color: COLORS.faint }} />
  </FlexWidget>
);

const ShortcutsWidget = ({ shortcuts }: { shortcuts: QuickShortcut[] }) => {
  const shown = shortcuts.slice(0, WIDGET_SHORTCUTS);
  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: COLORS.background,
        borderRadius: 20,
        padding: 8,
        flexDirection: 'column',
      }}
    >
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: 'match_parent', paddingHorizontal: 4, paddingBottom: 6 }}>
        <TextWidget text='MyHomeLab' style={{ fontSize: 13, fontWeight: '700', color: COLORS.text }} />
        <FlexWidget
          clickAction='OPEN_APP'
          accessibilityLabel={i18n.t('widget.jarvis')}
          style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.tile, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 }}
        >
          <SvgWidget svg={iconSvg('chat', COLORS.accent)} style={{ height: 14, width: 14 }} />
          <TextWidget text={i18n.t('widget.jarvis')} style={{ fontSize: 11, color: COLORS.text, marginLeft: 6 }} />
        </FlexWidget>
      </FlexWidget>
      {shown.length ? (
        <FlexWidget style={{ flex: 1, flexDirection: 'row', width: 'match_parent' }}>
          {shown.map((shortcut) => (
            <Tile key={shortcut.id} shortcut={shortcut} />
          ))}
        </FlexWidget>
      ) : (
        <FlexWidget clickAction='OPEN_APP' style={{ flex: 1, width: 'match_parent', alignItems: 'center', justifyContent: 'center' }}>
          <TextWidget text={i18n.t('widget.empty')} style={{ fontSize: 12, color: COLORS.faint }} />
        </FlexWidget>
      )}
    </FlexWidget>
  );
};

export default ShortcutsWidget;
