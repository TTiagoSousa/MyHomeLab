import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";

export interface Email_Rule_Suggestions {
  paths: { path: string; rules: number }[];
  labels: string[];
  senders: { address: string; name: string; count: number }[];
}

const EMPTY: Email_Rule_Suggestions = { paths: [], labels: [], senders: [] };

export const useEmailRuleSuggestions = (accountId: string) => {
  const [suggestions, setSuggestions] = useState<Email_Rule_Suggestions>(EMPTY);

  const fetchSuggestions = async () => {
    try {
      const response = await http.get<Email_Rule_Suggestions>(End_Points.Email_Rule_Suggestions_Endpoint(accountId), { withCredentials: true });
      setSuggestions(response.data);
    } catch {
      setSuggestions(EMPTY);
    }
  };

  useEffect(() => {
    fetchSuggestions();
  }, [accountId]);

  return { suggestions };
};
