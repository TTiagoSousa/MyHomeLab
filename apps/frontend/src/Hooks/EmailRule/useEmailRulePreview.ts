import { useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import i18n from "../../i18n";
import type { EmailRulePayload } from "./useEmailRule";

export interface Email_Rule_Preview {
  count: number;
  capped: boolean;
  matchesEverything: boolean;
  samples: { from: string; subject: string; receivedAt: string | null; inInbox: boolean }[];
}

const errorMessage = (error: any) => error?.response?.data?.message || error?.message || i18n.t('common:errors.generic');

export const useEmailRulePreview = (accountId: string) => {
  const [preview, setPreview] = useState<Email_Rule_Preview | null>(null);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState('');

  const testRule = async (payload: EmailRulePayload) => {
    setTesting(true);
    setError('');
    try {
      const response = await http.post<Email_Rule_Preview>(End_Points.Email_Rule_Preview_Endpoint(accountId), payload, { withCredentials: true });
      setPreview(response.data);
    } catch (error) {
      setPreview(null);
      setError(errorMessage(error));
    } finally {
      setTesting(false);
    }
  };

  const clearPreview = () => {
    setPreview(null);
    setError('');
  };

  return { preview, testing, error, testRule, clearPreview };
};
