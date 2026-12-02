import { useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { useAlert } from "../../Contexts/Alert_Context";
import i18n from "../../i18n";
import { announceNotificationsChanged } from "./useNotifications";
import type { QuestionOption } from "../Board/boardTypes";

export const answerText = (option: QuestionOption) => `${option.key}) ${option.label}`;

export const useUpdateAsk = () => {
  const [busy, setBusy] = useState(false);
  const { setAlert } = useAlert();

  const run = async (work: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try {
      await work();
      setAlert({ open: true, message: i18n.t(success), type: 'success' });
      announceNotificationsChanged();
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const answer = (taskId: string, option: QuestionOption) =>
    run(
      () => http.post(End_Points.Board_Task_Comments_Endpoint(taskId), { body: answerText(option) }, { withCredentials: true }),
      option.action === 'install' ? 'notifications:ask.installing' : 'notifications:ask.answered',
    );

  const approveProposal = (proposalId: string) =>
    run(() => http.post(End_Points.Doc_Proposal_Approve_Endpoint(proposalId), {}, { withCredentials: true }), 'docs:alerts.proposalApproved');

  return { busy, answer, approveProposal };
};
