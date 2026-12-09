import { RobotState } from '../../services/conversation/conversationTypes';

export interface RobotExpressionConfig {
  eyeMode: 'friendly' | 'wide' | 'focused' | 'thinking' | 'concerned';
  mouthMode: 'smile' | 'talking' | 'listening' | 'open_welcome' | 'flat';
  visorAccent: string;
  showListeningRings: boolean;
  waveHand: boolean;
  bobSpeed: 'slow' | 'normal' | 'none';
}

export function getRobotExpression(state: RobotState): RobotExpressionConfig {
  switch (state) {
    case 'VISITOR_DETECTED':
      return {
        eyeMode: 'wide',
        mouthMode: 'open_welcome',
        visorAccent: '#10b981',
        showListeningRings: false,
        waveHand: true,
        bobSpeed: 'normal',
      };
    case 'GREETING':
    case 'SESSION_ENDING':
      return {
        eyeMode: 'friendly',
        mouthMode: 'talking',
        visorAccent: '#14b8a6',
        showListeningRings: false,
        waveHand: true,
        bobSpeed: 'normal',
      };
    case 'LISTENING':
      return {
        eyeMode: 'focused',
        mouthMode: 'listening',
        visorAccent: '#0d9488',
        showListeningRings: true,
        waveHand: false,
        bobSpeed: 'slow',
      };
    case 'PROCESSING':
    case 'ASSESSMENT':
      return {
        eyeMode: 'thinking',
        mouthMode: 'flat',
        visorAccent: '#0284c7',
        showListeningRings: false,
        waveHand: false,
        bobSpeed: 'slow',
      };
    case 'SPEAKING':
    case 'RESULT_EXPLANATION':
      return {
        eyeMode: 'friendly',
        mouthMode: 'talking',
        visorAccent: '#0f766e',
        showListeningRings: false,
        waveHand: false,
        bobSpeed: 'normal',
      };
    case 'ERROR':
      return {
        eyeMode: 'concerned',
        mouthMode: 'flat',
        visorAccent: '#d97706',
        showListeningRings: false,
        waveHand: false,
        bobSpeed: 'none',
      };
    case 'MEASUREMENT_GUIDANCE':
      return {
        eyeMode: 'focused',
        mouthMode: 'talking',
        visorAccent: '#0284c7',
        showListeningRings: false,
        waveHand: false,
        bobSpeed: 'slow',
      };
    case 'LANGUAGE_SELECTION':
    case 'ASKING_QUESTION':
    case 'IDLE':
    default:
      return {
        eyeMode: 'friendly',
        mouthMode: 'smile',
        visorAccent: '#0f766e',
        showListeningRings: false,
        waveHand: false,
        bobSpeed: 'slow',
      };
  }
}
