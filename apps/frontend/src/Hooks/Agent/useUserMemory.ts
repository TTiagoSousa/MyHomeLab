import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import i18n from "../../i18n";

export type Memory_Kind = 'STYLE' | 'ABOUT';

export type Memory_Source = 'said' | 'inferred' | 'user';

export interface User_Memory {
  id: string;
  kind: Memory_Kind;
  text: string;
  source: Memory_Source;
  conversationId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Agent_Note {
  id: string;
  title: string;
  summary: string | null;
  updatedAt: string;
}

export interface Memory_Tidy_Note {
  saved: string[];
  forgotten: string[];
}

interface Memory_Response {
  enabled: boolean;
  memories: User_Memory[];
  notes: Agent_Note[];
  tidiedAt: string | null;
  tidyNote: Memory_Tidy_Note | null;
}

const errorMessage = (error: any) => error.response?.data?.message || error.message || i18n.t('common:errors.generic');

export const useUserMemory = () => {
  const [enabled, setEnabled] = useState(true);
  const [memories, setMemories] = useState<User_Memory[]>([]);
  const [notes, setNotes] = useState<Agent_Note[]>([]);
  const [tidiedAt, setTidiedAt] = useState<string | null>(null);
  const [tidyNote, setTidyNote] = useState<Memory_Tidy_Note | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const fetchMemory = async () => {
    try {
      const response = await http.get<Memory_Response>(End_Points.Assistant_Memory_Endpoint(), { withCredentials: true });
      setEnabled(response.data.enabled);
      setMemories(response.data.memories);
      setNotes(response.data.notes);
      setTidiedAt(response.data.tidiedAt);
      setTidyNote(response.data.tidyNote);
      setError('');
    } catch (error: any) {
      setError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMemory();
  }, []);

  const save = async (work: () => Promise<unknown>) => {
    setSaving(true);
    try {
      await work();
      await fetchMemory();
      return true;
    } catch (error: any) {
      setError(errorMessage(error));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const addMemory = (kind: Memory_Kind, text: string) =>
    save(() => http.post(End_Points.Assistant_Memory_Endpoint(), { kind, text }, { withCredentials: true }));

  const updateMemory = (id: string, text: string) =>
    save(() => http.patch(End_Points.Assistant_Memory_Item_Endpoint(id), { text }, { withCredentials: true }));

  const deleteMemory = (id: string) =>
    save(() => http.delete(End_Points.Assistant_Memory_Item_Endpoint(id), { withCredentials: true }));

  const clearMemory = () => save(() => http.delete(End_Points.Assistant_Memory_Endpoint(), { withCredentials: true }));

  const setMemoryEnabled = (value: boolean) =>
    save(() => http.patch(End_Points.Assistant_Memory_Settings_Endpoint(), { enabled: value }, { withCredentials: true }));

  return {
    enabled,
    memories,
    notes,
    tidiedAt,
    tidyNote,
    loading,
    saving,
    error,
    addMemory,
    updateMemory,
    deleteMemory,
    clearMemory,
    setMemoryEnabled,
  };
};
