import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { mailErrorMessage } from "./mailErrorMessage";
import type { MailAccountLabels } from "./mailTypes";

export const useMailLabels = () => {
  const [accounts, setAccounts] = useState<MailAccountLabels[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchLabels = async () => {
    try {
      const response = await http.get(End_Points.Mail_Labels_Endpoint(), { withCredentials: true });
      setAccounts(response.data);
      setError('');
    } catch (error: any) {
      setError(mailErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLabels();
  }, []);

  return { accounts, loading, error, fetchLabels };
};
