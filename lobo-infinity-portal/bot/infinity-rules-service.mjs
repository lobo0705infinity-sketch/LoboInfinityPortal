import { rulesFileRevision } from './rules-answer-cache.mjs'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
export const RULES_MANIFEST_PATH = resolve(root, 'data/infinity-rules/sources.json')
export const RULES_INDEX_PATH = resolve(root, 'data/infinity-rules/rules-search-index.json')

const aliases = new Map([
  ['dodging', ['dodge']], ['dodged', ['dodge']],
  ['super jump', ['super-jump']], ['superjump', ['super-jump']],
  ['cautious move', ['cautious movement']],
  ['aro', ['automatic reaction order']], ['camo', ['camouflaged state', 'camouflage']],
  ['link team', ['fireteam', 'fireteam integrity']], ['shoot back', ['automatic reaction order', 'bs attack']],
  ['repeater penalty', ['repeater', 'firewall', 'hacking area']], ['zoc', ['zone of control']], ['lof', ['line of fire']],
  ['msv', ['multispectral visor']], ['msv1', ['multispectral visor level 1']], ['msv2', ['multispectral visor level 2']], ['msv3', ['multispectral visor level 3']],
  ['khd', ['killer hacking device']], ['smoke', ['smoke ammunition','visibility zones']],
])
const stopWords = new Set('a an and are as at be before by can do does for from how i if in into is it my of on or same say since that the this through to what when which with'.split(' '))
const officialTerms = ['zero pain','discover','camouflaged state','camouflaged marker','order expenditure sequence','stealth','repeater','hacking area','firewall','mines','dodge','impetuous','impersonation','coordinated order','place deployable','deployable weapon','line of fire','zone of control','fireteam','fireteam integrity','mimetism','guts roll','suppressive fire','specialist troops','classified objective','secure hvt','bs attack','automatic reaction order','lieutenant','direct template weapon','panoply','peripheral']

// Restore bounded PDF excerpts whose two-column source layout does not survive
// plain-text extraction reliably. Each excerpt is checked against the matching
// official N5.3 wiki page as well as the activated PDF.
const rulesSupplements = Object.freeze([
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 113, printedPage: '113',
  requiresGroupJump: true, exampleUrl: 'https://infinitythewiki.com/Fireteams_in_the_Active_Turn',
  section: 'Super-Jump and Multiple Troopers Example (wiki supplement to p. 113)', headings: ['Fireteams', 'Super-Jump', 'Jump'],
  structuredBlockTypes: ['EXAMPLE'],
  text: 'Official wiki example summary (https://infinitythewiki.com/Fireteams_in_the_Active_Turn): When a Fireteam, Coordinated Order or Peripheral group declares Jump first, each Super-Jump user can Jump as a Basic Short Skill. Each other trooper chooses a Long Skill Jump (no second Skill) or Idle (eligible for the second Skill). A normal Move cannot replace that first Jump. Those using the short Jump can also participate in the second Skill.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 113, printedPage: '113',
  section: 'SUPER-JUMP', headings: ['SUPER-JUMP', 'EFFECTS'],
  structuredBlockTypes: ['EFFECTS', 'REMEMBER'], canonicalTerm: 'super-jump',
  text: 'SUPER-JUMP\nAutomatic Skill, Movement, Optional.\nEFFECTS\nThe user can declare Jump as the first Basic Short Skill of the Order rather than a Long Skill, and combine it with another legal Basic Short Skill or Short Skill. Short Jump normally uses the first MOV value plus 2 inches; if the profile lists a bracketed Super-Jump distance, the bracketed distance replaces the 2 inches for Short Jump only. A Trooper may declare Jump as a Basic Short Skill once per Order; a second Move uses the second MOV value. If Jump is instead declared as a Long Skill with Super-Jump, the maximum is first MOV plus 4 inches. These distances are effects of declaring Jump. The user has no Partial Cover MODs along the jump route; Super-Jump can be used in the Impetuous Phase under the applicable restrictions. Announce the entire trajectory; Jump cancels Prone and the Trooper has 360-degree LoF along that trajectory.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 47, printedPage: '47',
  section: 'IMPACT TEMPLATES — MAIN TARGET MODIFIERS', headings: ['IMPACT TEMPLATE WEAPONS', 'EFFECTS'],
  structuredBlockTypes: ['EFFECTS'], canonicalTerm: 'impact template weapons',
  text: 'IMPACT TEMPLATE WEAPONS\nAll MODs applied to the attacker’s Roll are determined using a valid Main Target as the basis. This Roll is compared separately against each Secondary Target. Each affected enemy resolves its Face to Face Roll independently; one target’s result cannot affect the others. The Main Target and Secondary Targets may Dodge with PH, or PH-3 without LoF to the attacker. Scenery that blocks LoF from the Blast Focus prevents the template from affecting a Trooper behind it.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 44, printedPage: '44',
  section: 'TEMPLATE WEAPONS — CRITICALS AND SECONDARY TARGETS', headings: ['TEMPLATE WEAPONS AND EQUIPMENT', 'EFFECTS'],
  structuredBlockTypes: ['EFFECTS'], canonicalTerm: 'template weapons and equipment',
  text: 'CRITICAL HITS WITH TEMPLATE WEAPONS\nA Critical with a Template Weapon counts as a Critical only against the Main Target. Against Secondary Targets it is a successful Roll instead of a Critical. Each affected enemy may make a separate Face to Face Roll against a Template Attack that required a Roll to hit.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 73, printedPage: '73',
  section: 'MINE DISPENSER — DROP BEARS BS MODE', headings: ['MINE DISPENSER', 'DROP BEARS', 'EFFECTS'],
  structuredBlockTypes: ['EFFECTS'], canonicalTerm: 'mine dispenser',
  text: 'Mine Dispenser uses the rules and placement effects of Drop Bears in BS Mode. Targetless permits selecting a location without targeting a Trooper. In BS Mode, a mine cannot be placed with an enemy Camouflage Marker in its Trigger Area unless a valid, non-camouflaged enemy is also in that area. A mine fired this way cannot detonate during that Order. Once deployed, it follows Mines rules. The Trigger Area excludes Total Cover from the template blast focus.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 67, printedPage: '67',
  section: 'T2 AMMUNITION — SAVING ROLLS AND CRITICALS', headings: ['T2 AMMUNITION', 'ROLL', 'EFFECTS'],
  structuredBlockTypes: ['ROLL', 'EFFECTS'], canonicalTerm: 't2 ammunition',
  text: 'T2 AMMUNITION\nAfter a successful attack using T2 Ammunition, the target must make a Saving Roll per hit suffered. Each failed Saving Roll against T2 Ammunition inflicts 2 Wounds on the target. Critical hits with T2 Ammunition cause the target to make an additional Saving Roll. Failing this additional Saving Roll inflicts only 1 additional Wound on the target. Before rolling, identify which die is the hit save and which is the extra Critical save.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 41, printedPage: '41',
  section: 'COVER — CONTACT AND OBSCURATION', headings: ['COVER', 'PARTIAL COVER', 'TOTAL COVER'],
  structuredBlockTypes: ['EFFECTS'], canonicalTerm: 'cover',
  text: 'COVER\nThe target is in Partial Cover when they are in contact with a piece of scenery that partially obscures their Silhouette. Total Cover completely blocks LoF to the target’s Silhouette.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 41, printedPage: '41',
  section: 'COVER — SAVING ROLL MOD', headings: ['COVER', 'EFFECTS'],
  structuredBlockTypes: ['EFFECTS'], canonicalTerm: 'cover',
  text: 'PARTIAL COVER\nIf the target is in Partial Cover, the attacker applies a -3 MOD to their BS Attack Roll and the target applies a +3 MOD to its Saving Roll, if necessary.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 44, printedPage: '44',
  section: 'TEMPLATE WEAPONS — PARTIAL COVER', headings: ['TEMPLATE WEAPONS AND EQUIPMENT', 'IMPORTANT'],
  structuredBlockTypes: ['IMPORTANT'], canonicalTerm: 'template weapons and equipment',
  text: 'TEMPLATE WEAPONS AND EQUIPMENT\nTroopers affected by a Template Weapon do not benefit from the +3 MOD to the Saving Roll for Partial Cover.',
},

{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 171, printedPage: '171',
  section: 'TARGETED STATE', headings: ['TARGETED STATE', 'EFFECTS', 'CANCELLATION'],
  structuredBlockTypes: ['EFFECTS', 'CANCELLATION'], canonicalTerm: 'targeted state',
  text: 'TARGETED STATE\nAny Trooper declaring a BS Attack, Comms Attack, or Discover against a Trooper in Targeted State gains a +3 MOD to the Attribute used. Targeted Troopers apply a -3 WIP MOD to Reset rolls. While Targeted, Cautious Movement may not be declared and Stealth may not be used. Automatic Special Skills and Automatic Equipment function normally. The state is canceled by a successful Normal or Face to Face Reset applying -3 WIP, or an Engineer or equivalent Skill in Silhouette contact spending a Short Skill and passing the required Roll.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 166, printedPage: '166',
  section: 'IMPERSONATION STATE — ACTIVATION', headings: ['IMPERSONATION STATE', 'ACTIVATION'],
  structuredBlockTypes: ['ACTIVATION'], canonicalTerm: 'impersonation state',
  text: 'IMPERSONATION STATE — ACTIVATION\nAutomatic during Deployment for Troopers with Impersonation, passing any necessary WIP Roll. During the Active Turn, Troopers with the Impersonation Skill may only return to this state by spending a Long Skill while outside the LoF of enemy Markers or Troopers. This state may also be activated as indicated by Special Skills, Hacking Programs, etc.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 32, printedPage: '32',
  section: 'CAUTIOUS MOVEMENT', headings: ['CAUTIOUS MOVEMENT', 'EFFECTS', 'IMPORTANT', 'REMEMBER'],
  structuredBlockTypes: ['EFFECTS', 'IMPORTANT', 'REMEMBER'], canonicalTerm: 'cautious movement',
  text: 'CAUTIOUS MOVEMENT\nLong Skill. Movement, No LoF, No Roll.\nEFFECTS\nThe user moves up to its first MOV value. To avoid generating AROs, both the starting and ending positions must be outside every enemy Model and Marker’s LoF and ZoC. Otherwise AROs are generated normally. A Hackable Trooper in Model form must also start and finish outside enemy Hackers’ Hacking Areas; this additional restriction does not apply to non-Hackable models. Follow General Movement Rules and Moving and Measuring.\nIMPORTANT\nTAGs, Remotes, Vehicles, motorcycle users, Aerial users and Troopers in Targeted State cannot declare this Skill.\nREMEMBER\nA Trooper still in Hidden Deployment is not a Model or Marker on the table. Its recorded position therefore cannot generate a reaction to Cautious Movement through LoF or ZoC.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 161, printedPage: '161',
  section: 'HIDDEN DEPLOYMENT STATE — EFFECTS', headings: ['HIDDEN DEPLOYMENT STATE', 'EFFECTS'],
  structuredBlockTypes: ['EFFECTS'], canonicalTerm: 'hidden deployment state',
  text: 'HIDDEN DEPLOYMENT STATE\nEFFECTS\nThe user is not on the battlefield as a Model or Marker until their State is canceled. Normally the recorded position is checked when determining eligibility to declare an ARO; the specific Cautious Movement REMEMBER exception still applies. The state cannot be regained once canceled.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 162, printedPage: '162',
  section: 'HIDDEN DEPLOYMENT STATE — CANCELLATION', headings: ['HIDDEN DEPLOYMENT STATE', 'CANCELLATION'],
  structuredBlockTypes: ['CANCELLATION'], canonicalTerm: 'hidden deployment state',
  text: 'HIDDEN DEPLOYMENT STATE\nCANCELLATION\nDeclaring an Order or a legal ARO reveals the Trooper at the recorded position; a specific Skill such as Sensor can also cancel Hidden Deployment. A Trooper eligible for a Marker State may retain that Marker State when declaring Cautious Movement themselves, delaying an ARO against a Marker, or preventing an enemy from returning to a Marker State. These are not permission to declare an otherwise unavailable ARO. To prevent an enemy within LoF from returning to Camouflaged or Impersonation State, reveal the Model or Marker when that enemy announces their intention; this special case concerns entering a Marker State, not its Cautious Movement.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 166, printedPage: '166',
  section: 'IMPERSONATION STATE — ALLIED MARKERS', headings: ['IMPERSONATION STATE', 'IMPORTANT'],
  structuredBlockTypes: ['IMPORTANT'], canonicalTerm: 'impersonation state',
  text: 'IMPERSONATION STATE — ALLIED MARKERS\nAn unrevealed IMP-1 or IMP-2 marker is considered an Allied Trooper by its enemies. Troopers cannot enter Silhouette contact with an enemy Impersonation marker. Impersonation markers have 360-degree LoF. An Attack or any Skill requiring a Roll cancels the impersonator’s state. This cancellation applies across the entire declared Order, including when the revealing Skill is performed at the end.',
},
{"sourceId": "infinity-rules-n5.3", "title": "Infinity Rules", "version": "5.3", "authority": 1, "scope": "core", "pdfPage": 174, "printedPage": "174", "section": "NEGATIVE FEEDBACK (NFB)", "headings": ["NEGATIVE FEEDBACK (NFB)", "EFFECTS"], "structuredBlockTypes": ["EFFECTS"], "canonicalTerm": "negative feedback", "text": "NEGATIVE FEEDBACK (NFB)\nUsing an NFB Skill, Equipment, Hacking Program or special rule is incompatible with other NFB elements. Activating one overrides the trooper’s other NFB elements until the new effect is canceled or voluntarily deactivated. A trooper may have only one active NFB element during an Order."},
{"sourceId": "infinity-rules-n5.3", "title": "Infinity Rules", "version": "5.3", "authority": 1, "scope": "core", "pdfPage": 170, "printedPage": "170", "section": "STUNNED STATE — EFFECTS", "headings": ["STUNNED STATE", "EFFECTS"], "structuredBlockTypes": ["EFFECTS"], "canonicalTerm": "stunned state", "text": "STUNNED STATE — EFFECTS\nStunned Troopers cannot declare Attacks. They apply a -3 MOD to any Roll except Saving Rolls. Automatic Special Skills and Equipment continue to work, subject to declaration restrictions."},
{"sourceId": "infinity-rules-n5.3", "title": "Infinity Rules", "version": "5.3", "authority": 1, "scope": "core", "pdfPage": 59, "printedPage": "59", "section": "CYBERMASK", "headings": ["CYBERMASK", "EFFECTS"], "structuredBlockTypes": ["EFFECTS"], "canonicalTerm": "cybermask", "text": "CYBERMASK\nCybermask is a Long Skill with NFB and No Roll. The user must be outside enemy Trooper or Marker LoF. It replaces the hacker with an IMP-2 Marker. Its effects persist until the hacker is revealed under the Impersonation-2 rules. While in IMP-2, its NFB prevents applying other NFB abilities, including Mimetism, Albedo and Holoprojector."},
{"sourceId": "infinity-rules-n5.3", "title": "Infinity Rules", "version": "5.3", "authority": 1, "scope": "core", "pdfPage": 166, "printedPage": "166", "section": "IMPERSONATION STATE — DISCOVER", "headings": ["IMPERSONATION STATE — DISCOVER", "EFFECTS"], "structuredBlockTypes": ["EFFECTS"], "canonicalTerm": "impersonation state", "text": "IMPERSONATION STATE — DISCOVER\nDiscover + BS Attack is permitted against IMP-2. A successful Discover replaces the IMP-2 Marker with its model and cancels Impersonation State. IMP-1 instead becomes IMP-2 after a successful ordinary Discover, and cannot be targeted with this maneuver."},
{"sourceId": "infinity-rules-n5.3", "title": "Infinity Rules", "version": "5.3", "authority": 1, "scope": "core", "pdfPage": 167, "printedPage": "167", "section": "IMPERSONATION STATE — CANCELLATION TIMING", "headings": ["IMPERSONATION STATE — CANCELLATION TIMING", "EFFECTS"], "structuredBlockTypes": ["EFFECTS"], "canonicalTerm": "impersonation state", "text": "IMPERSONATION STATE — CANCELLATION TIMING\nCancellation of Impersonation State applies to the whole declared Order, even if the revealing Skill occurs at the end of the Order."},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 169, printedPage: '169',
  section: 'POSSESSED STATE', headings: ['POSSESSED STATE', 'CANCELLATION'],
  structuredBlockTypes: ['CANCELLATION'], canonicalTerm: 'possessed state',
  text: 'POSSESSED STATE\nCANCELLATION\nIn the owning player’s Tactical Phase, during the Executive Use of Command Tokens step, the player can automatically cancel this state by spending 1 Command Token. The Possessed State is automatically canceled if the owning player successfully affects the Possessed Trooper with the Total Control Hacking Program.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 61, printedPage: '61',
  section: 'TOTAL CONTROL', headings: ['TOTAL CONTROL', 'REQUIREMENTS', 'EFFECTS'],
  structuredBlockTypes: ['REQUIREMENTS', 'EFFECTS'], canonicalTerm: 'total control',
  text: 'TOTAL CONTROL\nThe target must be an enemy TAG, or a TAG in Possessed State. If this Program is used against a TAG in Possessed State, any failed Saving Roll cancels the target’s Possessed State, causing them to enter Normal State, and the Possessed State Token is removed.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 134, printedPage: '134',
  section: 'FIRETEAM INTEGRITY — VOLUNTARY CANCELLATION',
  headings: ['FIRETEAM INTEGRITY', 'FIRETEAM CANCELLATION'],
  structuredBlockTypes: ['EFFECTS'], canonicalTerm: 'fireteam integrity',
  text: 'FIRETEAM INTEGRITY — VOLUNTARY CANCELLATION\nIn the Active or Reactive Turn, the player may voluntarily cancel the Fireteam without spending an Order or Command Token. The player must announce the cancellation before either player spends the Order. Cancelling the whole Fireteam is distinct from an individual Trooper automatically leaving it.',
},
{"sourceId": "infinity-rules-n5.3", "title": "Infinity Rules", "version": "5.3", "authority": 1, "scope": "core", "pdfPage": 22, "printedPage": "22", "section": "REPLACING GAME ELEMENTS", "headings": ["REPLACING GAME ELEMENTS", "DIFFERENT DIAMETERS"], "structuredBlockTypes": ["EFFECTS"], "canonicalTerm": "replacing game elements", "text": "REPLACING GAME ELEMENTS\nFor the same base size, match the original base position. When base sizes differ, align either the centres or the corresponding edges; replacement cannot cancel Engaged State. For a mandatory and inevitable replacement due to a rule, Special Skill or Equipment with the Obligatory Label, insufficient space for the new Silhouette causes the replacement Trooper to enter Immobilized-A. This IMM-A can only be cancelled by the conditions of the containing space changing; its usual cancellation methods cannot cancel it. A piece of Equipment is instead removed from the table."},
{"sourceId":"infinity-rules-n5.3","title":"Infinity Rules","version":"5.3","authority":1,"scope":"core","pdfPage":164,"printedPage":"164","section":"IMMOBILIZED-A STATE","headings":["IMMOBILIZED-A STATE","EFFECTS"],"structuredBlockTypes":["EFFECTS"],"canonicalTerm":"immobilized-a state","text":"IMMOBILIZED-A STATE\nTroopers in Immobilized-A State cannot declare any Skill or ARO, except Dodge, applying a -6 PH MOD. Automatic Special Skills and Equipment continue to work, but the Trooper must still respect all declaration restrictions. A successful Normal or Face to Face Dodge Roll with this MOD cancels the state. An Engineer or equivalent Skill can cancel the state in Silhouette contact with a successful Normal WIP Roll."},
{"sourceId":"infinity-rules-n5.3","title":"Infinity Rules","version":"5.3","authority":1,"scope":"core","pdfPage":165,"printedPage":"165","section":"IMMOBILIZED-B STATE","headings":["IMMOBILIZED-B STATE","EFFECTS"],"structuredBlockTypes":["EFFECTS"],"canonicalTerm":"immobilized-b state","text":"IMMOBILIZED-B STATE\nTroopers in Immobilized-B State cannot declare any Skill, Attack or ARO, except Reset applying a -3 WIP MOD. Automatic Special Skills and Equipment continue to work, but the Trooper must still respect all declaration restrictions. A successful Normal or Face to Face Reset Roll with this MOD cancels the state. An Engineer or equivalent Skill can cancel the state in Silhouette contact with a successful Normal WIP Roll."},
{"sourceId":"infinity-rules-n5.3","title":"Infinity Rules","version":"5.3","authority":1,"scope":"core","pdfPage":144,"printedPage":"144","section":"VISIBILITY CONDITIONS — WHITE NOISE ZONE","headings":["VISIBILITY CONDITIONS — WHITE NOISE ZONE","EFFECTS"],"structuredBlockTypes":["EFFECTS"],"canonicalTerm":"visibility conditions","text":"VISIBILITY CONDITIONS — WHITE NOISE ZONE\nLoF cannot be drawn into, through, or out of a Zero Visibility Zone. Any Trooper who is the target of a BS Attack into, through, or out of a Zero Visibility Zone treats it as a Poor Visibility Zone when drawing LoF to the attacker. A White Noise Zone acts as a Zero Visibility Zone, but only for Troopers with Marksmanship or a Multispectral Visor of any Level, or other Equipment specifying the same. When an MSV Trooper is the target of a BS Attack through White Noise, their visor cannot reduce the resulting Poor Visibility MOD."},
{"sourceId":"infinity-rules-n5.3","title":"Infinity Rules","version":"5.3","authority":1,"scope":"core","pdfPage":75,"printedPage":"75","section":"MODIFIERS EXPLAINED","headings":["MODIFIERS EXPLAINED","EFFECTS"],"structuredBlockTypes":["EFFECTS"],"canonicalTerm":"modifiers explained","text":"MODIFIERS EXPLAINED\nA MOD in round brackets next to a Skill, Weapon or Equipment only applies when using it. Negative MODs only apply to enemies. BS Attack (Shock) adds Shock ammunition when the user makes a BS Attack. Dodge (-3) means that when its user declares Dodge, opponents in Face to Face Rolls suffer a -3 MOD."},

{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 64, printedPage: '64',
  section: 'ELECTROMAGNETIC (E/M) AMMUNITION',
  headings: ['ELECTROMAGNETIC (E/M) AMMUNITION', 'EFFECTS'],
  structuredBlockTypes: ['ROLL', 'EFFECTS'], canonicalTerm: 'electromagnetic (e/m) ammunition',
  text: 'ELECTROMAGNETIC (E/M) AMMUNITION\nAfter a successful E/M Attack, the target makes two Saving Rolls per hit using half their BTS, rounded up. Each failed Saving Roll causes the target to enter Isolated State. If the target is HI, a TAG, REM, or Vehicle, it also enters Immobilized-B State.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 67, printedPage: '67',
  section: 'COMBINED AMMUNITION', headings: ['COMBINED AMMUNITION'],
  structuredBlockTypes: ['EXAMPLE'], canonicalTerm: 'combined ammunition',
  text: 'COMBINED AMMUNITION\nResolve combined ammunition as one ammunition with the effects of each component. For N+E/M Ammunition, the E/M component requires two Saving Rolls with BTS halved. The Normal component inflicts one Wound for each failed Saving Roll. Any failed Saving Roll also causes Isolated State, and Immobilized-B for HI, TAGs, REMs, and Vehicles.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 168, printedPage: '168',
  section: 'ISOLATED STATE', headings: ['ISOLATED STATE', 'ACTIVATION', 'EFFECTS'],
  structuredBlockTypes: ['ACTIVATION', 'EFFECTS'], canonicalTerm: 'isolated state',
  text: 'ISOLATED STATE\nA Trooper or game element enters Isolated State after a successful Attack or effect capable of causing this state. In Isolated State, Skills and Equipment with the Comms Attack or Comms Equipment Labels or Traits, including Repeaters, are disabled. Other Automatic Skills and Equipment continue to work.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 175, printedPage: '175',
  section: 'DEPLOYABLE TRAIT', headings: ['DEPLOYABLE', 'NON-LETHAL'],
  structuredBlockTypes: ['BODY'], canonicalTerm: 'deployable',
  text: 'DEPLOYABLE\nDeployable weapons and pieces of Equipment have their own profiles and Attributes, and can be chosen as targets. A Deployable that enters Unconscious State passes directly to Dead State and is removed from the table.\nNON-LETHAL\nA weapon or piece of Equipment with this Trait never inflicts Wounds on the target, regardless of its ammunition.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 7, printedPage: '7',
  section: 'OPEN AND PRIVATE INFORMATION',
  headings: ['OPEN AND PRIVATE INFORMATION', 'FIRETEAM BONUSES'],
  structuredBlockTypes: ['IMPORTANT'], canonicalTerm: 'open and private information',
  controllingTerms: ['fireteam bonuses'],
  text: 'OPEN AND PRIVATE INFORMATION\nArmy List information not explicitly designated Private is Open and knowable to all. Open Information must be shared while deploying and whenever the opponent asks during the game. Private Information stays secret until an event requires disclosure.\nIMPORTANT: A Fireteam\'s Bonuses are Private Information until a player declares a BS Attack, Discover, or another Skill that benefits from those Bonuses.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 132, printedPage: '132',
  section: 'INFINITY FIRETEAMS — FIRETEAM CREATION AND TYPES',
  headings: ['FIRETEAM CREATION', 'FIRETEAM TYPES'],
  structuredBlockTypes: ['IMPORTANT'], canonicalTerm: 'fireteam creation',
  text: 'FIRETEAM CREATION\nEach Army has a Fireteams Chart specifying the number and types of Fireteams it may create. When a Fireteam is created, the player must declare which Troopers are members and follow all the rules and instructions in the Army\'s Fireteams Chart. Fireteam types are Duo, Haris, and Core. At creation a Duo has two Troopers, a Haris three, and a Core three to five, subject to the Sectorial Fireteams Chart.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 133, printedPage: '133',
  section: 'FIRETEAMS CHART', headings: ['FIRETEAMS CHART'],
  structuredBlockTypes: ['EXAMPLE'], canonicalTerm: 'fireteams chart',
  text: 'FIRETEAMS CHART\nThe official current Fireteams Charts are in the Infinity Army app. Their named Fireteam entries specify which type or types may be created, how many Troopers may join, required Troopers, and any special creation conditions. The chart example names Rodoks and Hungries Fireteams and explains that a Rodoks Fireteam can be Duo or Haris.',
},
{
  "sourceId": "infinity-rules-n5.3",
  "title": "Infinity Rules",
  "version": "5.3",
  "authority": 1,
  "scope": "core",
  "pdfPage": 74,
  "printedPage": "74",
  "section": "SYMBIOBOMB",
  "headings": [
    "SYMBIOBOMB",
    "EFFECTS"
  ],
  "structuredBlockTypes": [
    "LABELS",
    "EFFECTS",
    "EXAMPLE"
  ],
  "canonicalTerm": "symbiobomb",
  "controllingTerms": [
    "assignable (transmutation)"
  ],
  "text": "SYMBIOBOMB\nThe SymbioBomb is a single-use weapon that allows its owner, a Trooper whose Unit Profile must list the SymbioBomb, to assign it to another Trooper in the same army, who is known as the user, in order to grant the latter additional attack and support advantages.\nAssignable (Transmutation), Comms Attack, Optional.\nEFFECTS\nBy expending one Short Skill/ARO, the user can use one Pheroware Tactic: Endgame, Eraser, or Mirrorball (see Weapons Chart).\nWhen using the Endgame or Eraser Pheroware Tactics with a SymbioBomb, a -3 MOD is applied to the target of the Comms Attack in any Face to Face Roll.\nThe SymbioBomb is removed from the game table at the end of the Order in which it was used.\nEXAMPLE OF SYMBIOBOMB\nDuring the Deployment Phase, the Tohaa Player assigns its Kaeltar Specialist's SymbioBombs to a Sakiel and to a Gorgos, who already had a SymbioMate."
},
{
  "sourceId": "infinity-rules-n5.3",
  "title": "Infinity Rules",
  "version": "5.3",
  "authority": 1,
  "scope": "core",
  "pdfPage": 174,
  "printedPage": "174",
  "section": "ASSIGNABLE (TRANSMUTATION)",
  "headings": [
    "ASSIGNABLE (TRANSMUTATION)"
  ],
  "structuredBlockTypes": [
    "LABEL"
  ],
  "canonicalTerm": "assignable (transmutation)",
  "text": "ASSIGNABLE (TRANSMUTATION)\nWhen deploying its owner during the Deployment Phase, and only then, this weapon or piece of Equipment can be assigned to Troopers who possess the Transmutation (X) Special Skill, and are present on the game table as a Model (excluding Troopers using Airborne Deployment, Hidden Deployment, Impersonation State, etc.).\nA Trooper possessing the Transmutation (X) Special Skill cannot receive more than one weapon or piece of Equipment of the same type with the Assignable (Transmutation) Label.\nWeapons and pieces of Equipment with the Assignable Label must be placed and remain in base contact with their user, the assigned Trooper, moving along with them.\nThese weapons and pieces of Equipment are Game State Tokens rather than Models."
},
{
  "sourceId": "infinity-rules-n5.3",
  "title": "Infinity Rules",
  "version": "5.3",
  "authority": 1,
  "scope": "core",
  "pdfPage": 74,
  "printedPage": "74",
  "section": "WILDPARROT",
  "headings": [
    "WILDPARROT",
    "EFFECTS"
  ],
  "structuredBlockTypes": [
    "EFFECTS"
  ],
  "canonicalTerm": "wildparrot",
  "controllingTerms": [
    "mines"
  ],
  "text": "WILDPARROT\nThis mobile weapons platform has been designed to be deployed on the battlefield at a distance, acting as a Mine with E/M Special Ammunition.\nEFFECTS\nThese weapons are placed with the Place Deployable or Intuitive Attack Common Skills, always applying the Deployable and Perimeter rule.\nTherefore, when players deploy this weapon, they place the WildParrot totally inside the Zone of Control of the Trooper, instead of placing it in Silhouette contact.\nDeployed WildParrots work like E/M Mines, except that a WildParrot Token or Model is placed instead of a Camouflage Marker."
},
{
  "sourceId": "infinity-rules-n5.3",
  "title": "Infinity Rules",
  "version": "5.3",
  "authority": 1,
  "scope": "core",
  "pdfPage": 72,
  "printedPage": "72",
  "section": "MINES",
  "headings": [
    "MINES"
  ],
  "structuredBlockTypes": [
    "EFFECTS",
    "REMEMBER"
  ],
  "canonicalTerm": "mines",
  "text": "MINES\nEFFECTS\nThe Small Teardrop Template must be placed so that it affects the enemy Model or Marker that triggered the Mine.\nRestriction: A Mine never triggers if the Small Teardrop Template would affect an ally, even if that ally is Unconscious.\nOnce on the game table, Mines must trigger when an enemy Model or Marker declares or executes a Skill or ARO inside their Trigger Area, checking it at that moment by placing the Small Teardrop Template. If it is determined that the Model or Marker is not within the Trigger Area, the Mine will neither detonate nor be revealed.\nThe Trigger Area of a Mine is the area within the radius of the Small Teardrop Template, extended out from the edge of the base of the Mine. The Trigger Area excludes any areas in Total Cover from the Blast Focus of the Small Teardrop Template.\nREMEMBER\nDodge movement and movement from failed Guts Rolls does not generate AROs or trigger Deployable Weapons or Equipment."
},
{
  "sourceId": "infinity-rules-n5.3",
  "title": "Infinity Rules",
  "version": "5.3",
  "authority": 1,
  "scope": "core",
  "pdfPage": 45,
  "printedPage": "45",
  "section": "TEMPLATE WEAPONS INTO CLOSE COMBAT",
  "headings": [
    "TEMPLATE WEAPONS INTO CLOSE COMBAT"
  ],
  "structuredBlockTypes": [
    "EFFECTS",
    "REMEMBER"
  ],
  "canonicalTerm": "template weapons into close combat",
  "text": "TEMPLATE WEAPONS INTO CLOSE COMBAT\nTemplate Weapons placed on a group of Troopers engaged in Close Combat will always affect every Trooper involved, even if, due to the Template's placement, it contacts only some of them. Players must take this into account, since Attacks cannot be performed against Allied Troopers."
},
{
  "sourceId": "infinity-rules-n5.3",
  "title": "Infinity Rules",
  "version": "5.3",
  "authority": 1,
  "scope": "core",
  "pdfPage": 97,
  "printedPage": "97",
  "section": "IMPETUOUS",
  "headings": [
    "IMPETUOUS",
    "EFFECTS"
  ],
  "structuredBlockTypes": [
    "REQUIREMENTS",
    "EFFECTS"
  ],
  "canonicalTerm": "impetuous",
  "text": "IMPETUOUS\nAUTOMATIC SKILL\nImpetuous Phase, Obligatory.\nEFFECTS\nDuring the Turn's Impetuous Phase, the player may activate each Impetuous Trooper once, without spending an Order. Removing the Impetuous Token to activate the Trooper counts as spending an Order on them, applying the Order Expenditure Sequence normally.\nRestriction: Impetuous activations only allow a fixed set of Skill combinations: Move + CC Attack; Move + BS Attack; Move + Dodge; Move + Idle; Move + Move; Jump; Climb; Berserk; Skills with the Airborne Deployment Label; those Skills that specify they can be used during the Impetuous Phase.\nRestriction: In the Impetuous Phase, when declaring a Skill with the Movement Label, the Trooper must always move the full corresponding MOV value, attempting to perform the first of these options that the Trooper can complete:\nEnter Silhouette contact with an Enemy Trooper during this move.\nGo towards the Enemy Deployment Zone without doubling back from the movement's starting position, applying the following priorities:\n1. Use their complete MOV value.\n2. End their movement as close to the Enemy Deployment Zone as possible.\n3. If they cannot end their movement closer to the enemy Deployment Zone, the Trooper performs an Idle.\nOnce inside the enemy Deployment Zone, the Trooper can move normally as long as they stay inside it.\nTroopers may only move a shorter distance if they reach Silhouette contact with an Enemy or a Special Terrain area hinders their Movement or forces them to declare Jump or Climb.\nIn the Impetuous Phase, when declaring Move, Jump, or Climb, the Trooper must cancel Prone State, move the full corresponding MOV value, and cannot enter Prone State at the end of the movement.\nRestriction: Impetuous Troopers cannot enter Marker States (Camouflaged, Impersonation...), or any other States that say so. Furthermore, they cannot enter Prone state at the end of the Order."
},
{
  "sourceId": "infinity-rules-n5.3",
  "title": "Infinity Rules",
  "version": "5.3",
  "authority": 1,
  "scope": "core",
  "pdfPage": 79,
  "printedPage": "79",
  "section": "DODGE",
  "headings": [
    "DODGE",
    "EFFECTS"
  ],
  "structuredBlockTypes": [
    "REQUIREMENTS",
    "EFFECTS"
  ],
  "canonicalTerm": "dodge",
  "text": "DODGE\nSHORT SKILL / ARO\nMovement\nREQUIREMENTS\nTroopers can only Dodge if at least one of these is true: They are the Active Trooper; in the Reactive Turn, if they are allowed to declare an ARO.\nEFFECTS\nA successful Normal or Face to Face Dodge Roll allows the user to move up to 2 inches. This movement is measured, declared, and the Trooper moves, during the Effects step of the Order Expenditure Sequence. If both players have Troopers that successfully Dodged, the Active Player will move their Troopers first, then the Reactive Player will move theirs.\nThis movement does not generate AROs or trigger Deployable Weapons or Equipment.\nDodge follows the General Movement Rules as well as the Moving and Measuring sidebar.\nDodge allows the user to enter Engaged State with an enemy, as long as the movement is enough to reach Silhouette contact with that enemy."
},
  {
    sourceId: 'its-season-18',
    title: 'ITS Season 18: Overheat',
    version: '2026.09.04',
    authority: 1,
    scope: 'ITS',
    pdfPage: 54,
    printedPage: '54',
    section: 'USE PANOPLIES',
    headings: ['USE PANOPLIES', 'SHORT SKILL', 'REQUIREMENTS', 'EFFECTS', 'PANOPLY CHART'],
    structuredBlockTypes: ['REQUIREMENTS', 'EFFECTS'],
    canonicalTerm: 'use panoplies',
    text: 'USE PANOPLIES\nSHORT SKILL\nAttack, Scenario.\nREQUIREMENTS\nThe Trooper must be in Silhouette contact with a Panoply.\nEFFECTS\nBy succeeding at a WIP Roll, a Trooper gains the D-Charges weapon or, if their player prefers, makes a Roll on the Panoply Chart to obtain one different weapon or piece of equipment. Once a success has been rolled, that Trooper cannot use this Panoply again.\nTroopers possessing the Booty Special Skill, or any other Skill which specifies so, do not need to make the WIP Roll.\nA Trooper in Silhouette contact with this piece of scenery may spend one Short Skill of an Order to cancel their Unloaded State.\nIf a Trooper rolls a weapon or piece of equipment they already have, they can repeat the roll on the Panoply Chart.',
  },
{"sourceId": "infinity-rules-n5.3", "title": "Infinity Rules", "version": "5.3", "authority": 1, "scope": "core", "pdfPage": 120, "printedPage": "120", "section": "BAGGAGE", "headings": ["BAGGAGE", "EFFECTS"], "structuredBlockTypes": ["EFFECTS"], "canonicalTerm": "baggage", "text": "BAGGAGE\nAUTOMATIC EQUIPMENT\nObligatory, No Roll.\nAn allied non-Null Trooper within the Baggage provider’s Zone of Control can declare Reload, benefiting one Trooper per Order. Separately, during the States Phase all allied Troopers within that Zone of Control automatically recover spent Disposable uses or cancel Unloaded. Already deployed items remain on the table. Non-Reloadable items cannot regain their uses."},
{"sourceId": "infinity-rules-n5.3", "title": "Infinity Rules", "version": "5.3", "authority": 1, "scope": "core", "pdfPage": 91, "printedPage": "91", "section": "DOGGED", "headings": ["DOGGED", "EFFECTS"], "structuredBlockTypes": ["EFFECTS"], "canonicalTerm": "dogged", "text": "DOGGED\nEFFECTS\nAn activated Dogged Trooper ignores the effects and Null label of Unconscious State for the rest of the Player Turn. Automatic Special Skills and Automatic Equipment function normally."},
{"sourceId": "infinity-rules-n5.3", "title": "Infinity Rules", "version": "5.3", "authority": 1, "scope": "core", "pdfPage": 160, "printedPage": "160", "section": "DISCONNECTED STATE", "headings": ["DISCONNECTED STATE", "EFFECTS"], "structuredBlockTypes": ["EFFECTS"], "canonicalTerm": "disconnected state", "text": "DISCONNECTED STATE\nEFFECTS\nAutomatic Special Skills and Automatic Equipment have no effect while in this state, with the exception of the Peripheral Special Skill."},
{"sourceId": "infinity-rules-n5.3", "title": "Infinity Rules", "version": "5.3", "authority": 1, "scope": "core", "pdfPage": 172, "printedPage": "172", "section": "UNCONSCIOUS STATE", "headings": ["UNCONSCIOUS STATE", "EFFECTS"], "structuredBlockTypes": ["EFFECTS"], "canonicalTerm": "unconscious state", "text": "UNCONSCIOUS STATE\nEFFECTS\nAutomatic Special Skills and Automatic Equipment have no effect while in this state."},
{"sourceId": "infinity-rules-n5.3", "title": "Infinity Rules", "version": "5.3", "authority": 1, "scope": "core", "pdfPage": 172, "printedPage": "172", "section": "UNLOADED STATE", "headings": ["UNLOADED STATE", "EFFECTS"], "structuredBlockTypes": ["EFFECTS"], "canonicalTerm": "unloaded state", "text": "UNLOADED STATE\nA Trooper that exhausts a Disposable item cannot use it again until replenished. Cancellation can occur through Reload in an allied non-Null Baggage provider’s Zone of Control, or automatically during the States Phase while meeting those Baggage conditions. Cancelling Unloaded restores all of the Trooper’s Disposable uses, except Non-Reloadable items."},
{"sourceId": "infinity-rules-n5.3", "title": "Infinity Rules", "version": "5.3", "authority": 1, "scope": "core", "pdfPage": 157, "printedPage": "157", "section": "CAMOUFLAGED STATE", "headings": ["CAMOUFLAGED STATE", "EFFECTS"], "structuredBlockTypes": ["EFFECTS"], "canonicalTerm": "camouflaged state", "text": "CAMOUFLAGED STATE\nAutomatic Skills and Equipment remain functional while Camouflaged. Declaring an Attack, Look Out!, a Skill requiring a Roll, or a Long Skill other than Cautious Movement cancels Camouflaged."},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 65, printedPage: '65',
  section: 'SHOCK AMMUNITION', headings: ['SHOCK AMMUNITION', 'EFFECTS'],
  structuredBlockTypes: ['EFFECTS', 'REMEMBER'], canonicalTerm: 'shock ammunition',
  text: 'SHOCK AMMUNITION\nA failed Shock Saving Roll normally inflicts one Wound. Against a VITA 1 target, a failed Shock Saving Roll also cancels an Unconscious State that the target was already in or entered during this Order, sending the target directly to Dead. This includes Dogged and No Wound Incapacitation.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 104, printedPage: '104',
  section: 'NO WOUND INCAPACITATION', headings: ['NO WOUND INCAPACITATION', 'EFFECTS'],
  structuredBlockTypes: ['EFFECTS', 'REMEMBER'], canonicalTerm: 'no wound incapacitation',
  text: 'NO WOUND INCAPACITATION\nThe player may activate NWI when the trooper enters Unconscious State. The trooper ignores the usual effects and Null label while in NWI. A further Wound sends the user to Dead. Automatic Skills and Equipment still function. The reminder also identifies Shock cancellation of the user’s Unconscious State as a route to Dead.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 175, printedPage: '175',
  section: 'NON-LETHAL', headings: ['TRAITS', 'NON-LETHAL'],
  structuredBlockTypes: ['BODY'], canonicalTerm: 'non-lethal',
  text: 'NON-LETHAL\nA weapon with this Trait cannot inflict a Wound, even when a Skill or MOD adds another ammunition type. A weapon that lists a Saving Roll still resolves that roll.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 95, printedPage: '95',
  section: 'IMMUNITY', headings: ['IMMUNITY', 'EFFECTS'],
  structuredBlockTypes: ['EFFECTS', 'IMPORTANT'], canonicalTerm: 'immunity',
  text: 'IMMUNITY\nImmunity to a named ammunition treats that ammunition as Normal and ignores its special effects and its modifiers to saves. Immunity (BTS) does this for ammunition saved using BTS. Immunity (Enhanced) includes Immunity (BTS). The Non-Lethal trait still applies.',
},
{
  sourceId: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3',
  authority: 1, scope: 'core', pdfPage: 176, printedPage: '176',
  section: 'WEAPON CHART — E/M CARBINE', headings: ['WEAPON CHART', 'CARBINES'],
  structuredBlockTypes: ['CHART'], canonicalTerm: 'e/m carbine',
  text: 'E/M CARBINE\nAmmunition: E/M. Burst: 2. Saving Rolls per hit: 2, using half BTS. Trait: Non-Lethal.',
},
])

export function normalizeRuleText(value) { return String(value ?? '').normalize('NFKD').replace(/[^a-zA-Z0-9+.-]+/g, ' ').trim().toLowerCase() }
function terms(value) { return normalizeRuleText(value).split(/\s+/).filter((term) => term.length > 1 && !stopWords.has(term)) }
const wrapperPatterns=[/^how does (.+?) work$/,/^what does (.+?) do$/,/^what is (.+?)$/,/^explain (.+?)$/,/^how do i use (.+?)$/,/^tell me about (.+?)$/,/^what are the rules for (.+?)$/]
const interactionPatterns=[
  /\b(?:does|can|will|may)\s+(.+?)\s+(break|cancel|trigger|ignore|apply|affect|interact with|work through|see through)\s+(.+?)\??$/i,
  /\b(?:does|can|will|may)\s+(.+?)\s+(?:be used|apply)\s+(?:during|through|against)\s+(.+?)\??$/i,
  /\b(?:does\s+)?(.+?)\s+(?:get|be)\s+(?:broken|cancelled|canceled|ignored)\s+by\s+(.+?)\??$/i,
]
function stripLookupWrapper(value){for(const pattern of wrapperPatterns){const match=value.match(pattern);if(match)return match[1].replace(/\s+(?:skill|equipment)\s*$/,'').trim()}return value}
function editDistance(a,b){const row=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){let previous=row[0];row[0]=i;for(let j=1;j<=b.length;j++){const saved=row[j];row[j]=Math.min(row[j]+1,row[j-1]+1,previous+(a[i-1]===b[j-1]?0:1));previous=saved}}return row[b.length]}
export function printedPageForSource(source, pdfPage) {
  if (source.pageMapping.unnumberedPdfPages?.includes(pdfPage)) return null
  return String(pdfPage + source.pageMapping.pdfOffset)
}
export function headingLines(pageText) {
  return pageText.split(/\r?\n/).map((line) => line.trim()).filter((line) => {
    if (line.length < 3 || line.length > 90) return false
    const letters = line.replace(/[^A-Za-z]/g, '')
    return letters.length >= 3 && letters === letters.toUpperCase()
  })
}
export function sectionForPage(pageText) { return headingLines(pageText).find((heading) => !/^(V\d|FAQS|VERSION|CORVUS|INFINITY$)/.test(heading)) ?? 'Page text' }
export function structuredBlocksForPage(pageText) {
  const labels = /^(REQUIREMENTS|EFFECTS|IMPORTANT|REMEMBER|EXAMPLE(?:\s+\d+)?|CANCELLATION|ACTIVATION)$/
  const blocks=[]; let current={label:'BODY',lines:[]}
  for(const raw of pageText.split(/\r?\n/)){const line=raw.trim();if(!line)continue;if(labels.test(line)){if(current.lines.length)blocks.push({label:current.label,text:current.lines.join(' ')});current={label:line,lines:[]}}else current.lines.push(line)}
  if(current.lines.length)blocks.push({label:current.label,text:current.lines.join(' ')})
  return blocks
}
function expandQuestion(question, extraAliases=[]) { const normalized=normalizeRuleText(question); const expansions=[...extraAliases]; for(const [phrase,values] of aliases)if(normalized.includes(phrase))expansions.push(...values);if(normalized.includes('discover')&&/(camo|camouflaged)/.test(normalized))expansions.push('camouflaged state','order expenditure sequence');if(normalized.includes('zero pain')&&normalized.includes('repeater'))expansions.push('firewall','hacking programs');if(normalized.includes('stealth')&&normalized.includes('aro'))expansions.push('automatic reaction order','zone of control'); return {normalized,expansions:[...new Set(expansions.map(normalizeRuleText))]} }

export function searchRules(chunks, question, {extraAliases=[],limit=12}={}) {
  const expanded=expandQuestion(question,extraAliases); const queryTerms=[...new Set(terms(`${question} ${expanded.expansions.join(' ')}`))]
  const exactPhrases=[...new Set([...expanded.expansions,...question.match(/[A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+)+/g)??[]].map(normalizeRuleText))]
  for(const phrase of officialTerms)if(expanded.normalized.includes(phrase))exactPhrases.push(phrase)
  const headingTerms=(chunk)=>new Set(terms(`${chunk.section??''} ${(chunk.headings??[]).join(' ')}`))
  const scopedItsTerms=queryTerms.filter((term)=>term.length>=4&&chunks.some((chunk)=>chunk.scope==='ITS'&&headingTerms(chunk).has(term))&&!chunks.some((chunk)=>chunk.scope!=='ITS'&&headingTerms(chunk).has(term)))
  exactPhrases.push(...scopedItsTerms)
  const asksIts=/\bits\b|classified|mission|scenario|scoring|specialist troop|objective point/i.test(question)||scopedItsTerms.length>0
  const scored=chunks.map((chunk)=>{let score=0;const matched=[];for(const term of queryTerms){const count=chunk.normalized.split(term).length-1;if(count>0){score+=Math.min(count,5)*(term.length>=8?2.2:1);matched.push(term)}}for(const phrase of exactPhrases)if(phrase.length>2&&chunk.normalized.includes(phrase))score+=officialTerms.includes(phrase)?80:18;if(chunk.sourceId.includes('faq')&&matched.length>=2)score+=5;if(chunk.scope==='ITS')score+=asksIts?8:-12;const heading=normalizeRuleText(chunk.section);for(const term of queryTerms)if(heading.includes(term))score+=6;const allHeadings=normalizeRuleText(chunk.headings.join(' | '));for(const phrase of exactPhrases)if(allHeadings.includes(phrase))score+=100;return{...chunk,score:Number(score.toFixed(2)),method:exactPhrases.some((phrase)=>chunk.normalized.includes(phrase))?'exact-term+lexical':'lexical',matched}}).filter((chunk)=>chunk.score>0).sort((a,b)=>b.score-a.score||a.authority-b.authority||a.pdfPage-b.pdfPage)
  const result=[];const pageKeys=new Set();for(const phrase of exactPhrases){const candidate=scored.find((chunk)=>chunk.normalized.includes(phrase));if(!candidate)continue;const key=`${candidate.sourceId}:${candidate.pdfPage}`;if(!pageKeys.has(key)){pageKeys.add(key);result.push(candidate)}}
  for(const chunk of scored){const key=`${chunk.sourceId}:${chunk.pdfPage}`;if(pageKeys.has(key))continue;pageKeys.add(key);result.push(chunk);if(result.length>=limit)break}
  for(const item of [...result]){if(!item.sourceId.includes('faq'))continue;const neighbor=chunks.find((chunk)=>chunk.sourceId===item.sourceId&&chunk.pdfPage===item.pdfPage+1);if(neighbor&&!result.some((chunk)=>chunk.sourceId===neighbor.sourceId&&chunk.pdfPage===neighbor.pdfPage))result.push({...neighbor,score:Number((item.score-.01).toFixed(2)),method:'adjacent-page-continuation',matched:[]})}
  result.sort((a,b)=>b.score-a.score||a.authority-b.authority||a.pdfPage-b.pdfPage);result.length=Math.min(result.length,limit);return result
}

export function relevantExcerpt(text, query, max=420) { const queryTerms=terms(query);const lower=normalizeRuleText(text);let at=0;for(const term of queryTerms.sort((a,b)=>b.length-a.length)){const found=lower.indexOf(term);if(found>=0){at=found;break}}const start=Math.max(0,at-100);return text.slice(start,start+max).replace(/\n+/g,' ').trim() }
export function sha256(buffer) { return createHash('sha256').update(buffer).digest('hex').toUpperCase() }

let cachedCorpus
export async function loadProductionRulesCorpus({manifestPath=RULES_MANIFEST_PATH,indexPath=RULES_INDEX_PATH,force=false}={}) {
  const production = manifestPath === RULES_MANIFEST_PATH && indexPath === RULES_INDEX_PATH
  const revision = production ? await rulesFileRevision([manifestPath, indexPath]) : null
  if (production && !force && cachedCorpus?.revision === revision) return cachedCorpus
  const [manifestRaw,indexRaw]=await Promise.all([readFile(manifestPath),readFile(indexPath)])
  const manifest=JSON.parse(manifestRaw);const index=JSON.parse(indexRaw)
  if(!manifest.derivedIndex?.sha256||sha256(indexRaw)!==manifest.derivedIndex.sha256)throw new Error('Infinity rules search index checksum mismatch')
  for(const source of manifest.sources){const indexed=index.sources.find((item)=>item.id===source.id);if(!indexed||indexed.version!==source.version||indexed.sourceSha256!==source.sha256)throw new Error(`Infinity rules index source mismatch: ${source.id}`)}
  const trustedUrls=new Map(manifest.sources.map((source)=>[source.id,source.officialUrl]))
  // The p. 86 parser attached an Aerial sidebar to Super-Jump, which made
  // lookup select that sidebar instead of the actual p. 113 rule. Keep the
  // sidebar text searchable as Aerial; the p. 113 supplement owns Super-Jump.
  const indexedChunks=index.chunks.map((chunk)=>chunk.canonicalTerm==='impetuous'&&chunk.pdfPage===88?{...chunk,canonicalTerm:'climbing plus'}:
    chunk.sourceId==='infinity-rules-n5.3'&&chunk.canonicalTerm==='super-jump'&&chunk.pdfPage===86?{...chunk,canonicalTerm:'aerial'}:chunk)
  const chunks=[...indexedChunks,...rulesSupplements.map((chunk)=>({...chunk,sourceUrl:trustedUrls.get(chunk.sourceId)}))].map((chunk)=>{const source=manifest.sources.find((item)=>item.id===chunk.sourceId);if(!source)throw new Error(`Unknown indexed source: ${chunk.sourceId}`);if(chunk.sourceUrl!==trustedUrls.get(chunk.sourceId))throw new Error(`Untrusted indexed URL: ${chunk.sourceId}`);if(!Number.isInteger(chunk.pdfPage)||chunk.pdfPage<1||chunk.pdfPage>source.pageCount)throw new Error(`Invalid indexed page: ${chunk.sourceId}`);if(chunk.printedPage!==printedPageForSource(source,chunk.pdfPage))throw new Error(`Invalid printed page mapping: ${chunk.sourceId}:${chunk.pdfPage}`);return{...chunk,normalized:normalizeRuleText(`${chunk.section} ${chunk.headings.join(' ')} ${chunk.text}`)}})
  const ruleCatalog=(index.ruleCatalog??[]).map((item)=>{
    const corrected=item.sourceId==='infinity-rules-n5.3'&&item.normalizedName==='cautious movement'&&item.pdfPage===77
      ? {...item,pdfPage:32,printedPage:'32'} : item
    return {...corrected,normalizedName:normalizeRuleText(corrected.normalizedName??corrected.canonicalName),family:normalizeRuleText(corrected.family??corrected.canonicalName)}
  })
  const corpus={revision,contentRevision:sha256(Buffer.concat([manifestRaw,indexRaw,Buffer.from(JSON.stringify(rulesSupplements))])),manifest,chunks,ruleCatalog,indexMetadata:{generatedAt:index.generatedAt,sourceCount:index.sources.length,chunkCount:chunks.length,catalogCount:ruleCatalog.length}}
  if(manifestPath===RULES_MANIFEST_PATH&&indexPath===RULES_INDEX_PATH)cachedCorpus=corpus
  return corpus
}
export function clearRulesCorpusCacheForTests(){cachedCorpus=undefined}

export const RULES_STATUS=Object.freeze({DIRECT:'DIRECT RULE REFERENCE',MULTI:'MULTIPLE RULES APPLY — INTERPRETATION MAY BE REQUIRED',NONE:'NO DEFINITIVE RULE SECTION FOUND'})
function trustedSourceLabel(source){if(source.id==='infinity-rules-n5.3')return `Infinity Rules N${source.version}`;if(source.id==='infinity-faq-n5-v0.1')return `Infinity FAQ v${source.version}`;if(source.id==='its-season-18')return 'ITS Season 18';return `${source.title} ${source.version}`}
function resultFamily(result){const heading=normalizeRuleText(result.section);return officialTerms.find((term)=>heading.includes(term))??heading}
export function resolveRuleQuery(corpus,question){
  const normalized=normalizeRuleText(question).replace(/\bsuper ?jump\b/g,'super-jump'),stripped=stripLookupWrapper(normalized)
  const interaction=Boolean(interactionPatterns.some((pattern)=>pattern.test(stripped)))||/\b(against|interact(?:s|ing)? with|through|see through|versus|vs|and|while|when|with)\b/.test(stripped)
  const aliasHits=[]
  for(const [alias,values] of aliases)if(new RegExp(`(?:^| )${alias.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?:$| )`).test(normalized))aliasHits.push(...values)
  const exactNames=(corpus.ruleCatalog??[]).filter((entry)=>entry.normalizedName===stripped||entry.family===stripped)
  const rawMentioned=(corpus.ruleCatalog??[]).filter((entry)=>entry.normalizedName.length>=4&&new RegExp(`(?:^| )${entry.normalizedName.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?:$| )`).test(normalized))
  const mentioned=rawMentioned.filter((entry)=>!rawMentioned.some((other)=>other.normalizedName!==entry.normalizedName&&other.normalizedName.startsWith(`${entry.normalizedName} `)))
  const requested=[...new Set([...aliasHits,...exactNames.map((entry)=>entry.normalizedName),...mentioned.map((entry)=>entry.normalizedName)])]
  let fuzzy
  if(!requested.length&&!interaction&&stripped.length>=6){const ranked=[...new Map((corpus.ruleCatalog??[]).map((entry)=>[entry.normalizedName,entry])).values()].map((entry)=>({entry,distance:editDistance(stripped,entry.normalizedName)})).sort((a,b)=>a.distance-b.distance||a.entry.normalizedName.length-b.entry.normalizedName.length);if(ranked[0]?.distance<=2&&(!ranked[1]||ranked[1].distance>ranked[0].distance)){fuzzy=ranked[0].entry;requested.push(fuzzy.normalizedName)}}
  const resolved=[]
  for(const name of requested){const matches=(corpus.ruleCatalog??[]).filter((entry)=>entry.normalizedName===name||entry.family===name);const variants=matches.filter((entry)=>entry.normalizedName!==entry.family);resolved.push(...(variants.length?variants:matches))}
  const unique=[...new Map(resolved.map((entry)=>[entry.normalizedName,entry])).values()].sort((a,b)=>a.family.localeCompare(b.family)||a.normalizedName.localeCompare(b.normalizedName,undefined,{numeric:true}))
  const knownLegacy=officialTerms.includes(stripped),families=new Set([...unique.map((entry)=>entry.family),...aliasHits])
  const interactionSpec=interaction?parseInteraction(stripped,unique,corpus.ruleCatalog??[]):null
  return{intent:interactionSpec?'INTERACTION':interaction&&families.size>1?'INTERACTION':unique.length||aliasHits.length||knownLegacy?'DIRECT_LOOKUP':'BROAD_SEARCH',extractedRuleTerm:stripped,aliases:[...new Set(aliasHits)],fuzzyMatch:fuzzy?.canonicalName??null,resolved:unique,interaction:interactionSpec}
}
function parseInteraction(question,resolved,catalog){
  const match=interactionPatterns.map((pattern)=>question.match(pattern)).find(Boolean)
  const names=resolved.map((item)=>item.normalizedName)
  if(!match)return names.length>1?{operator:'interact',concepts:names}:null
  const parts=match.slice(1).map(normalizeRuleText)
  const exact=[...names,...parts.filter((part)=>part.length>=4&&part.includes(' ')),...parts.flatMap((part)=>catalog.filter((item)=>item.normalizedName.length>=4&&new RegExp(`(?:^| )${item.normalizedName.replace(/[.*+?^${}()|[\\]\\\\]/g,'\\\\$&')}(?:$| )`).test(part)).map((item)=>item.normalizedName))]
  const fuzzyParts=parts.filter((part)=>part.length>=4&&!part.includes(' ')&&!exact.some((name)=>part.includes(name))).map((part)=>catalog.map((item)=>({item,distance:editDistance(part,item.normalizedName)})).sort((a,b)=>a.distance-b.distance||a.item.normalizedName.length-b.item.normalizedName.length)[0]).filter((match)=>match&&match.distance<=2).map((match)=>match.item.normalizedName)
  const concepts=[...new Set([...exact,...fuzzyParts])]
  return {operator:interactionPatterns[2].test(question)?'break':match[2]||'interact',concepts}
}
function targetTermsForQuestion(question){const normalized=normalizeRuleText(question),targets=officialTerms.filter((term)=>normalized.includes(term));for(const[phrase,values]of aliases)if(normalized.includes(phrase))targets.push(...values);if(normalized.includes('discover')&&/(camo|camouflaged)/.test(normalized)){const markerAt=targets.indexOf('camouflaged marker');if(markerAt>=0)targets.splice(markerAt,1);targets.push('discover','camouflaged state','order expenditure sequence')}if(normalized.includes('zero pain')&&normalized.includes('repeater'))targets.push('zero pain','repeater','firewall');if(normalized.includes('stealth')&&normalized.includes('aro'))targets.push('stealth','automatic reaction order','zone of control');return[...new Set(targets.map(normalizeRuleText))]}
function displayHeading(item,target){return item.headings.find((heading)=>normalizeRuleText(heading).includes(target))??item.section}
function cropusCandidates(chunks,target,asksIts){return chunks.filter((item)=>(asksIts||item.scope!=='ITS')&&item.normalized.includes(target))}
function compactExcerpt(result,question,max=650){
  const preferred=result.sourceId==='infinity-faq-n5-v0.1'&&/total cover/i.test(question)?'total cover':result.canonicalTerm
  let value=preferred?sliceAtPhrase(result.text,preferred,max+80):relevantExcerpt(result.text,question,max+80)
  if(/^multispectral visor level [123]$/.test(result.canonicalTerm??'')){const next=value.slice(result.canonicalTerm.length).search(/\nMULTISPECTRAL VISOR LEVEL [123]\b/);if(next>=0)value=value.slice(0,result.canonicalTerm.length+next)}
  value=value.replace(/[ \t]+/g,' ').replace(/\n{3,}/g,'\n\n').trim()
  if(value.length>max)value=`${value.slice(0,max-1).replace(/\s+\S*$/,'').trim()}…`
  return value
}
function sliceAtPhrase(text,phrase,max){const pattern=phrase.split(/\s+/).map((part)=>part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('\\s+');const at=text.search(new RegExp(pattern,'i'));return text.slice(Math.max(0,at),Math.max(0,at)+max)}
function chartCell(value){const text=String(value??'').replace(/[\r\n]+/g,' ').replace(/-\s+/g,'-').replace(/\s+/g,' ').trim();return !text||text===',,'||text==='-'||text==='–'||text==='—'?'—':text.replace(/[“”]/g,'—')}
function chartBlockLines(rawText){const lines=String(rawText??'').replace(/\r/g,'').split('\n');const start=lines.findIndex((line)=>/HACKING PROGRAMS CHART/i.test(line));if(start<0)return[];const end=lines.findIndex((line,index)=>index>start&&/^\s*\d{3}\s*$/.test(line));return lines.slice(start+1,end<0?lines.length:end)}
export function parseHackingProgramsChart(rawText){
  let lines=chartBlockLines(rawText).map((line)=>line.replace(/\r$/,'')).filter((line)=>line.trim());if(!lines.length)return[];const header=lines.findIndex((line)=>/^\s*NAME\b/i.test(line));if(header>=0)lines=lines.slice(header+2)
  const starts=[];for(let i=0;i<lines.length;i++){const left=lines[i].slice(0,20).trim(),data=lines[i].slice(20,68),hasData=/\d|,,|\s[-–—]\s/.test(data),next=lines[i+1]??'',nextData=/\d|,,|\s[-–—]\s/.test(next.slice(20,68));if(left&&/^[A-Z][A-Z0-9 ]*$/.test(left)&&(hasData||!starts.length||nextData))starts.push(i)}
  const rows=[];for(let s=0;s<starts.length;s++){const start=starts[s],next=starts[s+1]??lines.length;let block=lines.slice(start,next);const prior=lines[start-1];if(prior&&/^\s{60,}/.test(prior)&&/(SKILL|ARO|NULLIFIES|TARGET|LETHAL|AMMO)/i.test(prior))block=[prior,...block];const cols=[...Array(8)].map(()=>[]);for(const line of block){const parts=[line.slice(0,20),line.slice(20,34),line.slice(34,46),line.slice(46,56),line.slice(56,68),line.slice(68,77),line.slice(77,93),line.slice(93)];parts.forEach((part,index)=>{const value=part.trim();if(value)cols[index].push(value)})}const name=cols[0].join(' ').replace(/\s+/g,' ').trim();const row={name,attackMod:chartCell(cols[1].join(' ')),opponentMod:chartCell(cols[2].join(' ')),ps:chartCell(cols[3].join(' ')),burst:chartCell(cols[4].join(' ')),target:chartCell(cols[5].join(' ')),skillType:chartCell(cols[6].join(' ')),special:chartCell(cols[7].join(' '))};if(name&&/^[A-Z][A-Z0-9 /+-]+$/.test(name)&&[row.attackMod,row.opponentMod,row.ps,row.burst,row.target,row.skillType,row.special].every(Boolean))rows.push(row)}return rows
}
function extractChartRow(result){const row=result.chartRow??parseHackingProgramsChart(result.text).find((item)=>normalizeRuleText(item.name)===normalizeRuleText(result.canonicalTerm));if(!row)return '';return ['NAME | ATTACK MOD | OPPONENT MOD | PS | BURST | TARGET | SKILL TYPE | SPECIAL',`${row.name} | ${row.attackMod} | ${row.opponentMod} | ${row.ps} | ${row.burst} | ${row.target} | ${row.skillType} | ${row.special}`].join('\n').slice(0,650)}
const clauseLabels=new Set(['REQUIREMENTS','EFFECTS','IMPORTANT','REMEMBER','CANCELLATION','ACTIVATION','FAQ','EXAMPLE'])
const ruleTypeLine=/^(AUTOMATIC (?:SKILL|EQUIPMENT)|BASIC SHORT SKILL(?: \/ ARO)?|SHORT SKILL(?: \/ ARO)?|LONG SKILL|SPECIAL SKILL|OBLIGATORY|OPTIONAL(?:, NFB\.?)?|NFB,? OBLIGATORY\.?)$/i
export function segmentRuleClauses(text,{ruleName}={}){
  const clauses=[];let blockType='BODY',current=null,started=false
  const normalizedRule=normalizeRuleText(ruleName),lines=String(text??'').replace(/\r/g,'').split('\n')
  const hasRuleHeading=lines.some((line)=>normalizeRuleText(line.trim())===normalizedRule)
  const flush=()=>{if(current?.text.trim())clauses.push({...current,text:current.text.replace(/\s*\n\s*/g,' ').replace(/\s+([.,;:])/g,'$1').trim()});current=null}
  for(const raw of lines){const line=raw.trim();if(!line){if(current?.blockType==='BODY'||current?.blockType==='FAQ')flush();continue}const normalizedLine=normalizeRuleText(line);if(hasRuleHeading&&!started){if(normalizedLine!==normalizedRule)continue;started=true;continue}if(normalizedLine===normalizedRule){started=true;flush();continue}const label=line.replace(/\s+\d+$/,'').toUpperCase();if(clauseLabels.has(label)){flush();blockType=label;continue}if(ruleTypeLine.test(line))continue
    if(started&&(clauses.length||current)&&/^[A-Z][A-Z0-9 +:/().’-]{2,70}$/.test(line)&&!/^Q:|^A:/i.test(line)){flush();break}
    const startsClause=/^(?:►|»|•|Q:|A:|\d+[.)]\s)/i.test(line)
    if(startsClause)flush()
    if(current)current.text+=` ${line}`;else current={blockType,text:line}
    if(/^(?:Q:|A:)/i.test(line))current.blockType='FAQ'
  }
  flush();return clauses.map((clause,index)=>({...clause,index}))
}
function interactionConcepts(question,targets,resolution){
  const normalized=normalizeRuleText(question),concepts=[...targets,...resolution.aliases,...terms(question)]
  if(/smoke/.test(normalized))concepts.push('smoke ammunition','zero visibility zone','visibility zone')
  if(/see through|line of fire|\blof\b/.test(normalized))concepts.push('draw lof','requires lof','visibility zone')
  if(/mimetism/.test(normalized))concepts.push('mimetism -3','mimetism -6','visibility zones')
  if(/discover/.test(normalized)&&/camouflaged/.test(normalized))concepts.push('discover roll','target marker','first skill','second skill','order expenditure sequence','declare attacks against camouflaged markers')
  if(/repeater/.test(normalized))concepts.push('enemy repeater','hacking area','firewall','comms attack','negative mod','wip attribute')
  if(/stealth/.test(normalized))concepts.push('stealth','aro','zone of control','reactive trooper','short skill')
  if(/sixth sense/.test(normalized))concepts.push('sixth sense','stealth','aro')
  if(/dodge/.test(normalized)&&/(without|no) lof/.test(normalized))concepts.push('without lof','zone of control','dodge roll')
  return[...new Set(concepts.map(normalizeRuleText).filter((value)=>value.length>1))]
}
function clauseScore(clause,concepts,{faq=false,question=''}={}){const normalized=normalizeRuleText(clause.text),query=normalizeRuleText(question);let score={FAQ:faq?30:12,REQUIREMENTS:8,EFFECTS:10,IMPORTANT:8,REMEMBER:7,CANCELLATION:6,ACTIVATION:6,EXAMPLE:-3,BODY:2}[clause.blockType]??0;let matches=0,phrases=0;for(const concept of concepts){if(concept.length>=4&&normalized.includes(concept)){score+=concept.includes(' ')?13:4;matches++;if(concept.includes(' '))phrases++}}if(matches>=2)score+=14;if(phrases>=2)score+=12;if(/smoke/.test(query)&&/see through/.test(query)&&/generates a zero visibility zone/.test(normalized))score+=60;if(/discover/.test(query)&&/(shoot|attack)/.test(query)&&/discover attack maneuver/.test(normalized))score+=70;if(/discover/.test(query)&&/(shoot|attack)/.test(query)&&/does not count as the same marker/.test(normalized))score-=40;if(/coordinated/.test(query)&&/aro/.test(query)&&/each reactive trooper must choose only one/.test(normalized))score+=70;if(/dodge/.test(query)&&/(without|no) lof/.test(query)&&/(outside their lof|without lof)/.test(normalized))score+=70;if(/zero pain/.test(query)&&/repeater/.test(query)&&/-3 wip mod/.test(normalized))score+=70;if(/quick reference|index|contents/i.test(clause.text))score-=30;if(clause.blockType==='EXAMPLE'&&matches>=2)score+=8;return score}
function interactionClauseScore(clause,spec,question){let score=clauseScore(clause,spec.concepts,{faq:clause.sourceId?.includes('faq'),question});const text=normalizeRuleText(clause.text);if(/effects|cancellation|requirements|aro|timing|label/.test(`${clause.blockType} ${text}`))score+=12;if(/(?:if|when|unless|only|normally|cannot|does not|no )/.test(text))score+=18;if(spec.operator==='break'&&/other skill|grant aros? normally|aros? are granted normally/.test(text))score+=50;if(spec.operator==='cancel'&&/cancel|cancellation|break/.test(text))score+=35;return score}
function clauseMetadata(result,clause){return{sourceId:result.sourceId,sourceVersion:result.version,ruleName:result.displayRuleName??result.section,page:result.printedPage,parentSection:result.section,sourceUrl:result.sourceUrl,blockType:clause.blockType,text:clause.text,score:clause.score,index:clause.index}}
export function selectRelevantClauses(result,{question,targets=[],resolution,maxClauses=1,directLookup=false}={}){
  if(result.chartRow)return {excerpt:extractChartRow(result),clauses:[]}
  const clauses=result.clauses?.length?result.clauses:segmentRuleClauses(result.text,{ruleName:result.canonicalTerm??result.displayRuleName})
  if(!clauses.length)return{excerpt:compactExcerpt(result,result.canonicalTerm??question,560),clauses:[]}
  const concepts=interactionConcepts(question,targets,resolution)
  const ranked=clauses.map((clause)=>({...clause,score:clauseScore(clause,concepts,{faq:result.sourceId.includes('faq'),question})})).filter((clause)=>clause.text.length>20).sort((a,b)=>b.score-a.score||a.index-b.index)
  let selected=directLookup?clauses.filter((clause)=>clause.blockType==='EFFECTS'||clause.blockType==='REQUIREMENTS'||clause.blockType==='BODY').filter((clause)=>clause.text.length>20).slice(0,maxClauses).map((clause)=>({...clause,score:clauseScore(clause,concepts,{question})})):ranked.slice(0,maxClauses)
  if(result.sourceId.includes('faq')&&selected.length){const pivot=selected[0].index;let start=pivot;while(start>0&&!clauses[start].text.includes('?'))start--;let end=Math.max(pivot,start);while(end+1<clauses.length&&!/^[A-Z][A-Z ]{2,30}$/.test(clauses[end+1].text)&&!(end>pivot&&clauses[end+1].text.includes('?')))end++;if(/^\p{Ll}/u.test(clauses[start].text)&&clauses[start].text.includes('?')){const answerStart=clauses.slice(start,end+1).find((clause)=>/^(?:If|No\.|Yes\.)\b/.test(clause.text));if(answerStart)start=answerStart.index}selected=clauses.slice(start,end+1).map((clause)=>({...clause,blockType:'FAQ',score:clauseScore(clause,concepts,{faq:true,question})}))}
  for(const clause of [...selected])if(/(?:one of these is true|following requirements):?$/i.test(clause.text)){for(const dependency of clauses.slice(clause.index+1)){if(dependency.blockType!==clause.blockType)break;if(!selected.includes(dependency))selected.push({...dependency,score:clause.score-.1})}}
  for(const clause of [...selected])if(clause.blockType==='EFFECTS'){const requirement=[...clauses].slice(0,clause.index).reverse().find((candidate)=>candidate.blockType==='REQUIREMENTS');if(requirement&&!selected.includes(requirement)&&/\b(?:requires?|must|only|may)\b/i.test(clause.text))selected.push({...requirement,score:clause.score-.1})}
  selected.sort((a,b)=>a.index-b.index)
  if (/name ps b target skill type/.test(String(result.normalized||'').toLowerCase())) return { excerpt: extractChartRow(result), clauses: [] }
  let previousBlock='';const includeHeader=/firewall|repeater|zero pain|comms attack/i.test(question);const header=includeHeader?String(result.text||'').split(/\n\s*(?:REQUIREMENTS|EFFECTS)\b/i)[0].trim():'';const excerpt=[header,selected.map((clause)=>{const label=clause.blockType!=='BODY'&&clause.blockType!==previousBlock?`${clause.blockType}\n`:'';previousBlock=clause.blockType;return`${label}${clause.text}`}).join('\n')].filter(Boolean).join('\n\n').slice(0,650)
  return{excerpt,clauses:selected.map((clause)=>clauseMetadata(result,clause))}
}
export function buildRulesReference(corpus,question,{maxResults=4}={}){
  const clean=String(question??'').trim();if(!clean)throw new Error('A rules question is required.');if(clean.length>1000)throw new Error('Rules question exceeds 1000 characters.')
  const resolution=resolveRuleQuery(corpus,clean);const searched=searchRules(corpus.chunks,clean,{extraAliases:[...resolution.aliases,...resolution.resolved.map((item)=>item.normalizedName)],limit:24});const meaningful=searched.filter((item)=>item.score>=10);const legacyTargets=targetTermsForQuestion(clean).filter((legacy)=>!resolution.resolved.some((item)=>item.family===legacy));const resolvedTargets=resolution.resolved.map((item)=>item.normalizedName).filter((name)=>!legacyTargets.some((legacy)=>legacy.includes(name)||name.includes(legacy)));const unresolvedAliases=resolution.aliases.filter((alias)=>!resolution.resolved.some((item)=>item.normalizedName===alias||item.family===alias)&&!legacyTargets.some((legacy)=>legacy.includes(alias)||alias.includes(legacy)));const targets=[...new Set([...resolvedTargets,...unresolvedAliases,...legacyTargets])]
  const asksIts=/\bits\b|classified|mission|scenario|scoring|specialist troop|objective point/i.test(clean)
  const selected=[]
  for(const target of targets){const indexed=cropusCandidates(corpus.chunks,target,asksIts);const candidates=meaningful.filter((item)=>(asksIts||item.scope!=='ITS')&&item.normalized.includes(target));const item=indexed.find((candidate)=>candidate.canonicalTerm===target)??indexed.find((candidate)=>candidate.canonicalTerm&&(target.includes(candidate.canonicalTerm)||candidate.canonicalTerm.includes(target)))??candidates.find((candidate)=>normalizeRuleText(candidate.headings.join(' ')).includes(target))??candidates[0];const identity=item&&`${item.sourceId}:${item.pdfPage}:${item.canonicalTerm??target}`;const overlapping=selected.some((candidate)=>candidate.sourceId===item?.sourceId&&candidate.pdfPage===item.pdfPage&&candidate.canonicalTerm&&item.canonicalTerm&&(candidate.canonicalTerm.includes(item.canonicalTerm)||item.canonicalTerm.includes(candidate.canonicalTerm)));if(item&&!overlapping&&!selected.some((candidate)=>candidate._identity===identity||candidate.sourceId===item.sourceId&&candidate.pdfPage===item.pdfPage&&candidate.text===item.text))selected.push({...item,_identity:identity,displayRuleName:target.toUpperCase()});if(selected.length>=maxResults)break}
  const faqIntent=/(camouflaged|camo).+total cover|total cover.+(camouflaged|camo)|deployable.+(occupied|silhouette contact)|special die.+coordinated|stealth.+several troopers|several troopers.+stealth/i.test(clean)
  const faqTerm=/total cover/i.test(clean)?'total cover':/direct template/i.test(clean)?'direct template weapon':/place deployable|deployable.+(occupied|silhouette)/i.test(clean)?'place deployable':/stealth/i.test(clean)?'stealth':/special die|coordinated/i.test(clean)?'coordinated orders':null
  const faq=faqIntent?(corpus.chunks.find((item)=>item.sourceId==='infinity-faq-n5-v0.1'&&item.canonicalTerm===faqTerm)??meaningful.find((item)=>item.sourceId==='infinity-faq-n5-v0.1'&&targets.some((target)=>item.normalized.includes(target)))):null
  if(faq&&!selected.some((item)=>item.sourceId===faq.sourceId&&item.pdfPage===faq.pdfPage))selected.unshift({...faq,displayRuleName:'FAQ CLARIFICATION'})
  if(!selected.length&&targets.length){const item=meaningful.find((candidate)=>asksIts||candidate.scope!=='ITS');if(item)selected.push(item)}
  const metadataTerms=[...new Set([...resolution.resolved.map((item)=>item.normalizedName),...targets])]
  for(const term of metadataTerms){const chart=corpus.chunks.find((chunk)=>chunk.chartRows?.some((row)=>normalizeRuleText(row.name)===term));if(chart&&!selected.some((item)=>item.sourceId===chart.sourceId&&item.pdfPage===chart.pdfPage)){const chartRow=chart.chartRows.find((row)=>normalizeRuleText(row.name)===term);selected.push({...chart,canonicalTerm:term,chartRow,displayRuleName:`${term.toUpperCase()} — PROGRAM CHART`})}}
  selected.length=Math.min(selected.length,maxResults)
  const interactionConnector=/\b(and|through|while|when|with|without|against|same|see through|affects?|interacts?|versus|vs\.?|in a|in an)\b/i.test(clean),direct=(resolution.intent==='DIRECT_LOOKUP'&&!interactionConnector)||(selected.length===1&&targets.length===1&&!interactionConnector)
  let interactionEvidence=[]
  let interactionActive=false
  if(resolution.intent==='INTERACTION'&&resolution.interaction){
    const pool=[]
    for(const chunk of corpus.chunks){if(!asksIts&&chunk.scope==='ITS')continue;const clauses=chunk.clauses?.length?chunk.clauses:segmentRuleClauses(chunk.text,{ruleName:chunk.canonicalTerm??chunk.section});for(const clause of clauses){const faqAnswer=chunk.sourceId?.includes('faq')&&/^\s*(?:no|yes)\.?\s*$/i.test(clause.text)&&resolution.interaction.concepts.filter((concept)=>normalizeRuleText(chunk.text).includes(concept)).length>=2;pool.push({...clause,text:faqAnswer?chunk.text.slice(Math.max(0,normalizeRuleText(chunk.text).indexOf(resolution.interaction.concepts[0])-80),Math.min(chunk.text.length,normalizeRuleText(chunk.text).indexOf(resolution.interaction.concepts[0])+520)):clause.text,faqContext:faqAnswer,sourceId:chunk.sourceId,sourceVersion:chunk.version,sourceUrl:chunk.sourceUrl,pdfPage:chunk.pdfPage,printedPage:chunk.printedPage,parentSection:chunk.section,canonicalTerm:chunk.canonicalTerm})}}
    interactionEvidence=pool.filter((clause)=>{const text=normalizeRuleText(`${clause.canonicalTerm||''} ${clause.text}`);const named=resolution.interaction.concepts.includes(normalizeRuleText(clause.canonicalTerm||''));const explicit=/aros? are granted normally|other skill|cancellation|cancelled|canceled|does not|cannot|only grant/.test(text);const both=resolution.interaction.concepts.every((concept)=>text.includes(concept));return named||explicit&&both}).map((clause)=>({...clause,score:interactionClauseScore(clause,resolution.interaction,clean)})).filter((clause)=>clause.score>12).sort((a,b)=>b.score-a.score||a.pdfPage-b.pdfPage).slice(0,6)
    interactionActive=resolution.interaction.concepts.length===2&&((interactionEvidence[0]?.score??0)>=60||(resolution.interaction.operator==='cancel'&&interactionEvidence.some((item)=>item.sourceId?.includes('faq'))))
    if(!interactionActive){interactionEvidence=[]}
    if(interactionActive)selected.length=0
    if(!interactionActive)interactionEvidence=[]
    const evidenceKeys=new Set(interactionEvidence.map((item)=>`${item.sourceId}:${item.pdfPage}`))
    for(const item of interactionEvidence){if(selected.some((candidate)=>candidate.sourceId===item.sourceId&&candidate.pdfPage===item.pdfPage&&candidate.canonicalTerm===item.canonicalTerm))continue;const chunk=corpus.chunks.find((candidate)=>candidate.sourceId===item.sourceId&&candidate.pdfPage===item.pdfPage&&candidate.canonicalTerm===item.canonicalTerm)||corpus.chunks.find((candidate)=>candidate.sourceId===item.sourceId&&candidate.pdfPage===item.pdfPage);if(chunk)selected.push({...chunk,displayRuleName:chunk.canonicalTerm?.toUpperCase()??chunk.section,_interactionEvidence:item})}
    selected.sort((a,b)=>{const ae=a._interactionEvidence?.score??0,be=b._interactionEvidence?.score??0;return be-ae||a.pdfPage-b.pdfPage})
    selected.length=Math.min(selected.length,maxResults)
  }
  const conclusion=resolution.intent==='INTERACTION'?inferInteractionConclusion(clean,resolution.interaction,interactionEvidence):null
  const status=!selected.length?RULES_STATUS.NONE:resolution.intent==='INTERACTION'?RULES_STATUS.MULTI:direct?RULES_STATUS.DIRECT:selected.length>1?RULES_STATUS.MULTI:RULES_STATUS.DIRECT
  const noExplicitFaq=status===RULES_STATUS.MULTI&&!selected.some((item)=>item.sourceId==='infinity-faq-n5-v0.1')
  const rules=selected.map((item)=>{const concise=item._interactionEvidence?{excerpt:`${item._interactionEvidence.blockType!=='BODY'?`${item._interactionEvidence.blockType}\n`:''}${item._interactionEvidence.text}`,clauses:[clauseMetadata(item,item._interactionEvidence)]}:selectRelevantClauses(item,{question:clean,targets,resolution,maxClauses:interactionConnector?1:4,directLookup:!interactionConnector});return{ruleName:item.displayRuleName??item.section,sourceLabel:trustedSourceLabel(corpus.manifest.sources.find((source)=>source.id===item.sourceId)),sourceId:item.sourceId,scope:item.scope,pageLabel:item.printedPage?`p. ${item.printedPage}`:`PDF page ${item.pdfPage}`,pdfPage:item.pdfPage,printedPage:item.printedPage,excerpt:concise.excerpt,selectedClauses:concise.clauses,structuredBlockTypes:item.structuredBlockTypes??[],url:corpus.manifest.sources.find((source)=>source.id===item.sourceId).officialUrl}})
  return {question:clean,status,noExplicitFaq,conclusion,resolution:{intent:resolution.intent,extractedRuleTerm:resolution.extractedRuleTerm,aliases:resolution.aliases,fuzzyMatch:resolution.fuzzyMatch,candidates:resolution.resolved.map((item)=>item.canonicalName),interaction:resolution.interaction},versions:corpus.manifest.sources.map((source)=>({id:source.id,label:trustedSourceLabel(source),version:source.version})),rules}
}
function specConceptMatch(text,concepts){return concepts.some((concept)=>text.includes(concept))}
function inferInteractionConclusion(question,spec,evidence){
  if(!spec||spec.concepts.length<2)return{label:'NOT EXPLICITLY RESOLVED',explanation:'Two distinct rule concepts were not identified, so no interaction conclusion is supported.'}
  const text=evidence.map((item)=>normalizeRuleText(item.text)).join(' ')
  if(!evidence.length)return{label:'NOT EXPLICITLY RESOLVED',explanation:'The activated corpus does not contain a controlling interaction clause for both concepts.'}
  if(spec.operator==='break'&&/(?:if|when) any other skill is declared/.test(text)&&/aros? are granted normally|grant aros? normally/.test(text))return{label:'YES',explanation:'Stealth states that when any other Skill is declared, AROs are granted normally; Dodge is a Skill.'}
  const directNegative=evidence.some((item)=>{const clause=normalizeRuleText(item.text);const matched=spec.concepts.filter((concept)=>clause.includes(concept)).length;return (matched>=2||item.faqContext)&&/\b(?:cannot|does not|no)\b/.test(clause)})
  if(directNegative&&spec.operator!=='break')return{label:'NO',explanation:'The selected controlling clause expressly prevents the interaction.'}
  if(/\b(?:if|unless|only|provided that|when)\b/.test(text))return{label:'CONDITIONAL',explanation:'The selected controlling clause makes the interaction depend on an explicit condition.'}
  return{label:'NOT EXPLICITLY RESOLVED',explanation:'The activated corpus contains related rules but no unambiguous controlling interaction clause.'}
}


