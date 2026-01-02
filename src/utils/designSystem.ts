// Design System for Letters - Modern Minimal Word Processor

export const colors = {
  light: {
    // Backgrounds
    background: '#FFFFFF',
    surface: '#F8FAFC',
    surfaceHover: '#F1F5F9',
    
    // Text
    text: {
      primary: '#0F172A',
      secondary: '#475569',
      tertiary: '#94A3B8',
      inverse: '#FFFFFF',
    },
    
    // Borders
    border: {
      light: '#E2E8F0',
      medium: '#CBD5E1',
      dark: '#94A3B8',
    },
    
    // Accent colors
    primary: '#3B82F6',      // Blue - for AI elements
    primaryHover: '#2563EB',
    primaryLight: '#DBEAFE',
    
    success: '#10B981',       // Green - for success states
    successLight: '#D1FAE5',
    
    error: '#EF4444',         // Red - for errors
    errorLight: '#FEE2E2',
    
    warning: '#F59E0B',       // Orange - for warnings
    warningLight: '#FEF3C7',
    
    // AI specific
    ai: {
      gradient: 'linear-gradient(135deg, #667EEA 0%, #764BA2 100%)',
      glow: 'rgba(102, 126, 234, 0.4)',
    }
  },
  
  dark: {
    // Backgrounds
    background: '#0F172A',
    surface: '#1E293B',
    surfaceHover: '#334155',
    
    // Text
    text: {
      primary: '#F1F5F9',
      secondary: '#CBD5E1',
      tertiary: '#64748B',
      inverse: '#0F172A',
    },
    
    // Borders
    border: {
      light: '#334155',
      medium: '#475569',
      dark: '#64748B',
    },
    
    // Accent colors
    primary: '#60A5FA',
    primaryHover: '#3B82F6',
    primaryLight: '#1E3A8A',
    
    success: '#34D399',
    successLight: '#064E3B',
    
    error: '#F87171',
    errorLight: '#7F1D1D',
    
    warning: '#FBBF24',
    warningLight: '#78350F',
    
    // AI specific
    ai: {
      gradient: 'linear-gradient(135deg, #667EEA 0%, #764BA2 100%)',
      glow: 'rgba(102, 126, 234, 0.6)',
    }
  }
};

export const animations = {
  // Durations
  duration: {
    fast: '150ms',
    normal: '250ms',
    slow: '350ms',
  },
  
  // Easings
  easing: {
    smooth: 'cubic-bezier(0.4, 0, 0.2, 1)',
    bounce: 'cubic-bezier(0.68, -0.55, 0.265, 1.55)',
    spring: 'cubic-bezier(0.175, 0.885, 0.32, 1.275)',
  },
  
  // Keyframes
  keyframes: {
    fadeIn: `
      @keyframes fadeIn {
        from { opacity: 0; }
        to { opacity: 1; }
      }
    `,
    slideUp: `
      @keyframes slideUp {
        from { 
          opacity: 0;
          transform: translateY(10px);
        }
        to { 
          opacity: 1;
          transform: translateY(0);
        }
      }
    `,
    scaleIn: `
      @keyframes scaleIn {
        from { 
          opacity: 0;
          transform: scale(0.95);
        }
        to { 
          opacity: 1;
          transform: scale(1);
        }
      }
    `,
    shimmer: `
      @keyframes shimmer {
        0% { background-position: -1000px 0; }
        100% { background-position: 1000px 0; }
      }
    `,
    pulse: `
      @keyframes pulse {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.5; }
      }
    `,
    sparkle: `
      @keyframes sparkle {
        0%, 100% { 
          transform: scale(1) rotate(0deg);
          opacity: 1;
        }
        50% { 
          transform: scale(1.2) rotate(180deg);
          opacity: 0.8;
        }
      }
    `,
    glow: `
      @keyframes glow {
        0%, 100% { 
          box-shadow: 0 0 5px rgba(102, 126, 234, 0.5),
                      0 0 10px rgba(102, 126, 234, 0.3);
        }
        50% { 
          box-shadow: 0 0 10px rgba(102, 126, 234, 0.8),
                      0 0 20px rgba(102, 126, 234, 0.5);
        }
      }
    `,
  }
};

export const shadows = {
  light: {
    sm: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
    md: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)',
    lg: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
    xl: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
    floating: '0 12px 24px -4px rgba(0, 0, 0, 0.12), 0 8px 16px -4px rgba(0, 0, 0, 0.08)',
  },
  dark: {
    sm: '0 1px 2px 0 rgba(0, 0, 0, 0.3)',
    md: '0 4px 6px -1px rgba(0, 0, 0, 0.4), 0 2px 4px -1px rgba(0, 0, 0, 0.3)',
    lg: '0 10px 15px -3px rgba(0, 0, 0, 0.5), 0 4px 6px -2px rgba(0, 0, 0, 0.4)',
    xl: '0 20px 25px -5px rgba(0, 0, 0, 0.6), 0 10px 10px -5px rgba(0, 0, 0, 0.5)',
    floating: '0 12px 24px -4px rgba(0, 0, 0, 0.7), 0 8px 16px -4px rgba(0, 0, 0, 0.6)',
  }
};

export const spacing = {
  xs: '4px',
  sm: '8px',
  md: '16px',
  lg: '24px',
  xl: '32px',
  xxl: '48px',
};

export const borderRadius = {
  sm: '4px',
  md: '8px',
  lg: '12px',
  xl: '16px',
  full: '9999px',
};

export const typography = {
  fontFamily: {
    sans: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
    mono: '"SF Mono", Monaco, "Cascadia Code", "Roboto Mono", Consolas, monospace',
  },
  fontSize: {
    xs: '12px',
    sm: '14px',
    base: '16px',
    lg: '18px',
    xl: '20px',
    '2xl': '24px',
    '3xl': '30px',
    '4xl': '36px',
  },
  fontWeight: {
    normal: 400,
    medium: 500,
    semibold: 600,
    bold: 700,
  },
  lineHeight: {
    tight: 1.25,
    normal: 1.5,
    relaxed: 1.75,
  }
};

export const glassmorphism = {
  light: {
    background: 'rgba(255, 255, 255, 0.8)',
    backdropFilter: 'blur(10px) saturate(180%)',
    border: '1px solid rgba(255, 255, 255, 0.3)',
  },
  dark: {
    background: 'rgba(30, 41, 59, 0.8)',
    backdropFilter: 'blur(10px) saturate(180%)',
    border: '1px solid rgba(255, 255, 255, 0.1)',
  }
};
