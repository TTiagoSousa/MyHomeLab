import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import { BASE_URL } from "../../config/urls";

const RECONNECT_MS = 5_000;
const SETTLE_MS = 400;

export const useBoardLive = () => {
  const [changes, setChanges] = useState(0);
  const [connection, setConnection] = useState(0);

  useEffect(() => {
    const source = new EventSource(`${BASE_URL}${End_Points.Board_Stream_Endpoint()}`, { withCredentials: true });
    let retry: ReturnType<typeof setTimeout> | undefined;
    let settle: ReturnType<typeof setTimeout> | undefined;

    const changed = () => {
      clearTimeout(settle);
      settle = setTimeout(() => setChanges((count) => count + 1), SETTLE_MS);
    };

    source.onopen = () => {
      if (connection > 0) changed();
    };

    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) retry = setTimeout(() => setConnection((count) => count + 1), RECONNECT_MS);
    };

    source.onmessage = changed;

    return () => {
      clearTimeout(retry);
      clearTimeout(settle);
      source.close();
    };
  }, [connection]);

  return changes;
};
