// Página demo para os prints do README (npm run screenshots): o site fictício pxa.com. Componentes React sem JSX.
import React from 'react'
import { createRoot } from 'react-dom/client'

const h = React.createElement
const FEATURES = [
  { titulo: 'Anote na página', texto: 'Clique no elemento e escreva o ajuste. O print vai junto.', icone: '✎', accent: '#ff3e7f', tint: '#fff0f5' },
  { titulo: 'Mande pro Claude', texto: 'Um clique e o pedido chega na sessão do Claude Code.', icone: '➤', accent: '#7c5cff', tint: '#f2eeff' },
  { titulo: 'Escolha a variante', texto: 'Veja até 4 versões ao vivo antes de ir pro código.', icone: '✦', accent: '#2fc59a', tint: '#e8faf4' },
]

function TopBar() {
  return h('header', { className: 'topbar' },
    h('div', { className: 'logo' }, h('i'), h('b', null, 'pxa', h('span', null, '.com'))),
    h('nav', { className: 'nav' }, h('span', null, 'Recursos'), h('span', null, 'Preços'), h('span', null, 'Docs'), h('span', null, 'Changelog')),
    h('button', { className: 'login' }, 'Entrar'))
}
function StatCard({ valor, label, accent }) {
  return h('div', { className: 'stat', style: { '--accent': accent } }, h('b', null, valor), h('small', null, label))
}
function FeatureCard({ titulo, texto, icone, accent, tint }) {
  return h('article', { className: 'feature-card', 'data-testid': 'feature-card', style: { '--accent': accent, '--tint': tint } },
    h('div', { className: 'icon' }, icone),
    h('h3', null, titulo),
    h('p', null, texto),
    h('div', { className: 'card-footer' }, h('button', null, 'Ver exemplo'), h('button', null, 'Docs')))
}
function HomePage() {
  return h('main', null,
    h('div', { className: 'page-header' },
      h('div', null,
        h('div', { className: 'eyebrow' }, h('b'), 'Novo: modo Claude MCP'),
        h('h1', null, 'Feedback visual direto pro ', h('em', null, 'Claude Code')),
        h('p', { className: 'lead' }, 'Aponte, anote e mande. Cada ajuste leva a tela, o componente e o print.')),
      h('button', { className: 'btn' }, 'Instalar grátis')),
    h('section', { className: 'stats' },
      h(StatCard, { valor: '12,4 mil', label: 'anotações enviadas', accent: '#ff3e7f' }),
      h(StatCard, { valor: '38 s', label: 'do clique ao código', accent: '#7c5cff' }),
      h(StatCard, { valor: '4,9 ★', label: 'nota dos devs', accent: '#ffb020' })),
    h('section', { className: 'cards' }, FEATURES.map((f) => h(FeatureCard, { key: f.titulo, ...f }))))
}
function App() {
  return h(React.Fragment, null, h(TopBar), h(HomePage))
}

createRoot(document.getElementById('root')).render(h(App))
