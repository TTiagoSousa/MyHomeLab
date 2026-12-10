import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ChatStep } from '../../api/types';
import Icon from '../../components/Icon';
import { countKey } from '../../i18n';
import { monoFont } from '../../theme/fonts';
import { useColors } from '../../theme/useColors';
import ApprovalCard, { type ApprovalActions } from './ApprovalCard';

interface StepListProps {
  steps: ChatStep[];
  live?: boolean;
  actions?: ApprovalActions;
}

const PREVIEW_LINES = 3;

const isWaiting = (step: ChatStep) => step.status === 'waiting';

const shownSteps = (steps: ChatStep[], open: boolean, live: boolean) => {
  if (open) return steps;
  const last = live ? steps[steps.length - 1] : undefined;
  return steps.filter((step) => step === last || isWaiting(step));
};

const StepOutput = ({ output }: { output: string }) => {
  const { t } = useTranslation();
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const lines = output.replace(/\s+$/, '').split('\n');
  const hidden = lines.length - PREVIEW_LINES;
  const text = open || hidden <= 0 ? lines.join('\n') : lines.slice(0, PREVIEW_LINES).join('\n');

  return (
    <View style={[styles.output, { backgroundColor: colors.surfaceSunken, borderColor: colors.border }]}>
      <Text selectable style={[styles.outputText, { color: colors.textSoft }]}>
        {text}
      </Text>
      {hidden > 0 && (
        <Pressable onPress={() => setOpen(!open)} hitSlop={6}>
          <Text style={[styles.more, { color: colors.accent }]}>
            {open ? t('steps.lessLines') : t(countKey('steps.moreLines', hidden), { count: hidden })}
          </Text>
        </Pressable>
      )}
    </View>
  );
};

const StepList = ({ steps, live = false, actions }: StepListProps) => {
  const { t } = useTranslation();
  const colors = useColors();
  const [open, setOpen] = useState(false);
  if (!steps.length) return null;

  const visible = shownSteps(steps, open, live);

  const dotColor = (step: ChatStep) => {
    if (step.kind === 'text') return colors.textFaint;
    if (step.status === 'running') return colors.accent;
    if (step.status === 'waiting') return colors.attention;
    if (step.status === 'error') return colors.danger;
    return colors.positive;
  };

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole='button'
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        hitSlop={6}
        style={styles.toggle}
      >
        <Icon name={open ? 'chevronDown' : 'chevronRight'} color={colors.textFaint} size={18} />
        <Text style={[styles.toggleText, { color: colors.textSoft }]}>
          {open ? t(countKey('steps.hide', steps.length), { count: steps.length }) : t(countKey('steps.show', steps.length), { count: steps.length })}
        </Text>
      </Pressable>

      {visible.length > 0 && (
        <View style={[styles.list, { borderLeftColor: colors.border }]}>
          {visible.map((step) => {
            if (step.kind === 'text') {
              return (
                <View key={step.id} style={styles.step}>
                  <View style={[styles.dot, { backgroundColor: dotColor(step) }]} />
                  <Text selectable style={[styles.stepText, { color: colors.textSoft }]}>
                    {step.text}
                  </Text>
                </View>
              );
            }
            const status = step.status ?? 'done';
            const approval = step.approvalId ? actions?.approvals.find((item) => item.id === step.approvalId) : undefined;
            return (
              <View key={step.id} style={[styles.step, step.depth > 0 && styles.nested]}>
                <View style={[styles.dot, { backgroundColor: dotColor(step) }]} />
                <View style={styles.body}>
                  <View style={styles.head}>
                    {step.depth > 0 && (
                      <Text style={[styles.agent, { color: colors.accent, backgroundColor: colors.accentSoft }]}>{step.agent}</Text>
                    )}
                    <Text style={[styles.tool, { color: colors.text }]}>{step.label ?? step.tool}</Text>
                    {status !== 'done' && (
                      <Text
                        style={[
                          styles.status,
                          { color: status === 'error' ? colors.danger : status === 'waiting' ? colors.attention : colors.accent },
                        ]}
                      >
                        {t(`steps.status.${status}`)}
                      </Text>
                    )}
                  </View>
                  {step.input ? (
                    <Text selectable numberOfLines={2} style={[styles.input, { color: colors.textSoft }]}>
                      {step.input}
                    </Text>
                  ) : null}
                  {step.output ? <StepOutput output={step.output} /> : null}
                  {approval && approval.status === 'PENDING' && actions && <ApprovalCard approval={approval} actions={actions} />}
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: 6, alignSelf: 'stretch' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 2 },
  toggleText: { fontSize: 13, fontWeight: '500' },
  list: { borderLeftWidth: 1, marginLeft: 8, paddingLeft: 12, gap: 10 },
  step: { flexDirection: 'row', gap: 10 },
  nested: { marginLeft: 12 },
  dot: { width: 7, height: 7, borderRadius: 4, marginTop: 7, marginLeft: -16 },
  stepText: { flex: 1, fontSize: 14, lineHeight: 20 },
  body: { flex: 1, gap: 6 },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  agent: { fontSize: 11, fontWeight: '600', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1, overflow: 'hidden' },
  tool: { fontSize: 14, fontWeight: '600' },
  status: { fontSize: 12 },
  input: { fontFamily: monoFont, fontSize: 12, lineHeight: 17 },
  output: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 6, padding: 8, gap: 4 },
  outputText: { fontFamily: monoFont, fontSize: 12, lineHeight: 17 },
  more: { fontSize: 12, fontWeight: '600' },
});

export default StepList;
