import type { ComponentType } from 'react'
import MathQuiz from './games/math/MathQuiz'
import TraceLetters from './games/letters/TraceLetters'
import TicTacToe from './games/tictactoe/TicTacToe'
// עורך האותיות מוסתר מהילדים. לשחזור: src/games/letters/StrokeEditor.tsx

export type GameId = 'math' | 'letters' | 'ttt'
export const GAMES: { id: GameId; name: string; plain: string; art: string; bg: string; deep: string; el: ComponentType }[] = [
  { id: 'math', name: 'מְשַׂחֲקִים בְּמִסְפָּרִים', plain: 'מספרים', art: '/art/math.webp', bg: '#A9DDF0', deep: '#3C87A6', el: MathQuiz },
  { id: 'letters', name: 'כּוֹתְבִים אוֹתִיּוֹת', plain: 'אותיות', art: '/art/letters.webp', bg: '#FFD978', deep: '#B07C12', el: TraceLetters },
  { id: 'ttt', name: 'אִיקְס עִגּוּל', plain: 'איקס עיגול', art: '/art/ttt.webp', bg: '#FFBFA3', deep: '#BC5F39', el: TicTacToe },
  // משחקים חדשים מתווספים כאן
]
