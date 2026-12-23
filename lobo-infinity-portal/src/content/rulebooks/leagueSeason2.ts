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
      ],
    }
    if (section.id === 'list-submission') return {
      ...section,
      title: '6. List Submission Rules',
      body: [
        { type: 'paragraph', text: 'For every January 2027 League game, including makeups, submit the two Infinity Army codes for the lists actually played. Lists may change between games. LLH private list exchange is optional.' },
        { type: 'ordered', items: [
          'After choosing the mission, map and Classified Cards, select your lists. If you choose the optional LLH exchange, both Discord accounts must be linked to the correct Portal players.',
          'For an optional LLH exchange, one player runs /list game create, selects the opponent, names the game and submits their own Infinity Army code or link. LLH sends a private invitation.',
          'The opponent runs /list game join with the LLH game code and their own Army code or link. Both lists lock automatically. Check /list game status if the invitation is missing or you need to confirm the lock.',
          'If using LLH, confirm both lists are locked before rolling for Initiative.',
          'After the game, submit one League result with both Army Codes. If both lists were locked through LLH, enter the LLH Game Code instead and leave both Army Code fields blank.',
        ] },
        { type: 'paragraph', text: 'When you use LLH, the locked lists stay private until the matching result is accepted. LLH then sends each player the opposing list. Use /list game status to retrieve it if direct messages are closed. Never reuse a game code.' },
      ],
    }
    if (section.id === 'mission-selection') return {
      ...section,
      body: [
        { type: 'paragraph', text: 'Each of the five two-week rounds has two eligible missions and two eligible maps.' },
        ...section.body.slice(3).map(block => block.type === 'ordered' ? {
          ...block,
          items: block.items.map(item => item.startsWith('Players then select Classified Cards')
            ? 'Select Classified Cards and choose your lists. If using LLH, complete the optional exchange in Section 6 before Initiative. Each player puts two copies of their miniatures in their Tabletop Simulator bags or boxes. Then roll for Initiative.'
            : item),
        } : block),
      ],
    }
    return section
  }),
}

export default season2
