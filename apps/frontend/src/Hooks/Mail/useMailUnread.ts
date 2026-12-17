import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { MAIL_CHANGED } from "./mailTypes";

const REFRESH_MS = 120_000;

export const useMailUnread = () => {
  const [unread, setUnread] = useState(0);

  const fetchUnread = async () => {
    try {
      const response = await http.get(End_Points.Mail_Unread_Endpoint(), { withCredentials: true });
      setUnread(response.data.unread);
    } catch {
      return;
    }
  };

  useEffect(() => {
    fetchUnread();

    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') fetchUnread();
    };
    const timer = setInterval(refreshIfVisible, REFRESH_MS);
    window.addEventListener(MAIL_CHANGED, fetchUnread);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener(MAIL_CHANGED, fetchUnread);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, []);

  return { unread };
};
