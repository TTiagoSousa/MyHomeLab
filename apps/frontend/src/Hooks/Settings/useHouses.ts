import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import i18n from "../../i18n";

export interface House {
  id: string;
  name: string;
  address: string | null;
  serverCount: number;
  routerCount: number;
}

export interface House_Input {
  name: string;
  address: string | null;
}

const errorMessage = (error: any) => error.response?.data?.message || error.message || i18n.t('common:errors.generic');

export const useHouses = () => {
  const [houses, setHouses] = useState<House[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const fetchHouses = async () => {
    try {
      const response = await http.get<House[]>(End_Points.Houses_Endpoint(), { withCredentials: true });
      setHouses(response.data);
      setError('');
    } catch (error: any) {
      setError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHouses();
  }, []);

  const save = async (work: () => Promise<unknown>) => {
    setSaving(true);
    try {
      await work();
      await fetchHouses();
      return true;
    } catch (error: any) {
      setError(errorMessage(error));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const createHouse = (input: House_Input) =>
    save(() => http.post(End_Points.Houses_Endpoint(), input, { withCredentials: true }));

  const updateHouse = (id: string, input: House_Input) =>
    save(() => http.patch(End_Points.House_Endpoint(id), input, { withCredentials: true }));

  const deleteHouse = (id: string) =>
    save(() => http.delete(End_Points.House_Endpoint(id), { withCredentials: true }));

  return { houses, loading, saving, error, createHouse, updateHouse, deleteHouse };
};
