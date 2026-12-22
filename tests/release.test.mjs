import { expect, test } from 'bun:test'
import { checkContract, contracts, publishedFiles } from '../tools/check-contracts.mjs'
import { releaseAssets, releaseNotes } from '../tools/prepare-release.mjs'

const local = path => Bun.file(new URL('../' + path, import.meta.url)).bytes()

test('each published contract must match the corresponding local file byte for byte', async () => {
  const sources = {
    'identity/openapi.json': 'https://id.veyns.io/openapi-partner-v1.json',
    'direct-palm/openapi.json': 'https://veyns.io/developers/direct-palm/openapi.json'
  }
  expect(contracts.map(contract => contract.path)).toEqual(Object.keys(sources))
  for (const contract of contracts) {
    const bytes = await local(contract.path)
    const digest = await checkContract(contract, async (url, options) => {
      expect(url).toBe(sources[contract.path])
      expect(options.redirect).toBe('error')
      expect(options.signal).toBeInstanceOf(AbortSignal)
      return new Response(bytes)
    })
    expect(digest).toBe(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)).toHex())
    const changed = async () => new Response(new Blob([bytes, '\n']))
    await expect(checkContract(contract, changed)).rejects.toThrow('differs from')
  }
})

test('contract checks fail on unavailable origins and partial responses', async () => {
  const [contract] = contracts
  for (const status of [206, 302, 404, 503]) {
    const request = async () => new Response(null, { status })
    await expect(checkContract(contract, request)).rejects.toThrow(`HTTP ${status}`)
  }
  const offline = async () => { throw new Error('Connection failed') }
  await expect(checkContract(contract, offline)).rejects.toThrow('Connection failed')
})

test('a release uses the exact version heading and excludes earlier notes', () => {
  const log = '# Change log\n\n## 1.2.30\n\nFuture\n\n## 1.2.3\n\n### Guide\n\nExample\n\n## 1.2.2\n\nEarlier'
  expect(releaseNotes('v1.2.3', log)).toBe('### Guide\n\nExample\n')
  for (const tag of ['1.2.3', 'v01.2.3', 'v1.2.3-rc', 'v1.2.3.4', 'v1.2.4']) {
    expect(() => releaseNotes(tag, log)).toThrow()
  }
  expect(() => releaseNotes('v1.2.3', log + '\n## 1.2.3\nDuplicated')).toThrow('exactly one')
  expect(() => releaseNotes('v1.2.3', '## 1.2.3\n\n## 1.2.2\nEarlier')).toThrow('Missing')
})

test('the two API downloads have distinct names and verifiable checksums', async () => {
  const files = await releaseAssets()
  expect(Object.keys(files).sort()).toEqual(['SHA256SUMS', 'direct-palm-openapi.json', 'veyns-id-openapi.json'])
  const sums = []
  for (const [name, path] of [
    ['veyns-id-openapi.json', 'identity/openapi.json'],
    ['direct-palm-openapi.json', 'direct-palm/openapi.json']
  ]) {
    const bytes = await local(path)
    expect(files[name]).toEqual(bytes)
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)).toHex()
    sums.push(`${digest}  ${name}\n`)
  }
  expect(files.SHA256SUMS).toBe(sums.join(''))
})

test('the reference mirror and public button stylesheet match their sources', async () => {
  const copies = publishedFiles.slice(contracts.length)
  expect(copies).toEqual([
    { path: 'direct-palm/openapi.json', url: 'https://id.veyns.io/direct-palm-openapi.json' },
    { path: 'identity/web-signin/veyns-buttons.css', url: 'https://id.veyns.io/veyns-buttons.css' }
  ])
  for (const copy of copies) {
    const bytes = await local(copy.path)
    await checkContract(copy, async () => new Response(bytes))
    await expect(checkContract(copy, async () => new Response('changed'))).rejects.toThrow('differs from')
  }
})
