// Página demo para os prints do README (npm run screenshots): o site fictício pxa.com, em inglês como a interface
// padrão do PxA. Componentes React sem JSX.
import React from 'react'
import { createRoot } from 'react-dom/client'

const h = React.createElement
const FEATURES = [
  { titulo: 'Annotate the page', texto: 'Click the element and write the fix. The screenshot comes along.', icone: '✎', accent: '#ff3e7f', tint: '#fff0f5' },
  { titulo: 'Send it to Claude', texto: 'One click and the request lands in your Claude Code session.', icone: '➤', accent: '#7c5cff', tint: '#f2eeff' },
  { titulo: 'Pick a variant', texto: 'See up to 4 versions live before it hits the code.', icone: '✦', accent: '#2fc59a', tint: '#e8faf4' },
]

function TopBar() {
  return h('header', { className: 'topbar' },
    h('div', { className: 'logo' }, h('i'), h('b', null, 'pxa', h('span', null, '.com'))),
    h('nav', { className: 'nav' }, h('span', null, 'Features'), h('span', null, 'Pricing'), h('span', null, 'Docs'), h('span', null, 'Changelog')),
    h('button', { className: 'login' }, 'Sign in'))
}
function StatCard({ valor, label, accent }) {
  return h('div', { className: 'stat', style: { '--accent': accent } }, h('b', null, valor), h('small', null, label))
}
function FeatureCard({ titulo, texto, icone, accent, tint }) {
  return h('article', { className: 'feature-card', 'data-testid': 'feature-card', style: { '--accent': accent, '--tint': tint } },
    h('div', { className: 'icon' }, icone),
    h('h3', null, titulo),
    h('p', null, texto),
    h('div', { className: 'card-footer' }, h('button', null, 'See example'), h('button', null, 'Docs')))
}
function HomePage() {
  return h('main', null,
    h('div', { className: 'page-header' },
      h('div', null,
        h('div', { className: 'eyebrow' }, h('b'), 'New: Claude MCP mode'),
        h('h1', null, 'Visual feedback straight to ', h('em', null, 'Claude Code')),
        h('p', { className: 'lead' }, 'Point, annotate, send. Every fix carries the screen, the component and the screenshot.')),
      h('button', { className: 'btn' }, 'Install free')),
    h('section', { className: 'stats' },
      h(StatCard, { valor: '12.4k', label: 'annotations sent', accent: '#ff3e7f' }),
      h(StatCard, { valor: '38 s', label: 'from click to code', accent: '#7c5cff' }),
      h(StatCard, { valor: '4.9 ★', label: 'dev rating', accent: '#ffb020' })),
    h('section', { className: 'cards' }, FEATURES.map((f) => h(FeatureCard, { key: f.titulo, ...f }))))
}
function App() {
  return h(React.Fragment, null, h(TopBar), h(HomePage))
}

createRoot(document.getElementById('root')).render(h(App))
