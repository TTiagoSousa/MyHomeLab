import type { KeyboardEvent } from 'react';

export const isActivationKey = (key: string) => key === 'Enter' || key === ' ';

export const activateOnKey = (action: () => void) => (event: KeyboardEvent<HTMLElement>) => {
  if (event.target !== event.currentTarget || !isActivationKey(event.key)) return;
  event.preventDefault();
  action();
};
