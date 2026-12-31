import type { ComponentType } from 'react'
import MathQuiz from './games/math/MathQuiz'
import Reading from './games/reading/Reading'
import Sums from './games/sums/Sums'
import type { Stage } from '../shared/levels'
import TraceLetters, { TraceEnglish } from './games/letters/TraceLetters'
import TicTacToe from './games/tictactoe/TicTacToe'
// עורך האותיות מוסתר מהילדים. לשחזור: src/games/letters/StrokeEditor.tsx

export type GameId = 'reading' | 'sums' | 'math' | 'letters' | 'english' | 'ttt'
export const GAMES: { id: GameId; name: string; plain: string; art: string; bg: string; deep: string; el: ComponentType; only?: Stage }[] = [
  { id: 'reading', name: 'דַּף הַקְּרִיאָה', plain: 'דף הקריאה', art: '/art/page.webp', bg: '#BFE3F5', deep: '#3C87A6', el: Reading, only: 'grade1' },
  { id: 'sums', name: 'חִבּוּר וְחִסּוּר', plain: 'חיבור וחיסור', art: '/art/picnic.webp', bg: '#D9C6F5', deep: '#6743A8', el: Sums, only: 'grade1' },
  { id: 'math', name: 'מִסְפָּרִים', plain: 'מספרים', art: '/art/math.webp', bg: '#A9DDF0', deep: '#3C87A6', el: MathQuiz },
  { id: 'letters', name: 'כּוֹתְבִים אָלֶף בֵּית', plain: 'אלף בית', art: '/art/letters.webp', bg: '#FFD978', deep: '#B07C12', el: TraceLetters },
  { id: 'english', name: 'כּוֹתְבִים ABC', plain: 'ABC', art: '/art/abc.webp', bg: '#BEE3A8', deep: '#5E8F3F', el: TraceEnglish },
  { id: 'ttt', name: 'אִיקְס עִגּוּל', plain: 'איקס עיגול', art: '/art/ttt.webp', bg: '#FFBFA3', deep: '#BC5F39', el: TicTacToe },
  // משחקים חדשים מתווספים כאן
]
export const gamesFor = (s: Stage) => GAMES.filter((g) => !g.only || g.only === s)
