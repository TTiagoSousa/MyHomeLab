import type { ReactNode } from 'react';

interface Medical_Section_Props {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  children: ReactNode;
}

const Medical_Section = ({ title, description, actionLabel, onAction, children }: Medical_Section_Props) => (
  <section className='Health_card'>
    <div className='Health_card_head'>
      <div>
        <span className='Health_card_title'>{title}</span>
        {description && <p className='Health_card_description'>{description}</p>}
      </div>
      {actionLabel && onAction && (
        <button type='button' className='Health_see_all' onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
    {children}
  </section>
);

export default Medical_Section;
