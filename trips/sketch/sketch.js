// shared hand drawn icons and crayon drawings for the departures boards.
(() => {
  // [tint, outline, solid detail]. the tint is a loose fill that sits a little outside the lines.
  const icons = {
    logo: ['M3.2 3.4C9 2.6 15.4 3.2 21.4 2.8C21 9 21.6 15.2 21 21.2C15 20.8 9 21.6 3 21Z',
      'M2.2 2.9C8.4 2.3 15 2.7 21.8 2.2M21.3 1.8C21 8.6 21.7 15 21.1 21.9M21.7 21.2C15 20.8 8.6 21.7 2.4 21.1M2.9 21.6C2.4 15.2 3.1 8.8 2.6 2.4',
      'M2.6 17.8C6 15.6 9 13.7 11.6 12.1L4.8 9.1L7.4 7.5L16 9.1L19.2 7.2L20 9.4L16.8 11.8L14.4 19.4L12 20.4L12.6 14.3L5.8 18.7Z'],
    bookmark: ['M7 4.6C10.4 4 14.6 4.4 18.4 4.2C18 9.4 18.6 14.6 18 19.6L12.4 15.8L6.8 19.8C7.2 14.6 6.6 9.4 7 4.6Z',
      'M5.6 3.6C9.8 3 14 3.6 18.6 3.1C18 9 18.7 14.6 18.2 20.8C16.2 19.4 14 17.6 12 16.3C10 17.7 8 19.5 5.9 20.9C6.3 15 5.7 9.2 6.2 3.1'],
    dice: ['M5 5C10 4.2 15 4.9 20 4.6C19.6 10 20.2 15 19.8 20C15 19.6 10 20.4 5 20Z',
      'M3.4 4.1C9 3.4 15 4 20.7 3.5M20.2 3.1C19.9 9 20.6 15 20 20.8M20.6 20.2C15 19.8 9 20.7 3.6 20.1M4 20.7C3.6 15 4.2 9 3.8 3.5',
      'M8.4 7.6C9.4 7.8 9.3 9.2 8.3 9.2C7.2 9.1 7.3 7.7 8.4 7.6ZM12.2 11.2C13.1 11.4 13 12.8 12 12.8C11 12.7 11.1 11.3 12.2 11.2ZM15.9 14.8C16.9 15 16.8 16.4 15.8 16.4C14.7 16.3 14.8 14.9 15.9 14.8Z'],
    download: ['M5 16.4C9 17.2 15 17 19.4 16.2L19 20C14 19.6 9 20.4 5.2 20Z',
      'M4 14.6C4.3 16.6 3.9 18.4 4.2 20.4C9.4 19.9 14.6 20.7 20 20.1C19.7 18.3 20.1 16.6 19.8 14.4M12.1 3C11.8 7 12.3 11 12 15.2M7.2 10.5C8.8 12 10.4 13.6 12 15.4C13.5 13.6 15.2 12.1 16.9 10.3'],
    moon: ['M10 5C9.4 11 13 15.4 19 15.2C16 20.6 8 20.4 5.4 15C3.8 11 6 6.4 10 5Z',
      'M20.5 14.3C16 15.6 11.6 13.6 10 9.8C9 7.6 9.2 5.2 10.1 3.2C5.4 4.4 2.7 8.6 3.4 13C4.1 17.8 8.2 21.1 12.9 20.7C16.6 20.4 19.6 17.9 20.8 14'],
    sun: ['M12.4 7.6C15.4 7.6 17 10 16.6 12.6C16 15.4 13 17 10.4 16C7.6 14.8 7 11.4 8.6 9.2C9.6 8 11 7.6 12.4 7.6Z',
      'M12.4 7.4C9.4 7.1 7.2 9.4 7.4 12.2C7.6 15 10 16.8 12.6 16.5C15.2 16.2 16.9 13.9 16.6 11.4C16.3 9 14.4 7.4 11.8 7.5M12 1.9L12.2 4.2M11.9 19.8L12.1 22.1M1.9 12.1L4.2 11.9M19.8 12L22.1 12.2M4.9 4.7L6.5 6.4M17.6 17.5L19.2 19.2M19.3 4.8L17.5 6.5M6.4 17.6L4.7 19.3'],
    filters: ['M10.6 4.6C12.2 4.6 13 5.8 12.8 7.2C12.4 8.8 10.6 9.4 9.2 8.6C7.6 7 8.6 4.6 10.6 4.6ZM15 14.6C16.8 14.8 17.4 16.4 16.8 17.8C16 19.4 13.6 19.4 12.8 17.8C12.2 16 13.2 14.6 15 14.6Z',
      'M2.2 7.2C4 6.8 6 7.2 7.9 6.9M13.2 7C16 7.3 19 6.7 21.9 7.1M2 17C5.2 17.3 8.6 16.7 12 17.1M17.3 17C18.8 16.7 20.4 17.2 22 16.9M10.8 4.4C9 4.2 7.9 5.6 8 7.1C8.2 8.8 9.6 9.7 11 9.5C12.6 9.2 13.4 7.8 13 6.4C12.6 5 11.6 4.4 10.3 4.5M14.9 14.4C13.2 14.3 12 15.6 12.1 17.1C12.3 18.7 13.7 19.6 15.1 19.4C16.7 19.1 17.5 17.7 17.1 16.3C16.7 15 15.7 14.4 14.4 14.5'],
    link: ['', 'M8.9 15.2C11 13.2 13 11 15.2 9M10.8 6.3C12 5 13 3.6 14.8 3.2C18.2 2.6 21.2 5.4 20.8 8.8C20.6 10.8 18.9 12 17.6 13.4M13.3 17.6C12 19 10.9 20.4 9.1 20.8C5.8 21.4 2.8 18.7 3.1 15.3C3.3 13.2 5 12 6.4 10.6'],
  };

  const parser = document.createElement('template');
  function SketchIcon(svg, name) {
    if (!svg || svg.dataset.sketch) return;
    const [tint, line, solid] = icons[name];
    svg.dataset.sketch = name;
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.removeAttribute('stroke-width');
    // the outline stays first because the share button rewrites the first path when a link is copied.
    parser.innerHTML = '<svg><path class="line" d="' + line + '"/>' + (tint && '<path class="tint" d="' + tint + '"/>') + (solid ? '<path class="solid" d="' + solid + '"/>' : '') + '</svg>';
    svg.replaceChildren(...parser.content.firstChild.childNodes);
  }

  function CrayonDrawing(name) {
    const drawing = document.createElement('div');
    drawing.className = 'crayon-drawing crayon-' + name;
    drawing.setAttribute('aria-hidden', 'true');
    return drawing;
  }

  const fixed = {
    '.wordmark svg': 'logo',
    '#saved svg': 'bookmark',
    '#random svg': 'dice',
    '#download svg': 'download',
    '#theme .moon': 'moon',
    '#theme .sun': 'sun',
    '#more svg': 'filters',
  };
  for (const [selector, name] of Object.entries(fixed)) SketchIcon(document.querySelector(selector), name);

  const rows = document.getElementById('rows');
  const ticket = document.getElementById('ticket');
  function decorate() {
    for (const svg of document.querySelectorAll('.save svg:not([data-sketch])')) SketchIcon(svg, 'bookmark');
    SketchIcon(document.querySelector('#share svg:not([data-sketch])'), 'link');
    const empty = rows.querySelector('.empty');
    if (empty && !empty.querySelector('.crayon-drawing')) {
      empty.prepend(CrayonDrawing(empty.querySelector('button') ? 'signpost' : 'suitcase'));
    }
  }
  const observer = new MutationObserver(decorate);
  observer.observe(rows, { childList: true });
  observer.observe(ticket, { childList: true });
  decorate();

  // one drawing per screen: it sits in the empty part of the sidebar, or after the list when there is no sidebar.
  document.querySelector('.app > header').append(CrayonDrawing('plane'));
  document.querySelector('.workspace > footer').append(CrayonDrawing('plane'));

  const favicon = document.querySelector('link[rel=icon]');
  if (favicon) favicon.href = '/sketch/icon.svg';
})();
