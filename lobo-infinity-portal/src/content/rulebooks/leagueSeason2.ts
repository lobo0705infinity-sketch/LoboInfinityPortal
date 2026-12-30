import league from './league'
import type { Rulebook } from './types'

const season2: Rulebook = {
  ...league,
  id: 'leagueSeason2',
  title: 'Lobo Infinity League — Season 2',
  description: 'January–March 2027 league rules',
  sections: league.sections.map(section => {
    if (section.id === 'league-structure') return {
      ...section,
      body: [
        { type: 'paragraph', text: 'Season 2 has 42 players across four divisions. Main Men, Proving Grounds A and Proving Grounds B each have ten players. Proving Grounds C has twelve. Placements use InfinityTheMeta ratings with the League Organizer’s approved adjustments, including earned promotions from Season 1.' },
      ],
    }
    if (section.id === 'main-man') return {
      ...section,
      title: '2. The Main Men Division',
      body: [
        { type: 'paragraph', text: 'Main Men is the highest division and contains ten players, split into two randomly drawn five-player subdivisions.' },
      ],
    }
    if (section.id === 'proving-grounds') return {
      ...section,
      body: [
        { type: 'paragraph', text: 'Proving Grounds A and B each have two randomly drawn subdivisions of five players.' },
        { type: 'paragraph', text: 'Proving Grounds C has two subdivisions of six. The original draw stands. Each subdivision added one player to face the opponent who originally had a bye in each round.' },
      ],
    }
    if (section.id === 'season-structure') return {
      ...section,
      body: [
        { type: 'paragraph', text: 'Season 2 runs January 1 through March 31, 2027. Play everyone in your subdivision once over five rounds.' },
        { type: 'unordered', items: [
          'Main Men and Proving Grounds A and B each use five-player subdivisions. Each player has four matches and one bye. Each subdivision has two matches and one bye per round. A bye counts for zero games and zero points.',
          'Proving Grounds C uses six-player subdivisions. Each player has five matches and no byes. Each subdivision has three matches per round.',
        ] },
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
        { type: 'paragraph', text: 'Each of the five two-week rounds has two eligible missions, with two compatible eligible maps for each mission. All four divisions use the same options. No mission or map repeats between rounds. No mission or map is fixed to an individual fixture before the players make their selections. Makeup games use the original round’s mission and map options.' },
        ...section.body.slice(3).map(block => block.type === 'ordered' ? {
          ...block,
          items: block.items.map(item => item === 'The player with the lower roll chooses which eligible map will be used.'
            ? 'The player with the lower roll chooses one of the two eligible maps for the mission selected.'
            : item.startsWith('Players then select Classified Cards')
            ? 'Select Classified Cards and choose your lists. If using LLH, complete the optional exchange in Section 6 before Initiative. Each player puts two copies of their miniatures in their Tabletop Simulator bags or boxes. Then roll for Initiative.'
            : item),
        } : block),
      ],
    }
    if (section.id === 'promotion-relegation') return {
      ...section,
      body: section.body.map(block => block.type === 'subsection' ? {
        ...block,
        title: block.title.replace('Main Man Division', 'Main Men Division'),
        children: block.children.map(child => child.type === 'ordered' || child.type === 'unordered' ? {
          ...child,
          items: child.items.map(item => item.replace('Main Man Division', 'Main Men Division')),
        } : child),
      } : block),
    }
    return section
  }),
}

export default season2
