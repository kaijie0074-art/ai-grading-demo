/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', '-apple-system', 'BlinkMacSystemFont', '"PingFang SC"', '"Microsoft YaHei"', 'sans-serif'],
        serif: ['var(--font-serif)', '"Songti SC"', '"STSong"', 'serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        // 中性
        n: {
          0: '#ffffff',
          50: 'oklch(0.985 0.002 240)',
          100: 'oklch(0.965 0.003 240)',
          150: 'oklch(0.945 0.004 240)',
          200: 'oklch(0.92 0.005 240)',
          300: 'oklch(0.86 0.006 240)',
          400: 'oklch(0.72 0.008 240)',
          500: 'oklch(0.58 0.01 240)',
          600: 'oklch(0.46 0.012 240)',
          700: 'oklch(0.36 0.012 240)',
          800: 'oklch(0.26 0.012 240)',
          900: 'oklch(0.18 0.012 240)',
        },
        // 教师端
        teacher: {
          DEFAULT: 'oklch(0.42 0.16 264)',
          soft: 'oklch(0.94 0.04 264)',
          fg: 'oklch(0.32 0.18 264)',
        },
        // 学生端
        student: {
          DEFAULT: 'oklch(0.55 0.19 248)',
          soft: 'oklch(0.95 0.04 248)',
          warm: 'oklch(0.78 0.16 70)',
          fg: 'oklch(0.42 0.2 248)',
        },
        // 家长端
        parent: {
          DEFAULT: 'oklch(0.42 0.08 165)',
          soft: 'oklch(0.94 0.03 165)',
          warm: 'oklch(0.62 0.12 65)',
          bg: 'oklch(0.975 0.008 90)',
          fg: 'oklch(0.32 0.1 165)',
        },
        // 语义
        success: {
          DEFAULT: 'oklch(0.58 0.14 155)',
          soft: 'oklch(0.96 0.04 155)',
        },
        warning: {
          DEFAULT: 'oklch(0.72 0.15 70)',
          soft: 'oklch(0.96 0.05 70)',
        },
        danger: {
          DEFAULT: 'oklch(0.58 0.18 27)',
          soft: 'oklch(0.96 0.04 27)',
        },
        info: {
          DEFAULT: 'oklch(0.58 0.14 235)',
          soft: 'oklch(0.96 0.04 235)',
        },
        // AI 紫
        ai: {
          DEFAULT: 'oklch(0.55 0.18 290)',
          soft: 'oklch(0.96 0.04 290)',
          fg: 'oklch(0.45 0.18 290)',
        },
      },
      borderRadius: {
        'xs': '3px',
      },
      boxShadow: {
        'overlay': '0 8px 30px rgba(0, 0, 0, 0.06)',
        'cta': '0 4px 16px oklch(0.55 0.19 248 / 0.3)',
        'a4': '0 2px 6px rgba(0, 0, 0, 0.08)',
      },
    },
  },
  plugins: [],
}
