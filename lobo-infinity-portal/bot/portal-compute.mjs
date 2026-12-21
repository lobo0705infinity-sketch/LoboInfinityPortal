// Pure transforms from GameEngine.gs and ArmyRegistry.gs. The parity test
// runs both the Sheet and Node implementations against the same fixtures.
/*******************************************************
 * ArmyRegistry.gs
 *
 * Shared army-name canonicalization for stored game,
 * registration, army-list, stream, and analytics data.
 *******************************************************/

const ARMY_REGISTRY_ALIAS_MAP = {
  "pano": "PanOceania",
  "pan o": "PanOceania",
  "pan-o": "PanOceania",
  "vanilla pano": "PanOceania",
  "vanilla pan o": "PanOceania",
  "vanilla pan-o": "PanOceania",
  "vanilla panoceania": "PanOceania",
  "yj": "Yu Jing",
  "vanilla yj": "Yu Jing",
  "vanilla yu jing": "Yu Jing",
  "vanilla ariadna": "Ariadna",
  "haqq": "Haqqislam",
  "vanilla haqq": "Haqqislam",
  "vanilla haqqislam": "Haqqislam",
  "vanilla nomads": "Nomads",
  "ca": "Combined Army",
  "combined": "Combined Army",
  "vanilla ca": "Combined Army",
  "vanilla combined army": "Combined Army",
  "vanilla aleph": "ALEPH",
  "oss": "Operations Subsection",
  "operations": "Operations Subsection",
  "operations subsection of the sss": "Operations Subsection",
  "steel": "Steel Phalanx",
  "o12": "O-12",
  "o 12": "O-12",
  "vanilla o12": "O-12",
  "vanilla o 12": "O-12",
  "vanilla o-12": "O-12",
  "jsa": "Japanese Secessionist Army",
  "vanilla jsa": "Japanese Secessionist Army",
  "vanilla tohaa": "Tohaa",
  "shock army": "Shock Army of Acontecimento",
  "shock army acontecimento": "Shock Army of Acontecimento",
  "shock army of acontecimento": "Shock Army of Acontecimento",
  "acontecimento": "Shock Army of Acontecimento",
  "bakunin": "Bakunin Jurisdictional Command",
  "corregidor": "Corregidor Jurisdictional Command",
  "tunguska": "Tunguska Jurisdictional Command",
  "morats": "Morat Aggression Force",
  "morat": "Morat Aggression Force",
  "shasvastii": "Shasvastii Expeditionary Force",
  "mrrf": "Force de Réponse Rapide Merovingienne",
  "merovingienne": "Force de Réponse Rapide Merovingienne",
  "usariadna": "USAriadna Ranger Force",
  "na2": "Non-Aligned Armies",
  "non aligned armies": "Non-Aligned Armies",
  "non-aligned armies": "Non-Aligned Armies"
};

const ARMY_REGISTRY_PARENT_MAP = {
  "PanOceania": "PanOceania",
  "Military Orders": "PanOceania",
  "Kestrel Colonial Force": "PanOceania",
  "Neoterra Capitaline Army": "PanOceania",
  "Shock Army of Acontecimento": "PanOceania",
  "Svalarheima Winter Force": "PanOceania",
  "Varuna Immediate Reaction Division": "PanOceania",
  "Yu Jing": "Yu Jing",
  "Imperial Service": "Yu Jing",
  "Invincible Army": "Yu Jing",
  "White Banner": "Yu Jing",
  "Ariadna": "Ariadna",
  "Caledonian Highlander Army": "Ariadna",
  "Force de Réponse Rapide Merovingienne": "Ariadna",
  "Kosmoflot": "Ariadna",
  "Tartary Army Corps": "Ariadna",
  "USAriadna Ranger Force": "Ariadna",
  "Haqqislam": "Haqqislam",
  "Hassassin Bahram": "Haqqislam",
  "Qapu Khalqi": "Haqqislam",
  "Ramah Taskforce": "Haqqislam",
  "Nomads": "Nomads",
  "Bakunin Jurisdictional Command": "Nomads",
  "Corregidor Jurisdictional Command": "Nomads",
  "Tunguska Jurisdictional Command": "Nomads",
  "Combined Army": "Combined Army",
  "Morat Aggression Force": "Combined Army",
  "Next Wave": "Combined Army",
  "Onyx Contact Force": "Combined Army",
  "Shasvastii Expeditionary Force": "Combined Army",
  "ALEPH": "ALEPH",
  "Operations Subsection": "ALEPH",
  "Steel Phalanx": "ALEPH",
  "O-12": "O-12",
  "Starmada": "O-12",
  "Torchlight Brigade": "O-12",
  "Japanese Secessionist Army": "Japanese Secessionist Army",
  "Oban": "Japanese Secessionist Army",
  "Shindenbutai": "Japanese Secessionist Army",
  "Tohaa": "Tohaa",
  "Dashat Company": "Non-Aligned Armies",
  "Druze Bayram Security": "Non-Aligned Armies",
  "Foreign Company": "Non-Aligned Armies",
  "Ikari Company": "Non-Aligned Armies",
  "Spiral Corps": "Non-Aligned Armies",
  "StarCo": "Non-Aligned Armies",
  "White Company": "Non-Aligned Armies"
};

function canonicalizeArmyName(value) {

  const raw =
    getArmyRegistryString(value);

  if (!raw)
    return "";

  const key =
    getArmyRegistryLookupKey(raw);

  return ARMY_REGISTRY_ALIAS_MAP[key] || raw;

}

function canonicalizeArmyParentFaction(value) {

  return getCanonicalArmyParentFaction(value);

}

function getCanonicalArmyParentFaction(value) {

  const canonical =
    canonicalizeArmyName(value);

  if (!canonical)
    return "";

  return ARMY_REGISTRY_PARENT_MAP[canonical] || canonical;

}

function getCanonicalArmyUsageProfile(value) {

  const army =
    canonicalizeArmyName(value);

  if (!army || !Object.prototype.hasOwnProperty.call(ARMY_REGISTRY_PARENT_MAP, army))
    return null;

  const parentFaction =
    ARMY_REGISTRY_PARENT_MAP[army];

  return {
    army: army,
    parentFaction: parentFaction,
    classification: army === parentFaction ? "vanilla" : "sectorial"
  };

}

function getArmyRegistryString(value) {

  if (value === null || typeof value === "undefined")
    return "";

  return String(value).trim();

}

function getArmyRegistryLookupKey(value) {

  return getArmyRegistryString(value)
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

}

function canonicalGameId_(row, legacyId) {
  const id = Number(row && row[25]);
  return Number.isSafeInteger(id) && id > 0 ? id : Number(legacyId);
}
export function calculate(rows,EVENT_ENGINE_DEFAULT_EVENT_ID) {
/*******************************************************
 *
 * LOBO INFINITY LEAGUE 3.0
 * GameEngine.gs
 *
 *******************************************************/

const FORM = {

  TIMESTAMP: 0,

  DIVISION: 1,

  DATE: 2,

  MISSION: 3,

  PLAYER1: 4,

  PLAYER2: 5,

  P1TP: 6,

  P2TP: 7,

  P1OP: 8,

  P2OP: 9,

  P1VP: 10,

  P2VP: 11,

  FIRSTTURN: 12,

  WINNINGFACTION: 13,

  LOSINGFACTION: 14,

  MOMENT: 15,

  EVENT_ID: 16,

  GAME_TYPE: 17,

  GAME_RESULT: 18,

  PLAYER1_ARMY_CODE: 19,

  PLAYER2_ARMY_CODE: 20,

  WINNER_ARMY_LIST_ID: 21,

  LOSER_ARMY_LIST_ID: 22,

  WORKSHOP_MAP_SLUG: 23,

  MAP_RATING: 24

};

function validateGame(row) {

  if (!row[FORM.PLAYER1])
    return false;

  if (!row[FORM.PLAYER2])
    return false;

  if (row[FORM.PLAYER1] === row[FORM.PLAYER2])
    return false;

  return true;

}

function determineWinner(row) {

  const explicitResult =
    getGameEngineExplicitResult(row);

  if (explicitResult === "draw")
    return 0;

  if (explicitResult === "player1")
    return 1;

  if (explicitResult === "player2")
    return 2;

  const p1TP = Number(row[FORM.P1TP]) || 0;
  const p2TP = Number(row[FORM.P2TP]) || 0;

  const p1OP = Number(row[FORM.P1OP]) || 0;
  const p2OP = Number(row[FORM.P2OP]) || 0;

  const p1VP = Number(row[FORM.P1VP]) || 0;
  const p2VP = Number(row[FORM.P2VP]) || 0;

  if (p1TP !== p2TP)
    return p1TP > p2TP ? 1 : 2;

  if (p1OP !== p2OP)
    return p1OP > p2OP ? 1 : 2;

  if (p1VP !== p2VP)
    return p1VP > p2VP ? 1 : 2;

  return 0;

}

function getGameEngineExplicitResult(row) {

  if (
    !row ||
    row.length <= FORM.GAME_RESULT ||
    String(row[FORM.GAME_RESULT] || "").trim() === ""
  )
    return "";

  const value =
    String(row[FORM.GAME_RESULT] || "")
      .trim()
      .toLowerCase();

  if (value === "draw")
    return "draw";

  if (
    value === "player 1 victory" ||
    value === "player1" ||
    value === "p1" ||
    value === String(row[FORM.PLAYER1] || "").trim().toLowerCase()
  )
    return "player1";

  if (
    value === "player 2 victory" ||
    value === "player2" ||
    value === "p2" ||
    value === String(row[FORM.PLAYER2] || "").trim().toLowerCase()
  )
    return "player2";

  return "";

}

function getGameEngineHeaders() {

  return [[
    "Division",
    "Date Played",
    "Mission",
    "Player",
    "Opponent",
    "Result",
    "TP",
    "OP",
    "VP",
    "Faction",
    "First Turn",
    "Event ID",
    "Game Type",
    "Game Result",
    "Army List ID",
    "Game ID"
  ]];

}

function getGameAnalyticsHeaders() {

  return [[
    "Date Played",
    "Division",
    "Mission",
    "Winner",
    "Loser",
    "Winning Faction",
    "Losing Faction",
    "Winner TP",
    "Loser TP",
    "Winner OP",
    "Loser OP",
    "Winner VP",
    "Loser VP",
    "Best Moment",
    "First Turn Winner",
    "Event ID",
    "Game Type",
    "Game Result",
    "Winner Army List ID",
    "Loser Army List ID",
    "Winner Army Code",
    "Loser Army Code",
    "Game ID"
  ]];

}

function buildPlayerRow(row, playerNumber, winner) {

  const playerIsOne = playerNumber === 1;

  const player =
    playerIsOne
      ? row[FORM.PLAYER1]
      : row[FORM.PLAYER2];

  const opponent =
    playerIsOne
      ? row[FORM.PLAYER2]
      : row[FORM.PLAYER1];

  const tp =
    Number(
      playerIsOne
        ? row[FORM.P1TP]
        : row[FORM.P2TP]
    ) || 0;

  const op =
    Number(
      playerIsOne
        ? row[FORM.P1OP]
        : row[FORM.P2OP]
    ) || 0;

  const vp =
    Number(
      playerIsOne
        ? row[FORM.P1VP]
        : row[FORM.P2VP]
    ) || 0;

  let result = "D";

  if (winner !== 0) {

    if (winner === playerNumber)
      result = "W";
    else
      result = "L";

  }

  let faction = "";

  // IMPORTANT:
  // Keep faction information even if the game is a draw.

  if (playerIsOne) {

    faction =
      winner === 2
        ? row[FORM.LOSINGFACTION]
        : row[FORM.WINNINGFACTION];

  } else {

    faction =
      winner !== 2
        ? row[FORM.LOSINGFACTION]
        : row[FORM.WINNINGFACTION];

  }

  faction =
    canonicalizeArmyName(faction);

  const gameResult =
    winner === 0
      ? "Draw"
      : winner === 1
        ? "Player 1 Victory"
        : "Player 2 Victory";

  const armyListId =
    getGameEnginePlayerArmyListId(
      row,
      playerNumber,
      winner
    );

  return [

    row[FORM.DIVISION],

    row[FORM.DATE],

    row[FORM.MISSION],

    player,

    opponent,

    result,

    tp,

    op,

    vp,

    faction,

    isGameEngineFirstTurnPlayer(row, playerNumber, player)
      ? "Yes"
      : "No"
    ,
    getGameEngineEventId(row),

    getGameEngineGameType(row),

    gameResult,

    armyListId,

    canonicalGameId_(row, 0)

  ];

}

function isGameEngineFirstTurnPlayer(row, playerNumber, player) {

  const firstTurn =
    getGameEngineFirstTurnKey(
      row[FORM.FIRSTTURN]
    );

  if (firstTurn === "")
    return false;

  if (
    playerNumber === 1 &&
    firstTurn === "player 1"
  )
    return true;

  if (
    playerNumber === 2 &&
    firstTurn === "player 2"
  )
    return true;

  return firstTurn ===
    getGameEngineFirstTurnKey(player);

}

function getGameEngineFirstTurnKey(value) {

  return String(value || "")
    .trim()
    .toLowerCase();

}

function getGameEngineString(value) {

  if (
    value === null ||
    value === undefined
  )
    return "";

  return String(value).trim();

}

function getGameEngineFormValue(row, header, fallbackIndex) {

  const headers =
    row && row.__formHeaders
      ? row.__formHeaders
      : [];

  const index =
    headers.indexOf(header);

  if (index !== -1)
    return getGameEngineString(row[index]);

  return getGameEngineString(row[fallbackIndex]);

}


function buildGameEngineRows(formRows) {

  const rows = getGameEngineHeaders();

  formRows.forEach(function(row){

    if(!validateGame(row))
      return;

    const winner =
      determineWinner(row);

    rows.push(
      buildPlayerRow(
        row,
        1,
        winner
      )
    );

    rows.push(
      buildPlayerRow(
        row,
        2,
        winner
      )
    );

  });

  return rows;

}

function buildAnalyticsRow(row, winner) {

  const draw = winner === 0;

  let winnerPlayer = "";
  let loserPlayer = "";

  let winnerFaction = "";
  let loserFaction = "";

  let winnerTP = 0;
  let loserTP = 0;

  let winnerOP = 0;
  let loserOP = 0;

  let winnerVP = 0;
  let loserVP = 0;

  let firstTurnWinner = "Draw";

  if (draw) {

    winnerPlayer = row[FORM.PLAYER1];
    loserPlayer = row[FORM.PLAYER2];

    winnerFaction =
      canonicalizeArmyName(row[FORM.WINNINGFACTION]);
    loserFaction =
      canonicalizeArmyName(row[FORM.LOSINGFACTION]);

    winnerTP = Number(row[FORM.P1TP]) || 0;
    loserTP = Number(row[FORM.P2TP]) || 0;

    winnerOP = Number(row[FORM.P1OP]) || 0;
    loserOP = Number(row[FORM.P2OP]) || 0;

    winnerVP = Number(row[FORM.P1VP]) || 0;
    loserVP = Number(row[FORM.P2VP]) || 0;

    firstTurnWinner =
      row[FORM.FIRSTTURN] === "Player 1"
        ? winnerPlayer
        : row[FORM.FIRSTTURN] === "Player 2"
          ? loserPlayer
          : String(row[FORM.FIRSTTURN] || "").trim();

  } else {

    if (winner === 1) {

      winnerPlayer = row[FORM.PLAYER1];
      loserPlayer = row[FORM.PLAYER2];

      winnerFaction =
        canonicalizeArmyName(row[FORM.WINNINGFACTION]);
      loserFaction =
        canonicalizeArmyName(row[FORM.LOSINGFACTION]);

      winnerTP = Number(row[FORM.P1TP]) || 0;
      loserTP = Number(row[FORM.P2TP]) || 0;

      winnerOP = Number(row[FORM.P1OP]) || 0;
      loserOP = Number(row[FORM.P2OP]) || 0;

      winnerVP = Number(row[FORM.P1VP]) || 0;
      loserVP = Number(row[FORM.P2VP]) || 0;

      firstTurnWinner =
        isGameEngineFirstTurnPlayer(
          row,
          1,
          winnerPlayer
        )
          ? "Yes"
          : "No";

    } else {

      winnerPlayer = row[FORM.PLAYER2];
      loserPlayer = row[FORM.PLAYER1];

      winnerFaction =
        canonicalizeArmyName(row[FORM.WINNINGFACTION]);
      loserFaction =
        canonicalizeArmyName(row[FORM.LOSINGFACTION]);

      winnerTP = Number(row[FORM.P2TP]) || 0;
      loserTP = Number(row[FORM.P1TP]) || 0;

      winnerOP = Number(row[FORM.P2OP]) || 0;
      loserOP = Number(row[FORM.P1OP]) || 0;

      winnerVP = Number(row[FORM.P2VP]) || 0;
      loserVP = Number(row[FORM.P1VP]) || 0;

      firstTurnWinner =
        isGameEngineFirstTurnPlayer(
          row,
          2,
          winnerPlayer
        )
          ? "Yes"
          : "No";

    }

  }

  const gameResult =
    draw
      ? "Draw"
      : winner === 1
        ? "Player 1 Victory"
        : "Player 2 Victory";

  const winnerArmyListId =
    getGameEngineFormArmyListId(
      row,
      FORM.WINNER_ARMY_LIST_ID
    );

  const loserArmyListId =
    getGameEngineFormArmyListId(
      row,
      FORM.LOSER_ARMY_LIST_ID
    );

  const winnerArmyCode =
    winnerArmyListId
      ? ""
      : getGameEnginePlayerArmyCode(row, winner);

  const loserArmyCode =
    loserArmyListId
      ? ""
      : getGameEnginePlayerArmyCode(row, winner === 1 ? 2 : 1);

  return [

    row[FORM.DATE],

    row[FORM.DIVISION],

    row[FORM.MISSION],

    winnerPlayer,

    loserPlayer,

    winnerFaction,

    loserFaction,

    winnerTP,

    loserTP,

    winnerOP,

    loserOP,

    winnerVP,

    loserVP,

    row[FORM.MOMENT],

    firstTurnWinner,

    getGameEngineEventId(row),

    getGameEngineGameType(row),

    gameResult,

    winnerArmyListId,

    loserArmyListId,

    winnerArmyCode,

    loserArmyCode,

    canonicalGameId_(row, 0)

  ];

}

function getGameEnginePlayerArmyCode(row, playerNumber) {

  const column =
    playerNumber === 1
      ? FORM.PLAYER1_ARMY_CODE
      : FORM.PLAYER2_ARMY_CODE;

  if (
    !row ||
    row.length <= column
  )
    return "";

  return String(row[column] || "").trim();

}

function getGameEngineEventId(row) {

  // `row` is a Form Responses row. Game Engine rows use CONFIG.ENGINE indexes.
  if (getGameEngineGameType(row) === "casual")
    return "";

  if (
    row &&
    row.length > FORM.EVENT_ID &&
    String(row[FORM.EVENT_ID] || "").trim() !== ""
  )
    return String(row[FORM.EVENT_ID]).trim();

  return EVENT_ENGINE_DEFAULT_EVENT_ID;

}

function getGameEngineGameType(row) {

  // `row` is a Form Responses row. Use getGameEngineRowGameType for Game Engine rows.
  if (
    row &&
    row.length > FORM.GAME_TYPE &&
    String(row[FORM.GAME_TYPE] || "").trim() !== ""
  )
    return normalizeGameType(row[FORM.GAME_TYPE]);

  return "league";

}

function normalizeGameType(value) {

  const type =
    String(value || "")
      .trim()
      .toLowerCase();

  if (type === "tournament")
    return "tournament";

  if (type === "casual")
    return "casual";

  if (type === "narrative")
    return "narrative";

  if (type === "all" || type === "all games")
    return "all";

  return "league";

}

function getGameEnginePlayerArmyListId(row, playerNumber, winner) {

  if (winner === 0) {
    return playerNumber === 1
      ? getGameEngineFormArmyListId(row, FORM.WINNER_ARMY_LIST_ID)
      : getGameEngineFormArmyListId(row, FORM.LOSER_ARMY_LIST_ID);
  }

  const playerWon =
    winner === playerNumber;

  return playerWon
    ? getGameEngineFormArmyListId(row, FORM.WINNER_ARMY_LIST_ID)
    : getGameEngineFormArmyListId(row, FORM.LOSER_ARMY_LIST_ID);

}

function getGameEngineFormArmyListId(row, column) {

  if (
    !row ||
    row.length <= column
  )
    return "";

  const id =
    Number(row[column]) || 0;

  return id > 0
    ? String(id)
    : "";

}
function buildGameAnalyticsRows(formRows) {

  const rows = getGameAnalyticsHeaders();

  formRows.forEach(function(row){

    if(!validateGame(row))
      return;

    const winner =
      determineWinner(row);

    rows.push(
      buildAnalyticsRow(
        row,
        winner
      )
    );

  });

  return rows;

}

return {engine:buildGameEngineRows(rows),analytics:buildGameAnalyticsRows(rows)}
}
function buildPublicAnalyticsPlayers_(divisions) {
  return (divisions || []).map(function(division) {
    return {
      division: division.division,
      divisionLabel: division.divisionLabel,
      standings: (division.standings || []).map(function(player) {
        return {
          displayName: player.displayName || player.player,
          games: Number(player.games) || 0,
          player: player.player,
          tp: Number(player.tp) || 0,
          wins: Number(player.wins) || 0
        };
      })
    };
  });
}

function buildPublicAnalyticsFactions_(factions) {
  return (factions || []).map(function(faction) {
    return {
      averageOP: Number(faction.averageOP) || 0,
      games: Number(faction.games) || 0,
      name: faction.name,
      winRate: Number(faction.winRate) || 0
    };
  });
}

function buildPublicAnalyticsMissions_(missions) {
  return (missions || []).map(function(mission) {
    return {
      averageOP: Number(mission.averageOP) || 0,
      firstTurnWinRate: Number(mission.firstTurnWinRate) || 0,
      games: Number(mission.games) || 0,
      mission: mission.mission
    };
  });
}

function buildPublicAnalyticsRecordBook_(records) {
  const selected = {};
  [
    "highestScoringGame",
    "largestOPMargin",
    "mostActiveFaction",
    "mostActiveMission"
  ].forEach(function(key) {
    const record = records && records[key];
    if (!record) {
      selected[key] = null;
      return;
    }
    selected[key] = {
      displayName: record.displayName || "",
      faction: record.faction || "",
      loser: record.loser || "",
      loserDisplayName: record.loserDisplayName || "",
      name: record.name || "",
      type: record.type || "",
      winner: record.winner || "",
      winnerDisplayName: record.winnerDisplayName || ""
    };
  });
  return selected;
}


export function project(data) {
  return data.map(d=>({eventId:d.eventId,eventType:d.eventType,gameType:d.gameType,
    players:buildPublicAnalyticsPlayers_(d.players),factions:buildPublicAnalyticsFactions_(d.factions),
    missions:buildPublicAnalyticsMissions_(d.missions),records:buildPublicAnalyticsRecordBook_(d.records)}))
}
