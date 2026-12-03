// PLAT-01: os builds de produção declaram só activeTab + scripting + storage (Q-01, só para o Perfil) + alarms (VIVO-01, manter a Ponte viva), em MV3, sem host permissions nem content scripts estáticos.
import { readFileSync, existsSync } from 'node:fs'

const targets = ['.output/chrome-mv3/manifest.json', '.output/firefox-mv3/manifest.json']
const errors = []
for (const file of targets) {
  if (!existsSync(file)) { errors.push(`${file}: não encontrado (rode npm run build && npm run build:firefox)`); continue }
  const m = JSON.parse(readFileSync(file, 'utf8'))
  if (m.manifest_version !== 3) errors.push(`${file}: manifest_version ${m.manifest_version} (esperado 3)`)
  const perms = JSON.stringify([...(m.permissions ?? [])].sort())
  if (perms !== JSON.stringify(['activeTab', 'alarms', 'scripting', 'storage'])) errors.push(`${file}: permissions ${perms}`)
  if (m.host_permissions?.length) errors.push(`${file}: host_permissions ${JSON.stringify(m.host_permissions)}`)
  const csp = m.content_security_policy?.extension_pages
  if (typeof csp !== 'string' || !csp.includes("script-src 'self'")) errors.push(`${file}: CSP de extension_pages ausente ou sem script-src 'self' (${csp})`)
  else if (csp.includes('upgrade-insecure-requests')) errors.push(`${file}: CSP com upgrade-insecure-requests (quebra ws://127.0.0.1)`)
  if (file.includes('chrome') && Number(m.minimum_chrome_version) < 116) errors.push(`${file}: minimum_chrome_version ${m.minimum_chrome_version} (esperado >= 116)`)
  // CONF-01: Configurações numa aba própria.
  const opts = m.options_ui
  if (!opts?.page || !existsSync(`${file.replace(/manifest\.json$/, '')}${opts.page}`)) errors.push(`${file}: options_ui sem página (${JSON.stringify(opts)})`)
  else if (opts.open_in_tab !== true) errors.push(`${file}: options_ui sem open_in_tab: true`)
  if (m.content_scripts?.length) errors.push(`${file}: content_scripts estáticos presentes`)
}
if (errors.length) { console.error(errors.join('\n')); process.exit(1) }
console.log('manifests ok: MV3, permissions [activeTab, alarms, scripting, storage], sem host_permissions/content_scripts, CSP sem upgrade-insecure-requests, Chrome >= 116, options_ui em aba')
