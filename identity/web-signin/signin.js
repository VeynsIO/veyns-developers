const login = document.getElementById('sign-in')
const logout = document.getElementById('sign-out')
const message = document.getElementById('status')
const account = document.getElementById('account')
let options, attempt

async function api(path, body) {
  const response = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000)
  })
  if (!response.ok) throw new Error('Request failed.')
  return response.json()
}

function display(session) {
  login.hidden = true
  logout.hidden = false
  message.textContent = 'Signed in with a passkey.'
  document.getElementById('issuer').textContent = session.issuer
  document.getElementById('method').textContent = session.method
  document.getElementById('reference').textContent = session.account
  account.hidden = false
}

async function finish(result) {
  const { session } = await api('/session/veyns', { id_token: result.tokens.id_token })
  display(session)
}

async function prepare(notice = '', resume = false) {
  login.disabled = true
  attempt = null
  try {
    const { session, clientId, issuerBase, redirectUri } = await api('/session/veyns')
    options = { clientId, issuerBase, redirectUri }
    // Resume a blocked popup's return before replacing its browser-bound challenge.
    if (resume && window.veyns) {
      try {
        const returned = await veyns.resumeSignin(options)
        if (returned) return await finish(returned)
      } catch (error) {
        return await prepare(retryNotice(error))
      }
    }
    if (session) return display(session)
    if (!window.veyns) {
      message.textContent = 'The sign-in service could not load. Check your connection and reload.'
      login.textContent = 'Reload'
      return
    }
    const { nonce } = await api('/session/veyns/challenge', {})
    attempt = { nonce, prepared: Date.now() }
    login.textContent = 'Sign in with Veyns'
    message.textContent = notice || 'Use your passkey. No scanner is needed.'
  } catch {
    message.textContent = 'Could not prepare sign-in. Check your connection and try again.'
    login.textContent = 'Try again'
  } finally {
    login.disabled = false
  }
}

function retryNotice(error) {
  if (error.code === 'cancelled') return 'Sign-in cancelled. You can try again.'
  if (error.code === 'expired') return 'Sign-in expired. Please try again.'
  return 'Sign-in could not be completed. Check the registered origin and callback, then try again.'
}

login.addEventListener('click', async () => {
  if (!window.veyns) return location.reload()
  if (!attempt) return prepare('', true)
  if (Date.now() - attempt.prepared > 240000) return prepare('Sign-in refreshed. Please select Sign in again.')
  login.disabled = true
  message.textContent = 'Waiting for sign-in…'
  try {
    // Call the SDK in the click handler before awaiting any network operation.
    await finish(await veyns.signin({ ...options, method: 'browser', nonce: attempt.nonce }))
  } catch (error) {
    await prepare(retryNotice(error))
  }
})

logout.addEventListener('click', async () => {
  logout.disabled = true
  try {
    await api('/session/logout', {})
    location.replace('/')
  } catch {
    message.textContent = 'Sign-out could not be confirmed. Try again.'
    logout.disabled = false
  }
})

prepare('', true)
