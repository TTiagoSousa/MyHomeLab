interface InboxProps {
  color?: string;
}

const Inbox = ({ color = 'currentColor' }: InboxProps) => (
  <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
    <path d="M4 13.5 6.2 6a1.5 1.5 0 0 1 1.44-1.08h8.72A1.5 1.5 0 0 1 17.8 6L20 13.5" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M4 13.5V18a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 18v-4.5h-4.5a1 1 0 0 0-.9.55l-.4.9a1 1 0 0 1-.9.55h-2.6a1 1 0 0 1-.9-.55l-.4-.9a1 1 0 0 0-.9-.55H4Z" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export default Inbox;
