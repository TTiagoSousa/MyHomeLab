interface ReplyProps {
  color?: string;
}

const Reply = ({ color = 'currentColor' }: ReplyProps) => (
  <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
    <path d="M9.5 7 4.5 12l5 5" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M5 12h9a5.5 5.5 0 0 1 5.5 5.5V19" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export default Reply;
