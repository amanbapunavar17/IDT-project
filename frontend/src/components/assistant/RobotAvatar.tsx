import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { RobotState } from '../../services/conversation/conversationTypes';
import { getRobotExpression } from './RobotExpression';

interface RobotAvatarProps {
  state: RobotState;
  label: string;
  size?: 'md' | 'lg';
}

export const RobotAvatar: React.FC<RobotAvatarProps> = ({ state, label, size = 'lg' }) => {
  const expr = getRobotExpression(state);
  const [blinking, setBlinking] = useState(false);

  // Subtle periodic natural blink
  useEffect(() => {
    const timer = window.setInterval(() => {
      setBlinking(true);
      window.setTimeout(() => setBlinking(false), 160);
    }, 4200);
    return () => window.clearInterval(timer);
  }, []);

  const dims = size === 'lg' ? 'h-44 w-44 sm:h-52 sm:w-52' : 'h-32 w-32 sm:h-36 sm:w-36';
  const pupilShiftX = expr.eyeMode === 'thinking' ? 4 : 0;
  const eyeRy = blinking ? 1.5 : expr.eyeMode === 'wide' ? 11 : expr.eyeMode === 'concerned' ? 7 : 9;

  return (
    <div
      className="relative flex items-center justify-center select-none"
      role="img"
      aria-label={label}
      data-robot-state={state}
    >
      {/* Listening audio ripple rings */}
      {expr.showListeningRings && (
        <motion.div
          aria-hidden="true"
          className="absolute inset-0 rounded-full border-4 border-teal-400/70"
          initial={{ scale: 0.9, opacity: 0.8 }}
          animate={{ scale: [0.95, 1.18, 0.95], opacity: [0.75, 0.15, 0.75] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}

      <motion.svg
        viewBox="0 0 220 220"
        className={dims}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        animate={
          expr.bobSpeed === 'none'
            ? { y: 0 }
            : { y: [0, -5, 0] }
        }
        transition={
          expr.bobSpeed === 'none'
            ? undefined
            : {
                duration: expr.bobSpeed === 'normal' ? 2.2 : 3.4,
                repeat: Infinity,
                ease: 'easeInOut',
              }
        }
      >
        {/* Warm aura halo */}
        <circle cx="110" cy="112" r="96" fill="#F0FDFA" stroke={expr.visorAccent} strokeWidth="2.5" strokeOpacity="0.35" />

        {/* Friendly waving right arm on greeting / session ending */}
        <motion.g
          animate={
            expr.waveHand
              ? { rotate: [0, -18, 12, -16, 0] }
              : { rotate: 0 }
          }
          transition={
            expr.waveHand
              ? { duration: 1.3, repeat: Infinity, ease: 'easeInOut' }
              : undefined
          }
          style={{ originX: '164px', originY: '148px' }}
        >
          <path
            d="M164 146 C182 140, 192 124, 190 108"
            stroke="#0F766E"
            strokeWidth="12"
            strokeLinecap="round"
          />
          <circle cx="190" cy="105" r="9" fill="#CCFBF1" stroke="#0F766E" strokeWidth="3" />
        </motion.g>

        {/* Left resting arm */}
        <path
          d="M56 146 C38 152, 34 168, 42 178"
          stroke="#0F766E"
          strokeWidth="12"
          strokeLinecap="round"
        />

        {/* Rounded medical torso */}
        <rect
          x="58"
          y="134"
          width="104"
          height="58"
          rx="26"
          fill="#FFFFFF"
          stroke="#0F766E"
          strokeWidth="4"
        />
        {/* Medical heart-cross emblem */}
        <circle cx="110" cy="163" r="14" fill="#CCFBF1" />
        <path
          d="M110 155 V171 M102 163 H118"
          stroke="#0F766E"
          strokeWidth="3.8"
          strokeLinecap="round"
        />

        {/* Antenna beacon */}
        <line x1="110" y1="36" x2="110" y2="20" stroke="#0F766E" strokeWidth="4" strokeLinecap="round" />
        <motion.circle
          cx="110"
          cy="16"
          r="7"
          fill={expr.visorAccent}
          animate={{ opacity: [0.6, 1, 0.6] }}
          transition={{ duration: 1.6, repeat: Infinity }}
        />

        {/* Rounded friendly head */}
        <rect
          x="44"
          y="36"
          width="132"
          height="94"
          rx="36"
          fill="#FFFFFF"
          stroke="#0F766E"
          strokeWidth="4.5"
        />

        {/* Soft ear muff sensors */}
        <rect x="34" y="68" width="12" height="32" rx="6" fill="#0F766E" />
        <rect x="174" y="68" width="12" height="32" rx="6" fill="#0F766E" />

        {/* Expressive dark slate visor */}
        <rect x="58" y="50" width="104" height="66" rx="22" fill="#0F172A" />

        {/* Eyes */}
        <motion.ellipse
          cx={86 + pupilShiftX}
          cy="76"
          rx="9"
          ry={eyeRy}
          fill="#5EEAD4"
          transition={{ duration: 0.12 }}
        />
        <motion.ellipse
          cx={134 + pupilShiftX}
          cy="76"
          rx="9"
          ry={eyeRy}
          fill="#5EEAD4"
          transition={{ duration: 0.12 }}
        />
        {!blinking && (
          <>
            <circle cx={89 + pupilShiftX} cy="73" r="2.6" fill="#FFFFFF" />
            <circle cx={137 + pupilShiftX} cy="73" r="2.6" fill="#FFFFFF" />
          </>
        )}

        {/* Warm cheeks */}
        <circle cx="72" cy="92" r="4.5" fill="#F472B6" fillOpacity="0.45" />
        <circle cx="148" cy="92" r="4.5" fill="#F472B6" fillOpacity="0.45" />

        {/* Mouth expressions */}
        {expr.mouthMode === 'talking' ? (
          <motion.rect
            x="92"
            y="95"
            width="36"
            rx="6"
            fill="#5EEAD4"
            animate={{ height: [5, 13, 6, 11, 5], y: [98, 93, 97, 94, 98] }}
            transition={{ duration: 0.55, repeat: Infinity, ease: 'easeInOut' }}
          />
        ) : expr.mouthMode === 'listening' ? (
          <g>
            <motion.circle
              cx="96"
              cy="99"
              r="3.5"
              fill="#5EEAD4"
              animate={{ r: [3, 5, 3] }}
              transition={{ duration: 0.9, repeat: Infinity, delay: 0 }}
            />
            <motion.circle
              cx="110"
              cy="99"
              r="3.5"
              fill="#5EEAD4"
              animate={{ r: [3, 5.5, 3] }}
              transition={{ duration: 0.9, repeat: Infinity, delay: 0.18 }}
            />
            <motion.circle
              cx="124"
              cy="99"
              r="3.5"
              fill="#5EEAD4"
              animate={{ r: [3, 5, 3] }}
              transition={{ duration: 0.9, repeat: Infinity, delay: 0.36 }}
            />
          </g>
        ) : expr.mouthMode === 'open_welcome' ? (
          <ellipse cx="110" cy="98" rx="11" ry="7" fill="#5EEAD4" />
        ) : expr.mouthMode === 'flat' ? (
          <line x1="96" y1="99" x2="124" y2="99" stroke="#FBBF24" strokeWidth="4" strokeLinecap="round" />
        ) : (
          <path
            d="M95 95 Q110 107 125 95"
            stroke="#5EEAD4"
            strokeWidth="4.2"
            strokeLinecap="round"
            fill="none"
          />
        )}
      </motion.svg>
    </div>
  );
};
