import { useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { healthErrorMessage } from "./healthErrors";
import type { ExtractedExam } from "./medicalTypes";

export const useExamReader = () => {
  const [extracting, setExtracting] = useState(false);

  const extract = async (file: File): Promise<{ draft: ExtractedExam | null; error: string | null }> => {
    setExtracting(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const response = await http.post(End_Points.Health_Medical_Exam_Extract_Endpoint(), form, { withCredentials: true });
      return { draft: response.data, error: null };
    } catch (error: any) {
      return { draft: null, error: healthErrorMessage(error) };
    } finally {
      setExtracting(false);
    }
  };

  return { extracting, extract };
};
