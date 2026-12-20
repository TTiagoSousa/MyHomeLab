import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { MailAccountLabels, MailFilter } from '../../api/mail';
import Icon, { type IconName } from '../../components/Icon';
import { useColors } from '../../theme/useColors';
import { SYSTEM_FOLDERS, accountNodeKey, accountTone, accountUnreadInLabels, labelTree, systemUnread, type LabelNode } from './mailFormat';

const FOLDER_ICONS: Record<(typeof SYSTEM_FOLDERS)[number], IconName> = {
  INBOX: 'inbox',
  STARRED: 'star',
  IMPORTANT: 'important',
  SENT: 'send',
  DRAFT: 'draft',
  ALL: 'allMail',
  SPAM: 'spam',
  TRASH: 'trash',
};

interface MailFoldersProps {
  visible: boolean;
  accounts: MailAccountLabels[];
  filter: MailFilter;
  onPick: (change: Partial<MailFilter>) => void;
  onClose: () => void;
}

const Row = ({
  icon,
  iconColor,
  label,
  count,
  active,
  depth = 0,
  onPress,
  leading,
  trailing,
}: {
  icon: IconName;
  iconColor?: string;
  label: string;
  count?: number;
  active: boolean;
  depth?: number;
  onPress: () => void;
  leading?: ReactNode;
  trailing?: ReactNode;
}) => {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { paddingLeft: leading === undefined ? 14 : 2 + depth * 18 },
        active && { backgroundColor: colors.accentSoft },
        pressed && !active && { backgroundColor: colors.surfaceHigh },
      ]}
    >
      {leading}
      <Icon name={icon} color={iconColor ?? (active ? colors.accent : colors.textSoft)} size={20} />
      <Text style={[styles.rowText, { color: active ? colors.accent : colors.text, fontWeight: active ? '600' : '400' }]} numberOfLines={1}>
        {label}
      </Text>
      {count ? <Text style={[styles.count, { color: active ? colors.accent : colors.textSoft }]}>{count}</Text> : null}
      {trailing}
    </Pressable>
  );
};

const MailFolders = ({ visible, accounts, filter, onPick, onClose }: MailFoldersProps) => {
  const { t } = useTranslation();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [expanded, setExpanded] = useState<string[]>([]);
  const byAccount = !filter.accountId && accounts.length > 1;
  const single = accounts.find((account) => account.accountId === filter.accountId) ?? (accounts.length === 1 ? accounts[0] : undefined);
  const nodes: (LabelNode & { accountId: string; isAccount?: boolean })[] = byAccount
    ? accounts.flatMap((account) => [
        {
          key: accountNodeKey(account.accountId),
          id: null,
          name: account.email,
          depth: 0,
          color: accountTone(accounts, account.accountId),
          unread: accountUnreadInLabels(account),
          parents: [],
          hasChildren: account.labels.some((label) => label.type === 'user'),
          accountId: account.accountId,
          isAccount: true,
        },
        ...labelTree(account, 1).map((node) => ({ ...node, accountId: account.accountId })),
      ])
    : single
      ? labelTree(single).map((node) => ({ ...node, accountId: single.accountId }))
      : [];
  const shown = nodes.filter((node) => node.parents.every((key) => expanded.includes(key)));
  const keepFolder = (accountId: string) =>
    onPick({ accountId, labelName: '', labelId: SYSTEM_FOLDERS.some((folder) => folder === filter.labelId) ? filter.labelId : 'INBOX' });

  const pick = (change: Partial<MailFilter>) => {
    onPick(change);
    onClose();
  };

  const toggle = (key: string) => setExpanded((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]));

  return (
    <Modal visible={visible} transparent animationType='fade' onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <View
          style={[
            styles.panel,
            { width: Math.min(340, width * 0.86), backgroundColor: colors.sidebar, borderRightColor: colors.border, paddingTop: insets.top + 8, paddingBottom: insets.bottom },
          ]}
        >
          <ScrollView contentContainerStyle={styles.content}>
            <Text style={[styles.section, { color: colors.textFaint }]}>{t('mail.folders.accounts')}</Text>
            <Row icon='allMail' label={t('mail.allAccounts')} active={!filter.accountId} onPress={() => keepFolder('')} />
            {accounts.map((account) => (
              <Row
                key={account.accountId}
                icon='mail'
                iconColor={accountTone(accounts, account.accountId)}
                label={account.email}
                active={filter.accountId === account.accountId}
                onPress={() => keepFolder(account.accountId)}
                trailing={account.error ? <Icon name='info' color={colors.danger} size={16} /> : undefined}
              />
            ))}
            <View style={[styles.divider, { backgroundColor: colors.border }]} />
            <Text style={[styles.section, { color: colors.textFaint }]}>{t('mail.folders.label')}</Text>
            {SYSTEM_FOLDERS.map((folder) => (
              <Row
                key={folder}
                icon={FOLDER_ICONS[folder]}
                label={t(`mail.folders.${folder}`)}
                count={['INBOX', 'DRAFT', 'SPAM'].includes(folder) ? systemUnread(accounts, filter.accountId, folder) : undefined}
                active={!filter.labelName && filter.labelId === folder}
                onPress={() => pick({ labelId: folder, labelName: '' })}
              />
            ))}
            <View style={[styles.divider, { backgroundColor: colors.border }]} />
            <Text style={[styles.section, { color: colors.textFaint }]}>{t('mail.labels.label')}</Text>
            {!shown.length && <Text style={[styles.empty, { color: colors.textFaint }]}>{t('mail.labels.none')}</Text>}
            {shown.map((node) => {
              const open = expanded.includes(node.key);
              return (
                <Row
                  key={node.key}
                  icon={node.isAccount ? 'mail' : 'label'}
                  iconColor={node.color ?? colors.textSoft}
                  label={node.name}
                  count={node.unread || undefined}
                  depth={node.depth}
                  active={Boolean(node.id) && filter.accountId === node.accountId && filter.labelId === node.id}
                  onPress={() => (node.id ? pick({ accountId: node.accountId, labelId: node.id, labelName: '' }) : toggle(node.key))}
                  leading={
                    node.hasChildren ? (
                      <Pressable
                        accessibilityRole='button'
                        accessibilityState={{ expanded: open }}
                        accessibilityLabel={t(open ? 'mail.labels.collapse' : 'mail.labels.expand', { name: node.name })}
                        onPress={() => toggle(node.key)}
                        style={({ pressed }) => [styles.chevron, pressed && { backgroundColor: colors.surfaceHigh }]}
                      >
                        <Icon name={open ? 'chevronDown' : 'chevronRight'} color={colors.textSoft} size={22} />
                      </Pressable>
                    ) : (
                      <View style={styles.chevronSpace} />
                    )
                  }
                />
              );
            })}
          </ScrollView>
        </View>
        <Pressable accessibilityRole='button' accessibilityLabel={t('mail.close')} onPress={onClose} style={[styles.scrim, { backgroundColor: colors.overlay }]} />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, flexDirection: 'row' },
  panel: { height: '100%', borderRightWidth: StyleSheet.hairlineWidth },
  scrim: { flex: 1 },
  content: { paddingHorizontal: 8, paddingBottom: 24 },
  section: { fontSize: 12, fontWeight: '600', paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 44, paddingRight: 10, borderRadius: 10 },
  rowText: { flex: 1, fontSize: 15 },
  count: { fontSize: 13, fontWeight: '600' },
  chevron: { width: 44, alignSelf: 'stretch', marginRight: -8, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  chevronSpace: { width: 44, marginRight: -8 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 8, marginHorizontal: 14 },
  empty: { fontSize: 13, paddingHorizontal: 14, paddingVertical: 6 },
});

export default MailFolders;
