interface SparkProps {
  color?: string;
}

const Spark = ({ color = 'currentColor' }: SparkProps) => (
  <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
    <path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9L12 3z" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M18.5 15.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2z" stroke={color} strokeWidth="1.2" strokeLinejoin="round" />
  </svg>
);

export default Spark;
