import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

export const useAppActive = (onActive: () => void) => {
  const handlerRef = useRef(onActive);
  handlerRef.current = onActive;

  useEffect(() => {
    let previous = AppState.currentState;
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active' && previous !== 'active') handlerRef.current();
      previous = next;
    });
    return () => subscription.remove();
  }, []);
};
