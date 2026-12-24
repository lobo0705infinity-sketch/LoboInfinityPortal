import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
const read=p=>readFileSync(p,'utf8')
const app=read('src/App.tsx'),entry=read('src/main.tsx'),nav=read('src/public/PortalStart.tsx')
assert(app.includes('<UserActivityTracker />')&&app.includes('<SpeedInsights />'),'Restore normal production tracking and metrics')
assert(entry.includes('initializePerformanceMonitoring()')&&entry.includes('initializeVisitorCounts()'),'Restore normal startup')
assert(!existsSync('src/services/navigationReview.ts'),'Test account and write blocker must never ship')
assert(![app,entry,nav].some(s=>/installNavigationReview|TEST PORTAL|use sample data only|Sample preview player/.test(s)),'No preview-only labels or adapters')
assert(nav.includes('<GlobalSearch')&&nav.includes('<NotificationCenter')&&nav.includes('<ProfileMenu'),'Retain existing utilities and Commissioner account access')
const reporting=read('src/pages/SubmitResult.tsx')
assert(reporting.includes('Report IGL game')&&reporting.includes('sphere.corvusbelli.com/tournament/61fd4ac6-654d-45d5-b66d-2a1d6655df21'),'IGL report link is official CorvuSphere')
assert(reporting.includes('optional LLH Game Code')&&reporting.includes('Army Codes'),'League retains optional code and direct list reporting')
console.log('PASS: production navigation retains live startup, tracking, existing search/alerts/account, and separate League/IGL reporting; no test adapter')
