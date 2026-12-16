const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')

const root = path.join(__dirname, '..')
const json = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))
const manifests = ['.antigravity-plugin', '.cursor-plugin', '.grok-plugin'].map(directory => json(`${directory}/plugin.json`))

test('every marketplace manifest describes the same plugin release', () => {
  for (const manifest of manifests) {
    for (const field of ['name', 'version', 'description', 'homepage', 'repository', 'license', 'keywords']) {
      assert.deepEqual(manifest[field], manifests[0][field], field)
    }
    if (manifest.logo) assert.ok(fs.existsSync(path.join(root, manifest.logo)))
  }
})

test('every app connects to the hosted server and asks for sign-in', () => {
  for (const file of ['mcp.json', 'mcp_config.json', '.mcp.json']) {
    const { mcpServers } = json(file)
    assert.deepEqual(Object.keys(mcpServers), ['wappalyzer'])
    assert.equal(mcpServers.wappalyzer.url, 'https://workspace.wappalyzer.com/api/mcp')
    assert.deepEqual(mcpServers.wappalyzer.headers, { 'X-Wappalyzer-Require-OAuth': '1' })
  }
})

test('each skill is named after its directory', () => {
  for (const name of fs.readdirSync(path.join(root, 'skills'))) {
    const skill = fs.readFileSync(path.join(root, 'skills', name, 'SKILL.md'), 'utf8')
    assert.match(skill, new RegExp(`^---\\nname: ${name}\\n`))
  }
})
