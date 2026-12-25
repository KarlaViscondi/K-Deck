import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'K-Deck — Assistente Pessoal',
    short_name: 'K-Deck',
    description:
      'Assistente pessoal modular para orçamento real, cartão compartilhado, caixinhas CDI e lista de mercado.',
    start_url: '/',
    display: 'standalone',
    background_color: '#09090b',
    theme_color: '#09090b',
    lang: 'pt-BR',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
