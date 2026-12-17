import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import type { MailOverview } from "./mailTypes";

export const useMailOverview = (accountId: string) => {
  const [overview, setOverview] = useState<MailOverview | null>(null);

  const fetchOverview = async () => {
    try {
      const response = await http.get(End_Points.Mail_Overview_Endpoint(), {
        params: accountId ? { accountId } : undefined,
        withCredentials: true,
      });
      setOverview(response.data);
    } catch {
      setOverview(null);
    }
  };

  useEffect(() => {
    fetchOverview();
  }, [accountId]);

  return { overview, fetchOverview };
};
