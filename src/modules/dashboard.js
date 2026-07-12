import { el } from '../utils/dom.js';

const cards = [
  {
    href: '#/image',
    title: 'Image Tools',
    desc: 'Crop, resize, compress, and convert between JPG, PNG, and WEBP.',
    accent: 'from-image-light to-image-violet',
    icon: '🖼',
  },
  {
    href: '#/audio',
    title: 'Audio Tools',
    desc: 'Compress bitrate, trim on a waveform, and pull audio out of video.',
    accent: 'from-audio-light to-audio-orange',
    icon: '♪',
  },
  {
    href: '#/pdf',
    title: 'PDF Tools',
    desc: 'Merge, split, rotate, and delete pages — all locally.',
    accent: 'from-pdf-light to-pdf-deep',
    icon: '▤',
  },
];

export function render() {
  const heading = el('div', { className: 'mb-6' }, [
    el('h2', { className: 'font-display text-2xl font-semibold' }, ['Welcome back']),
    el('p', { className: 'text-ink-muted mt-1' }, [
      'Fast, private, browser-based file tools. Your files never leave your device.',
    ]),
  ]);

  const grid = el(
    'div',
    { className: 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4' },
    cards.map((c) =>
      el('a', { href: c.href, className: 'card p-5 flex flex-col gap-3 hover:shadow-md transition-shadow group' }, [
        el(
          'div',
          {
            className: `w-11 h-11 rounded-lg bg-gradient-to-br ${c.accent} flex items-center justify-center text-lg`,
          },
          [c.icon]
        ),
        el('h3', { className: 'font-display font-semibold' }, [c.title]),
        el('p', { className: 'text-sm text-ink-muted' }, [c.desc]),
        el('span', { className: 'text-sm font-medium mt-auto group-hover:underline' }, ['Open →']),
      ])
    )
  );

  return el('div', {}, [heading, grid]);
}