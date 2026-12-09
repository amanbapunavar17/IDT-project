import React from 'react';

interface AarogyaPodLogoProps {
  className?: string;
}

export const AarogyaPodLogo: React.FC<AarogyaPodLogoProps> = ({ className = 'w-11 h-11' }) => {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 48 48"
      fill="none"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect x="3" y="3" width="42" height="42" rx="12" fill="#0F766E" />
      <path
        d="M24 10C17.2 10 12 15.1 12 21.8C12 30.2 21.4 36.6 24 38.2C26.6 36.6 36 30.2 36 21.8C36 15.1 30.8 10 24 10Z"
        fill="#FFFFFF"
        fillOpacity="0.16"
        stroke="#CCFBF1"
        strokeWidth="2"
      />
      <path
        d="M14.5 24H19.5L22 18.5L25.5 29.5L28.5 22L30.5 24H33.5"
        stroke="#FFFFFF"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="34.5" cy="14.5" r="3" fill="#4ADE80" />
    </svg>
  );
};
