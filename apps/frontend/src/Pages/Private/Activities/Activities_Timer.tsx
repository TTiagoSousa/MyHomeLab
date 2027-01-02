import { useEffect, useState } from 'react';
import { formatElapsed } from './activitiesFormat';

interface Activities_Timer_Props {
  startAt: string;
}

const Activities_Timer = ({ startAt }: Activities_Timer_Props) => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  return <span className='Activities_Timer'>{formatElapsed(Math.max(0, now - new Date(startAt).getTime()))}</span>;
};

export default Activities_Timer;
