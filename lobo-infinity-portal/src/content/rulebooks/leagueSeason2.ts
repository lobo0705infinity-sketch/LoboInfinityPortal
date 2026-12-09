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
      title: '6. Mandatory LLH List Exchange',
      body: [
        { type: 'paragraph', text: 'Every January 2027 League game, including makeups, requires a new list exchange through Lobo’s Little Helper (LLH) in Discord. You may change lists between games. For each game, play the exact list you lock.' },
        { type: 'ordered', items: [
          'After choosing the mission, map and Classified Cards, select your lists. Both Discord accounts must be linked to the correct Portal players.',
          'One player runs /list game create, selects the opponent, names the game and submits their own Infinity Army code or link. LLH sends the opponent a private invitation.',
          'The opponent runs /list game join with the LLH game code and their own Army code or link. Both lists lock automatically. Check /list game status if the invitation is missing or you need to confirm the lock.',
          'Confirm both lists are locked before rolling for Initiative. If you cannot lock your lists, contact the Commissioner before playing.',
          'After the game, submit one League result. Enter the same code in LLH Game Code and leave both Army Code fields blank. Two manually entered lists cannot replace the exchange.',
        ] },
        { type: 'paragraph', text: 'The lists stay private until the matching result is accepted. LLH then sends each player the opposing list. Use /list game status to retrieve it if direct messages are closed. Never reuse a game code.' },
      ],
    }
    if (section.id === 'mission-selection') return {
      ...section,
      body: [
        { type: 'paragraph', text: 'Each of the five two-week rounds has two eligible missions and two eligible maps.' },
        ...section.body.slice(3).map(block => block.type === 'ordered' ? {
          ...block,
          items: block.items.map(item => item.startsWith('Players then select Classified Cards')
            ? 'Select Classified Cards, choose your lists and complete the mandatory LLH exchange in Section 6. Once both lists are locked, each player puts two copies of their miniatures in their Tabletop Simulator bags or boxes. Then roll for Initiative.'
            : item),
        } : block),
      ],
    }
    return section
  }),
}

export default season2
