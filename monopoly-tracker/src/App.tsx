import { lazy, Suspense } from 'react'
import { Analytics, type BeforeSendEvent } from '@vercel/analytics/react'
import MonopolyCashTracker from './MonopolyCashTracker'
import { readJoinHash } from './net/messages.ts'

const PhonePlayer = lazy(() => import('./phone/PhonePlayer'))

// A scanned code opens the phone view. Everything else is the banker's.
const PHONE_HASH = '#phone'
const code = readJoinHash(window.location.hash)
const isPhone = code !== null || window.location.hash === PHONE_HASH

// The code stays in this page's memory only. Taking it out of the address keeps it out of the
// phone's history, so a reload asks for a new scan.
if (code) window.history.replaceState(null, '', PHONE_HASH)

// Black to the edges, including behind the browser's own bars.
if (isPhone) document.documentElement.classList.add('phone')

// Scanning a newer code in the same tab only changes the part after the #, which doesn't load the page again.
window.addEventListener('hashchange', () => readJoinHash(window.location.hash) && window.location.reload())

// Counts a visit without the rest of the address, which is where codes go.
const siteOnly = ({ type, url }: BeforeSendEvent) => ({ type, url: new URL(url).origin + '/' })

function App() {
  // No analytics on phones.
  if (isPhone) return <Suspense><PhonePlayer code={code} /></Suspense>
  return (
    <>
      <MonopolyCashTracker />
      <Analytics beforeSend={siteOnly} />
    </>
  )
}

export default App
