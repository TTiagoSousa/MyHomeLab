import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import type { CalendarTag } from "./calendarTypes";

export const useCalendarTags = () => {
  const [tags, setTags] = useState<CalendarTag[]>([]);

  const fetchTags = async () => {
    try {
      const response = await http.get(End_Points.Calendar_Tags_Endpoint(), { withCredentials: true });
      setTags(response.data);
    } catch {
      setTags([]);
    }
  };

  useEffect(() => {
    fetchTags();
  }, []);

  return { tags, fetchTags };
};
