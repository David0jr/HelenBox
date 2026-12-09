import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';

interface BackButtonProps {
  onClick?: () => void;
  label?: string;
  variant?: 'pill' | 'icon';
  ariaLabel?: string;
  style?: React.CSSProperties;
}

export const BackButton: React.FC<BackButtonProps> = ({
  onClick,
  label = 'Voltar',
  variant = 'pill',
  ariaLabel = 'Voltar',
  style,
}) => {
  const navigate = useNavigate();

  const handleClick = () => {
    if (onClick) {
      onClick();
    } else {
      navigate(-1);
    }
  };

  if (variant === 'icon') {
    return (
      <button
        type="button"
        onClick={handleClick}
        aria-label={ariaLabel}
        title={ariaLabel}
        className="hb-icon-btn"
        style={{
          width: '38px',
          height: '38px',
          flexShrink: 0,
          ...style,
        }}
      >
        <ChevronLeft size={20} strokeWidth={2.2} style={{ marginLeft: '-1px' }} />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      title="Voltar à tela anterior"
      className="hb-back-pill"
      style={style}
    >
      <ChevronLeft size={16} strokeWidth={2.2} style={{ marginLeft: '-2px' }} />
      <span>{label}</span>
    </button>
  );
};
