import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'

type Account = { ready: boolean; signedIn?: boolean; player?: string; expires?: number }
const endpoint = '/api/aurora-signup?action='

export default function DiscordAccount({redirect=false}:{redirect?:boolean}) {
  const [account, setAccount] = useState<Account>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => {
    let timer: number | undefined
    let revision = 0
    async function refresh() {
      const current = ++revision
      window.clearTimeout(timer)
      try {
        const response = await fetch(endpoint + 'profile', {cache:'no-store'})
        if (current !== revision) return
        if (response.status === 404) return
        if (!response.ok) throw Error()
        const data: Account = await response.json()
        if (current !== revision) return
        setAccount(data)
        if (data.expires) timer = window.setTimeout(() => setAccount({ready:true}), Math.max(0, data.expires - Date.now()))
      } catch {
        if (current === revision) setAccount(undefined)
      }
    }
    const result = new URLSearchParams(location.search).get('signup')
    if (result && result !== 'verified') setMessage('Sign-in did not finish. Please try again.')
    void refresh()
    window.addEventListener('pageshow', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      revision++
      window.clearTimeout(timer)
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  if (!account?.ready) return redirect ? <p>Sign-in unavailable or still connecting. <Link to="/">Return home</Link></p> : null
  if (redirect && account.signedIn && account.player) return <Navigate replace to={'/players/' + encodeURIComponent(account.player)} />
  async function change(signOut: boolean) {
    setBusy(true)
    setMessage('')
    try {
      const response = await fetch(endpoint + (signOut ? 'signout' : 'signin'), {
        method:'POST', headers:{'Content-Type':'application/json'}, body:'{}', cache:'no-store'
      })
      if (!response.ok) throw Error()
      if (signOut) { window.location.replace('/'); return }
      const url = new URL((await response.json()).authorizeUrl)
      if (url.origin !== 'https://discord.com' || url.pathname !== '/oauth2/authorize') throw Error()
      window.location.assign(url.href)
    } catch {
      setMessage(signOut ? 'Sign-out failed. Please retry.' : 'Discord is unavailable. Please retry.')
      setBusy(false)
    }
  }
  return <div className="lp-account">
    {account.signedIn && (account.player
      ? <Link to="/profile">My Profile · {account.player}</Link>
      : <span>Discord verified. Ask Lobo to confirm your Portal profile.</span>)}
    <button type="button" disabled={busy} onClick={() => void change(!!account.signedIn)}>
      {busy ? 'Please wait…' : account.signedIn ? 'Sign out' : 'Sign in with Discord'}
    </button>
    {message && <span role="status">{message}</span>}
  </div>
}
