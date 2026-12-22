export const contracts = [
  {
    path: 'identity/openapi.json',
    url: 'https://id.veyns.io/openapi-partner-v1.json',
    asset: 'veyns-id-openapi.json'
  },
  {
    path: 'direct-palm/openapi.json',
    url: 'https://veyns.io/developers/direct-palm/openapi.json',
    asset: 'direct-palm-openapi.json'
  }
]

export const publishedFiles = [
  ...contracts,
  { path: 'direct-palm/openapi.json', url: 'https://id.veyns.io/direct-palm-openapi.json' },
  { path: 'identity/web-signin/veyns-buttons.css', url: 'https://id.veyns.io/veyns-buttons.css' }
]

export const sha256 = bytes => new Bun.CryptoHasher('sha256').update(bytes).digest('hex')

export async function checkContract({ path, url }, request = fetch) {
  const local = await Bun.file(new URL('../' + path, import.meta.url)).bytes()
  const response = await request(url, {
    headers: { 'Cache-Control': 'no-cache' },
    redirect: 'error',
    signal: AbortSignal.timeout(20000)
  })
  if (response.status !== 200) throw new Error(`${url} returned HTTP ${response.status}`)

  const expected = sha256(local)
  const published = sha256(await response.bytes())
  if (published !== expected) {
    throw new Error(`${path} differs from ${url}\nRepository SHA-256 ${expected}\nPublished SHA-256 ${published}`)
  }
  return expected
}

if (import.meta.main) {
  const results = await Promise.allSettled(publishedFiles.map(contract => checkContract(contract)))
  let failures = 0
  for (const [index, result] of results.entries()) {
    if (result.status === 'fulfilled') {
      console.log(publishedFiles[index].url, result.value)
    } else {
      console.error(publishedFiles[index].url, result.reason.message)
      failures++
    }
  }
  if (failures) throw new Error('Published developer file check failed.')
}
