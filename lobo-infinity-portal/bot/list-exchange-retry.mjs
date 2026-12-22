// Released-list DM retries are bounded and persisted. The private status
// command is always available even after automated delivery stops.
export const DELIVERY_BATCH_LIMIT = 12
export const DELIVERY_ATTEMPT_LIMIT = 8
const MINUTE = 60000
const DAY = 24*60*MINUTE
const delays = [5*MINUTE,30*MINUTE,2*60*MINUTE,6*60*MINUTE,12*60*MINUTE,DAY,DAY,DAY]
export function deliveryBackoff(attempt) { return delays[Math.max(0,Math.min(delays.length-1,attempt-1))] }
export function deliveryDue(receipt, now) {
  return !receipt?.messageId&&!receipt?.stopped&&Number(receipt?.attempts||0)<DELIVERY_ATTEMPT_LIMIT&&Number(receipt?.nextAttemptAt||0)<=now
}
// Only fixed categories enter logs or UI; never include Discord's raw error,
// account ID, game code, request body, message text or Army code.
export function classifyExchangeDeliveryError(error) {
  const code=String(error?.code??error?.rawError?.code??'')
  const status=Number(error?.status??error?.statusCode??0)
  if(['10013','10007','ACCOUNT_UNAVAILABLE'].includes(code))return {category:'account-unavailable',permanent:true}
  // DM privacy settings and access permissions may be changed by the player;
  // give them a long cooldown rather than retry every minute.
  if(['50007','50013','50001'].includes(code))return {category:'dm-access-blocked',cooldown:DAY}
  if(code==='40003'||status===429) {
    const seconds=Number(error?.rawError?.retry_after??error?.retry_after)
    const millis=Number(error?.retryAfter)
    const retry=Number.isFinite(seconds)&&seconds>0?seconds*1000:Number.isFinite(millis)&&millis>0?millis:5*MINUTE
    return {category:'rate-limit',cooldown:Math.max(5*MINUTE,Math.min(DAY,retry))}
  }
  return {category:'delivery-unconfirmed'}
}
