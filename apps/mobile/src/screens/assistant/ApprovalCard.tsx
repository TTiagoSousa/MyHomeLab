import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ChatApproval } from '../../api/types';
import PrimaryButton from '../../components/PrimaryButton';
import { monoFont } from '../../theme/fonts';
import { useColors } from '../../theme/useColors';
import { shortTime } from '../../utils/dates';

export interface ApprovalActions {
  approvals: ChatApproval[];
  busyId: string | null;
  onApprove: (id: string) => void;
  onApproveAlways: (id: string) => void;
  onReject: (id: string) => void;
}

interface ApprovalCardProps {
  approval: ChatApproval;
  actions: ApprovalActions;
}

const Field = ({ label, value }: { label: string; value: string }) => {
  const colors = useColors();
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: colors.textFaint }]}>{label}</Text>
      <Text selectable style={[styles.fieldValue, { color: colors.text }]}>
        {value}
      </Text>
    </View>
  );
};

const ApprovalCard = ({ approval, actions }: ApprovalCardProps) => {
  const { t } = useTranslation();
  const colors = useColors();
  const [promptOpen, setPromptOpen] = useState(false);
  const busy = actions.busyId === approval.id;

  const title = () => {
    if (approval.kind === 'EMAIL_SEND') return approval.payload.subject;
    if (approval.kind === 'AGENT_CHANGE') return approval.payload.agentName;
    if (approval.kind === 'TOOL_RUN') return approval.payload.tool;
    return approval.payload.label;
  };

  const action = approval.kind === 'AGENT_CHANGE' ? `${approval.kind}.${approval.payload.action}` : approval.kind;
  const rule = approval.kind === 'TOOL_RUN' ? approval.payload.rule : undefined;

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderStrong }]}>
      <View style={styles.head}>
        <View style={[styles.badge, { backgroundColor: colors.attentionSoft }]}>
          <Text style={[styles.badgeText, { color: colors.attention }]}>{t(`approvals.action.${action}`)}</Text>
        </View>
        <Text style={[styles.meta, { color: colors.textFaint }]} numberOfLines={1}>
          {t('approvals.by', { agent: approval.proposedBy })} · {shortTime(approval.createdAt)}
        </Text>
      </View>
      <Text selectable style={[styles.title, { color: colors.textStrong }]}>
        {title()}
      </Text>

      {approval.kind === 'EMAIL_SEND' && (
        <View style={styles.section}>
          <Field label={t('approvals.email.to')} value={approval.payload.to} />
          {approval.payload.cc ? <Field label={t('approvals.email.cc')} value={approval.payload.cc} /> : null}
          {approval.payload.attachments.length > 0 && (
            <Field label={t('approvals.email.attachments')} value={approval.payload.attachments.join(', ')} />
          )}
          {approval.payload.newRecipients.length > 0 && (
            <Text style={[styles.warning, { color: colors.attention }]}>
              {t('approvals.email.newRecipient', { addresses: approval.payload.newRecipients.join(', ') })}
            </Text>
          )}
          <Text selectable style={[styles.text, { color: colors.textSoft, borderColor: colors.border }]}>
            {approval.payload.text}
          </Text>
        </View>
      )}

      {approval.kind === 'AGENT_CHANGE' && (
        <View style={styles.section}>
          {approval.payload.addedTools.length > 0 && (
            <Field
              label={t('approvals.agent.addedTools')}
              value={approval.payload.addedTools
                .map((tool) => `+ ${tool.name}${tool.write ? ` (${t('approvals.agent.writes')})` : ''}`)
                .join('\n')}
            />
          )}
          {approval.payload.removedTools.length > 0 && (
            <Field
              label={t('approvals.agent.removedTools')}
              value={approval.payload.removedTools.map((name) => `− ${name}`).join('\n')}
            />
          )}
          {approval.payload.changes.map((change) => (
            <Field
              key={change.field}
              label={t(`approvals.agent.fields.${change.field}`, { defaultValue: change.field })}
              value={`${change.before !== null ? `${change.before} → ` : ''}${change.after ?? '—'}`}
            />
          ))}
          {approval.payload.promptAfter != null && (
            <>
              <Pressable onPress={() => setPromptOpen(!promptOpen)} hitSlop={6}>
                <Text style={[styles.toggle, { color: colors.accent }]}>
                  {promptOpen ? t('approvals.agent.hidePrompt') : t('approvals.agent.showPrompt')}
                </Text>
              </Pressable>
              {promptOpen && (
                <Text selectable style={[styles.prompt, { color: colors.text, backgroundColor: colors.surfaceSunken, borderColor: colors.border }]}>
                  {approval.payload.promptAfter || t('approvals.agent.siteDefault')}
                </Text>
              )}
            </>
          )}
          {approval.payload.action === 'delete' && (
            <Text style={[styles.warning, { color: colors.attention }]}>{t('approvals.agent.deleteWarning')}</Text>
          )}
        </View>
      )}

      {approval.kind === 'UPDATE_INSTALL' && (
        <Text selectable style={[styles.plain, { color: colors.textSoft }]}>
          {approval.payload.comment}
        </Text>
      )}

      {approval.kind === 'TOOL_RUN' && (
        <View style={styles.section}>
          <Text selectable style={[styles.prompt, { color: colors.text, backgroundColor: colors.surfaceSunken, borderColor: colors.border }]}>
            {approval.payload.summary}
          </Text>
          <Text style={[styles.warning, { color: colors.attention }]}>{t('approvals.tool.warning')}</Text>
        </View>
      )}

      <View style={styles.buttons}>
        <PrimaryButton
          compact
          label={busy ? t('approvals.running') : t('approvals.approve')}
          onPress={() => actions.onApprove(approval.id)}
          loading={busy}
        />
        {rule && (
          <PrimaryButton
            compact
            variant='outline'
            label={t('approvals.always', { rule: rule.label })}
            onPress={() => actions.onApproveAlways(approval.id)}
            disabled={busy}
          />
        )}
        <PrimaryButton compact variant='danger' label={t('approvals.reject')} onPress={() => actions.onReject(approval.id)} disabled={busy} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 10, padding: 14, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontSize: 12, fontWeight: '600' },
  meta: { flex: 1, fontSize: 12 },
  title: { fontSize: 15, fontWeight: '600', lineHeight: 21 },
  section: { gap: 8 },
  field: { gap: 2 },
  fieldLabel: { fontSize: 12, fontWeight: '600' },
  fieldValue: { fontSize: 14, lineHeight: 20 },
  text: { fontSize: 14, lineHeight: 20, borderLeftWidth: 2, paddingLeft: 10 },
  plain: { fontSize: 14, lineHeight: 20 },
  prompt: { fontFamily: monoFont, fontSize: 12, lineHeight: 18, borderWidth: StyleSheet.hairlineWidth, borderRadius: 6, padding: 10 },
  warning: { fontSize: 13, lineHeight: 19 },
  toggle: { fontSize: 14, fontWeight: '600' },
  buttons: { gap: 8, marginTop: 2 },
});

export default ApprovalCard;
