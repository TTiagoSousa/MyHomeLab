import { useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import { useAlert } from '../../Contexts/Alert_Context';
import i18n from '../../i18n';
import { docErrorMessage } from './docErrorMessage';

export interface DocPlace {
  sectionId: string | null;
  parentId: string | null;
}

export const useDocMoves = () => {
  const [deletingAll, setDeletingAll] = useState(false);
  const { setAlert } = useAlert();

  const fail = (error: unknown) => {
    setAlert({ open: true, message: docErrorMessage(error), type: 'error' });
    return false;
  };

  const moveDoc = async (id: string, place: DocPlace, order: string[]) => {
    try {
      await http.patch(End_Points.Doc_By_Id_Endpoint(id), place, { withCredentials: true });
      await http.patch(End_Points.Docs_Order_Endpoint(), { docs: order }, { withCredentials: true });
      return true;
    } catch (error) {
      return fail(error);
    }
  };

  const moveSection = async (id: string, parentId: string | null, order: string[]) => {
    try {
      await http.patch(End_Points.Docs_Section_Endpoint(id), { parentId }, { withCredentials: true });
      await http.patch(End_Points.Docs_Order_Endpoint(), { sections: order }, { withCredentials: true });
      return true;
    } catch (error) {
      return fail(error);
    }
  };

  const deleteAll = async () => {
    setDeletingAll(true);
    try {
      const response = await http.delete(End_Points.Docs_Endpoint(), { withCredentials: true });
      setAlert({ open: true, message: i18n.t('docs:alerts.deletedAll', { count: response.data.docs }), type: 'success' });
      return true;
    } catch (error) {
      return fail(error);
    } finally {
      setDeletingAll(false);
    }
  };

  return { deletingAll, moveDoc, moveSection, deleteAll };
};
