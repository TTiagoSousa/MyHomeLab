import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { healthErrorMessage } from "./healthErrors";
import type { LabParameter, LabReportSummary, LabTable } from "./healthTypes";

export const useLabs = () => {
  const [reports, setReports] = useState<LabReportSummary[]>([]);
  const [parameters, setParameters] = useState<LabParameter[]>([]);
  const [table, setTable] = useState<LabTable>({ reports: [], groups: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchLabs = async () => {
    setError(null);
    try {
      const [reportsResponse, parametersResponse, tableResponse] = await Promise.all([
        http.get(End_Points.Health_Labs_Endpoint(), { withCredentials: true }),
        http.get(End_Points.Health_Lab_Parameters_Endpoint(), { withCredentials: true }),
        http.get(End_Points.Health_Lab_Table_Endpoint(), { withCredentials: true }),
      ]);
      setReports(reportsResponse.data);
      setParameters(parametersResponse.data);
      setTable(tableResponse.data);
    } catch (error: any) {
      setError(healthErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLabs();
  }, []);

  return { reports, parameters, table, loading, error, fetchLabs };
};
