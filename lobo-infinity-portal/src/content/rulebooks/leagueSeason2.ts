import league from './league'
import type { Rulebook } from './types'

const season2: Rulebook = {
  ...league,
  id: 'leagueSeason2',
  title: 'Lobo Infinity League — Season 2',
  description: 'January–March 2027 league rules',
  sections: league.sections.map(section => {
    if (section.id === 'season-structure') return {
      ...section,
      body: [
        { type: 'paragraph', text: 'Season 2 runs January 1 through March 31, 2027. Within each division, players are drawn randomly into five-player subdivisions. Play each of your four opponents once. Across five rounds, each player has four matches and one bye.' },
        { type: 'unordered', items: [
          'Round 1 · January 1–14',
          'Round 2 · January 15–28',
          'Round 3 · January 29–February 11',
          'Round 4 · February 12–25',
          'Round 5 · February 26–March 11',
          'Makeup games · March 12–31',
        ] },
        { type: 'paragraph', text: 'You and your opponents may arrange multiple games in a week. Complete all four matches by March 31. Promotion and relegation use the final standings for the whole division.' },
      ],
    }
    if (section.id === 'mission-selection') return {
      ...section,
      body: [
        { type: 'paragraph', text: 'Each of the five two-week rounds has two eligible missions and two eligible maps.' },
        ...section.body.slice(3),
      ],
    }
    return section
  }),
}

export default season2
