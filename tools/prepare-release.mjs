import { contracts, sha256 } from './check-contracts.mjs'

export function releaseNotes(tag, changelog) {
  if (!/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag)) {
    throw new Error('Expected a release tag such as v1.0.0.')
  }
  const sections = changelog.split(/^##[ \t]+/m).slice(1)
  const matches = sections.filter(section => section.split('\n', 1)[0].trim() === tag.slice(1))
  if (matches.length !== 1) throw new Error(`Expected exactly one CHANGELOG.md entry for ${tag}.`)
  const notes = matches[0].split('\n').slice(1).join('\n').trim()
  if (!notes) throw new Error(`Missing release notes for ${tag}.`)
  return notes + '\n'
}

export async function releaseAssets() {
  const files = {}
  const sums = []
  for (const { path, asset } of contracts) {
    const bytes = await Bun.file(new URL('../' + path, import.meta.url)).bytes()
    files[asset] = bytes
    sums.push(`${sha256(bytes)}  ${asset}\n`)
  }
  files.SHA256SUMS = sums.join('')
  return files
}

if (import.meta.main) {
  const [tag, directory] = Bun.argv.slice(2)
  if (!tag || !directory) throw new Error('Usage: bun tools/prepare-release.mjs TAG DIRECTORY')
  const notes = releaseNotes(tag, await Bun.file(new URL('../CHANGELOG.md', import.meta.url)).text())
  await Bun.write(`${directory}/notes.md`, notes)
  for (const [name, data] of Object.entries(await releaseAssets())) {
    await Bun.write(`${directory}/${name}`, data)
  }
}
