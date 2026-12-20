import {useState} from 'react';
import logoUrl from '../assets/images/variaiantlens-logo.svg';

interface VariAIntLensLogoProps {
  className?: string;
}

export function VariAIntLensLogo({
  className = 'h-7 w-7 sm:h-9 sm:w-9 shrink-0 object-contain',
}: VariAIntLensLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        <circle cx="15.5" cy="15.5" r="11.2" stroke="#0F172A" strokeWidth="2.5" />
        <path
          d="M23.7 23.7L31.8 31.8"
          stroke="#0F172A"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <g transform="rotate(35 15.5 15.5)">
          <path
            d="M11.8 8.4C11.8 11.8 19.2 12.2 19.2 15.5C19.2 18.8 11.8 19.2 11.8 22.6"
            stroke="#2563EB"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M19.2 8.4C19.2 11.8 11.8 12.2 11.8 15.5C11.8 18.8 19.2 19.2 19.2 22.6"
            stroke="#2563EB"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M12.2 9.7H18.8M12.2 21.3H18.8"
            stroke="#2563EB"
            strokeWidth="1.55"
            strokeLinecap="round"
          />
          <path
            d="M12.2 15.5H15.9"
            stroke="#F87171"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </g>
      </svg>
    );
  }

  return (
    <img
      src={logoUrl}
      alt="Vari(AI)ntLens logo"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={className}
    />
  );
}
