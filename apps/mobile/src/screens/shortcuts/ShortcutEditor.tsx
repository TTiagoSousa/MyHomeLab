import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../api/errorText';
import {
  SHORTCUT_ICONS,
  SHORTCUT_KINDS,
  createShortcut,
  deleteShortcut,
  intakeCatalog,
  updateShortcut,
  type IntakeCatalog,
  type IntakeOption,
  type QuickShortcut,
  type ShortcutConfig,
  type ShortcutIcon,
  type ShortcutKind,
} from '../../api/shortcuts';
import Chip from '../../components/Chip';
import Icon from '../../components/Icon';
import IconButton from '../../components/IconButton';
import PrimaryButton from '../../components/PrimaryButton';
import TextField from '../../components/TextField';
import { useColors } from '../../theme/useColors';
import { autoTitle, formatNumber, KIND_ICONS, parseNumber } from './shortcutLook';

const WATER_AMOUNTS = [250, 330, 500, 750];

interface ShortcutEditorProps {
  shortcut: QuickShortcut | 'new' | null;
  onClose: () => void;
  onSaved: () => void;
}

const ShortcutEditor = ({ shortcut, onClose, onSaved }: ShortcutEditorProps) => {
  const { t } = useTranslation();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const editing = shortcut !== null && shortcut !== 'new' ? shortcut : null;
  const [kind, setKind] = useState<ShortcutKind>('INTAKE');
  const [label, setLabel] = useState('');
  const [icon, setIcon] = useState<ShortcutIcon>('coffee');
  const [intake, setIntake] = useState<{ presetId?: string; itemId?: string }>({});
  const [quantity, setQuantity] = useState('1');
  const [ml, setMl] = useState('250');
  const [catalog, setCatalog] = useState<IntakeCatalog | null>(null);
  const [catalogError, setCatalogError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const fetchCatalog = async () => {
    try {
      setCatalog(await intakeCatalog());
      setCatalogError('');
    } catch (failure) {
      setCatalogError(errorText(failure));
    }
  };

  useEffect(() => {
    if (shortcut === null) return;
    const config = editing?.config ?? {};
    setKind(editing?.kind ?? 'INTAKE');
    setLabel(editing?.label ?? '');
    setIcon(editing?.icon ?? 'coffee');
    setIntake(editing?.kind === 'INTAKE' ? { presetId: config.presetId, itemId: config.itemId } : { presetId: 'espresso' });
    setQuantity(formatNumber(config.quantity ?? 1));
    setMl(String(config.ml ?? 250));
    setError('');
    fetchCatalog();
  }, [shortcut]);

  const chooseKind = (next: ShortcutKind) => {
    setKind(next);
    setIcon(KIND_ICONS[next]);
  };

  const presetName = (option: IntakeOption) => t(`shortcuts.presets.${option.id}`, { defaultValue: option.name });

  const visiblePresets = (group: IntakeOption['kind']) =>
    (catalog?.presets ?? []).filter(
      (option) => option.kind === group && (!catalog?.settings.hiddenPresets.includes(option.id) || option.id === intake.presetId),
    );

  const config = (): ShortcutConfig | null => {
    if (kind === 'INTAKE') {
      const doses = parseNumber(quantity);
      if (!intake.presetId && !intake.itemId) {
        setError(t('shortcuts.editor.pickIntake'));
        return null;
      }
      if (!Number.isFinite(doses) || doses < 0.25 || doses > 50) {
        setError(t('shortcuts.editor.badQuantity'));
        return null;
      }
      return { ...(intake.presetId ? { presetId: intake.presetId } : { itemId: intake.itemId }), quantity: doses };
    }
    if (kind === 'WATER') {
      const amount = parseNumber(ml);
      if (!Number.isInteger(amount) || amount < 1 || amount > 5000) {
        setError(t('shortcuts.editor.badMl'));
        return null;
      }
      return { ml: amount };
    }
    return {};
  };

  const itemName = () => catalog?.items.find((item) => item.id === intake.itemId)?.name ?? null;

  const save = async () => {
    const built = config();
    if (!built) return;
    const draft = { kind, icon, config: built, label: label.trim() || (kind === 'INTAKE' && built.itemId ? itemName() : null) };
    setSaving(true);
    try {
      if (editing) await updateShortcut(editing.id, draft);
      else await createShortcut(draft);
      onSaved();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await deleteShortcut(editing.id);
      onSaved();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setSaving(false);
    }
  };

  const confirmRemove = () =>
    Alert.alert(t('shortcuts.editor.deleteTitle'), t('shortcuts.editor.deleteText'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('shortcuts.editor.delete'), style: 'destructive', onPress: remove },
    ]);

  const placeholderConfig: ShortcutConfig =
    kind === 'INTAKE' ? intake : kind === 'WATER' ? { ml: Number.isFinite(parseNumber(ml)) ? parseNumber(ml) : 0 } : {};
  const placeholder = kind === 'INTAKE' && intake.itemId ? (itemName() ?? '') : autoTitle(kind, placeholderConfig);

  const intakeGroup = (title: string, options: IntakeOption[], field: 'presetId' | 'itemId', name: (option: IntakeOption) => string) =>
    options.length > 0 && (
      <View style={styles.group}>
        <Text style={[styles.groupLabel, { color: colors.textFaint }]}>{title}</Text>
        <View style={styles.chips}>
          {options.map((option) => (
            <Chip key={option.id} label={name(option)} active={intake[field] === option.id} onPress={() => setIntake(field === 'presetId' ? { presetId: option.id } : { itemId: option.id })} />
          ))}
        </View>
      </View>
    );

  return (
    <Modal visible={shortcut !== null} animationType='slide' onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView
        style={[styles.screen, { backgroundColor: colors.background, paddingTop: insets.top, paddingBottom: insets.bottom }]}
        behavior='padding'
      >
        <View style={[styles.head, { borderBottomColor: colors.border }]}>
          <IconButton name='close' label={t('common.cancel')} onPress={onClose} color={colors.text} />
          <Text style={[styles.headTitle, { color: colors.textStrong }]}>
            {editing ? t('shortcuts.editor.editTitle') : t('shortcuts.editor.newTitle')}
          </Text>
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps='handled'>
          <View style={styles.group}>
            <Text style={[styles.groupLabel, { color: colors.textSoft }]}>{t('shortcuts.editor.kind')}</Text>
            <View style={styles.chips}>
              {SHORTCUT_KINDS.map((option) => (
                <Chip key={option} label={t(`shortcuts.kinds.${option}`)} active={kind === option} onPress={() => chooseKind(option)} />
              ))}
            </View>
          </View>

          {kind === 'INTAKE' && (
            <>
              {catalog ? (
                <>
                  {intakeGroup(t('shortcuts.editor.coffee'), visiblePresets('CAFFEINE'), 'presetId', presetName)}
                  {intakeGroup(t('shortcuts.editor.alcohol'), visiblePresets('ALCOHOL'), 'presetId', presetName)}
                  {intakeGroup(t('shortcuts.editor.mine'), catalog.items, 'itemId', (option) => option.name)}
                </>
              ) : catalogError ? (
                <Text style={[styles.error, { color: colors.danger }]}>{catalogError}</Text>
              ) : (
                <ActivityIndicator color={colors.accent} />
              )}
              <TextField
                label={t('shortcuts.editor.quantity')}
                value={quantity}
                onChangeText={setQuantity}
                keyboardType='decimal-pad'
                maxLength={5}
              />
            </>
          )}

          {kind === 'WATER' && (
            <View style={styles.group}>
              <TextField label={t('shortcuts.editor.ml')} value={ml} onChangeText={setMl} keyboardType='number-pad' maxLength={4} />
              <View style={styles.chips}>
                {WATER_AMOUNTS.map((amount) => (
                  <Chip key={amount} label={`${amount} ml`} active={ml === String(amount)} onPress={() => setMl(String(amount))} />
                ))}
              </View>
            </View>
          )}

          {(kind === 'WEIGHT' || kind === 'MOOD') && (
            <Text style={[styles.note, { color: colors.textSoft }]}>{t('shortcuts.editor.valueOnTap')}</Text>
          )}

          <TextField label={t('shortcuts.editor.name')} value={label} onChangeText={setLabel} maxLength={40} placeholder={placeholder} />

          <View style={styles.group}>
            <Text style={[styles.groupLabel, { color: colors.textSoft }]}>{t('shortcuts.editor.icon')}</Text>
            <View style={styles.chips}>
              {SHORTCUT_ICONS.map((option) => {
                const active = option === icon;
                return (
                  <Pressable
                    key={option}
                    accessibilityRole='button'
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={t(`shortcuts.icons.${option}`)}
                    onPress={() => setIcon(option)}
                    style={[
                      styles.iconChoice,
                      { borderColor: active ? colors.accent : colors.border, backgroundColor: active ? colors.accentSoft : colors.surface },
                    ]}
                  >
                    <Icon name={option} color={active ? colors.accent : colors.textSoft} size={22} />
                  </Pressable>
                );
              })}
            </View>
          </View>
          {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}
        </ScrollView>
        <View style={[styles.footer, { borderTopColor: colors.border }]}>
          {editing ? <PrimaryButton label={t('shortcuts.editor.delete')} variant='danger' icon='trash' onPress={confirmRemove} disabled={saving} /> : <View />}
          <PrimaryButton label={t('common.save')} icon='check' onPress={save} loading={saving} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 56, paddingHorizontal: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  headTitle: { flex: 1, fontSize: 16, fontWeight: '600', paddingHorizontal: 4 },
  body: { padding: 16, gap: 18 },
  group: { gap: 8 },
  groupLabel: { fontSize: 13, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  iconChoice: { width: 44, height: 44, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  note: { fontSize: 14, lineHeight: 20 },
  error: { fontSize: 13 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', padding: 12, borderTopWidth: StyleSheet.hairlineWidth },
});

export default ShortcutEditor;
