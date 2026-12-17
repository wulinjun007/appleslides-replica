/* Apple Slides — page behaviour.
 *
 * Re-creates the original component tree with plain DOM APIs:
 *   Sidebar (×2, event list) · sticky category bar · ImageGrid + lightbox
 *   About dialog · UIBoy promo card · mobile drawer
 * Slide metadata is encoded in the file name: [Event]-[Category]-[Name].webp
 */
(() => {
  'use strict';

  const { events: TIMES, categories: CATEGORIES, slides: SLIDES } = window.APPLE_SLIDES;
  const ALL = 'All';

  /* ------------------------------------------------------------ helpers */

  const SVG_NS = 'http://www.w3.org/2000/svg';

  const h = (tag, className, ...children) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...children);
    return node;
  };

  // Solid Font Awesome glyphs (CC BY 4.0, https://fontawesome.com), 1em square like react-icons renders them.
  const solidIcon = ([d, viewBox]) => {
    const svg = document.createElementNS(SVG_NS, 'svg');
    for (const [name, value] of Object.entries({ xmlns: SVG_NS, stroke: 'currentColor', fill: 'currentColor', 'stroke-width': '0', viewBox, height: '1em', width: '1em' })) {
      svg.setAttribute(name, value);
    }
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
    return svg;
  };
  const CHEVRON_LEFT = ['M34.52 239.03L228.87 44.69c9.37-9.37 24.57-9.37 33.94 0l22.67 22.67c9.36 9.36 9.37 24.52.04 33.9L131.49 256l154.02 154.75c9.34 9.38 9.32 24.54-.04 33.9l-22.67 22.67c-9.37 9.37-24.57 9.37-33.94 0L34.52 272.97c-9.37-9.37-9.37-24.57 0-33.94z', '0 0 320 512'];
  const CHEVRON_RIGHT = ['M285.476 272.971L91.132 467.314c-9.373 9.373-24.569 9.373-33.941 0l-22.667-22.667c-9.357-9.357-9.375-24.522-.04-33.901L188.505 256 34.484 101.255c-9.335-9.379-9.317-24.544.04-33.901l22.667-22.667c9.373-9.373 24.569-9.373 33.941 0L285.475 239.03c9.373 9.372 9.373 24.568.001 33.941z', '0 0 320 512'];
  const TIMES_ICON = ['M242.72 256l100.07-100.07c12.28-12.28 12.28-32.19 0-44.48l-22.24-22.24c-12.28-12.28-32.19-12.28-44.48 0L176 189.28 75.93 89.21c-12.28-12.28-32.19-12.28-44.48 0L9.21 111.45c-12.28 12.28-12.28 32.19 0 44.48L109.28 256 9.21 356.07c-12.28 12.28-12.28 32.19 0 44.48l22.24 22.24c12.28 12.28 32.2 12.28 44.48 0L176 322.72l100.07 100.07c12.28 12.28 32.2 12.28 44.48 0l22.24-22.24c12.28-12.28 12.28-32.19 0-44.48L242.72 256z', '0 0 352 512'];

  const outlineIcon = (d, className) => {
    const svg = document.createElementNS(SVG_NS, 'svg');
    for (const [name, value] of Object.entries({ xmlns: SVG_NS, class: className, fill: 'none', stroke: 'currentColor', viewBox: '0 0 24 24' })) {
      svg.setAttribute(name, value);
    }
    const path = document.createElementNS(SVG_NS, 'path');
    for (const [name, value] of Object.entries({ 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-width': '2', d })) {
      path.setAttribute(name, value);
    }
    svg.append(path);
    return svg;
  };

  // Keyed list reconciliation, in the spirit of React: children whose key survives keep
  // their DOM node (so images never reload), new keys are created, the rest are removed.
  const createKeyedList = (parent, create) => {
    const nodes = new Map();
    const keys = new WeakMap();
    const keyOf = (node) => keys.get(node);
    const render = (nextKeys) => {
      let cursor = parent.firstChild;
      for (const key of nextKeys) {
        let node = nodes.get(key);
        if (!node) {
          node = create(key);
          nodes.set(key, node);
          keys.set(node, key);
        }
        if (node === cursor) cursor = cursor.nextSibling;
        else parent.insertBefore(node, cursor);
      }
      while (cursor) {
        const next = cursor.nextSibling;
        nodes.delete(keys.get(cursor));
        cursor.remove();
        cursor = next;
      }
    };
    return { render, keyOf };
  };

  const timeIcon = (time) => `assets/${time.replace(/\s+/g, ' ')}.webp`;
  const categoryIcon = (category) => `assets/${category.replace(/\s+/g, ' ').toLowerCase()}.svg`;

  const parseSlide = (src) => {
    const file = src.split('/').pop();
    const [event, category] = file.split('-').map((part) => part.trim().replace('[', '').replace(']', ''));
    return { event, category };
  };

  // "iPhone 17 Pro@Apple Event September 2025"
  const slideTitle = (src) => {
    const parts = src.split('/').pop().split('-');
    const clean = (part) => part.replace(/\[|\]|\.webp/g, '');
    return `${clean(parts.slice(2, 3).join(''))}@${clean(parts.slice(0, 1).join(''))}`;
  };

  /* -------------------------------------------------------------- state */

  const state = {
    selectedTime: 'Apple Event September 2026',
    selectedCategory: ALL,
    visibleCategories: [],   // what the category bar offers for the selected event
    images: [],              // slides currently in the grid
    selectedIndex: null,     // lightbox, index into `images`
    categoryMap: {},         // event -> Set(category), in order of first appearance
    isSidebarOpen: false,
    promoClosed: false,
  };

  const root = document.querySelector('body > div');
  const mobileAside = document.querySelector('aside.top-16');
  const desktopAside = document.querySelector('aside.w-64');
  const menuButton = document.querySelector('header button');
  const main = document.querySelector('main');
  const floatingActions = main.querySelector('.fixed');

  /* ------------------------------------------------------------ sidebar */

  const createSidebar = (root, onTimeChange) => {
    const list = h('div', 'flex flex-col space-y-4');
    const panel = h('div', 'py-3 flex flex-1 flex-col gap-y-7 px-4 pb-4 bg-neutral-900 hide-scrollbar', list);
    const buttons = new Map();

    const button = (time) => {
      const node = h('button', null,
        h('img', 'w-[180px] sm:w-[224px] h-[114px] object-cover mb-4 rounded-xl'),
        h('span', 'text-center text-sm', time));
      node.firstChild.src = timeIcon(time);
      node.firstChild.alt = time;
      node.addEventListener('click', () => onTimeChange(time));
      return node;
    };

    return {
      setTimes(times) {
        buttons.clear();
        list.replaceChildren();
        for (const time of [ALL, ...times]) {
          const node = button(time);
          buttons.set(time, node);
          list.append(node);
        }
        root.replaceChildren(panel);
      },
      setSelected(selected) {
        for (const [time, node] of buttons) {
          node.className = 'flex flex-col items-center justify-center py-4 px-4 rounded-2xl '
            + (time === selected ? 'bg-neutral-700 text-white' : time === ALL ? 'bg-neutral-800 text-white' : 'bg-neutral-800 text-white/50')
            + ' hover:bg-neutral-600 transition-colors duration-300';
        }
      },
    };
  };

  /* ------------------------------------------------------- category bar */

  const categoryScroll = h('div', 'w-full flex gap-3 overflow-x-auto hide-scrollbar');
  const categoryBar = h('div',
    'sticky top-16 sm:top-0 w-full px-3 sm:px-6 pt-3 sm:pt-6 pb-2 sm:pb-4 z-10 before:content bg-gradient-to-b from-neutral-950 to-neutral-950/0 before:absolute before:inset-0 before:bg-black before:bg-opacity-60 before:blur before:-z-10',
    h('div', 'relative w-full rounded-2xl min-h-[100px] overflow-hidden',
      h('div', 'absolute inset-0 bg-gradient-to-b from-neutral-950 to-neutral-950/0'),
      h('div', 'absolute inset-0 bg-black bg-opacity-60 blur'),
      h('div', 'relative w-full h-full rounded-2xl flex items-center ring-1 ring-white/15 p-2 sm:p-4 shadow-sm bg-neutral-900',
        categoryScroll)));

  const renderCategoryButtons = createKeyedList(categoryScroll, (category) => {
    const icon = h('img', 'w-12 h-12 inline');
    icon.src = categoryIcon(category);
    icon.alt = category;
    const node = h('button', null, icon, category);
    node.addEventListener('click', () => selectCategory(category));
    return node;
  });

  const renderCategoryBar = () => {
    renderCategoryButtons.render([ALL, ...state.visibleCategories]);
    for (const node of categoryScroll.children) {
      const category = renderCategoryButtons.keyOf(node);
      node.className = 'text-sm sm:text-md flex flex-col items-center py-2 px-4 rounded-2xl whitespace-nowrap min-w-[90px] '
        + (category === state.selectedCategory ? 'bg-neutral-800 text-white' : category === ALL ? 'text-white' : 'text-white/50')
        + ' hover:bg-neutral-700 transition-colors duration-300';
    }
  };

  /* --------------------------------------------------------------- grid */

  const grid = h('div', 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 px-3 sm:px-6 pb-6 pt-3');

  const renderTiles = createKeyedList(grid, (src) => {
    const image = h('img', 'w-full h-auto rounded-lg opacity-0');
    image.alt = src;
    const node = h('div', 'w-full h-auto rounded-lg transition-transform duration-300 hover-scale-101 cursor-pointer bg-neutral-800 animate-pulse', image);
    image.addEventListener('load', () => {
      image.classList.remove('opacity-0');
      node.classList.remove('bg-neutral-800', 'animate-pulse');
    });
    node.addEventListener('click', () => openLightbox(state.images.indexOf(src)));
    image.src = src;
    return node;
  });

  const visibleImages = () => SLIDES.filter((src) => {
    const { event, category } = parseSlide(src);
    const timeMatch = state.selectedTime === ALL || event === state.selectedTime;
    const categoryMatch = state.selectedCategory === ALL || category.includes(state.selectedCategory);
    return timeMatch && categoryMatch;
  }).sort((a, b) => (state.selectedTime === ALL
    ? TIMES.indexOf(parseSlide(a).event) - TIMES.indexOf(parseSlide(b).event)
    : 0));

  /* ----------------------------------------------------------- lightbox */

  const lightboxTitle = h('div', 'absolute px-12 top-60 sm:top-40 md-top-30 lg:top-20 text-white text-lg font-bold text-center w-full');
  const lightboxFrame = h('div', 'w-11/12 sm:w-4/5 max-w-full max-h-full overflow-hidden flex items-center justify-center');
  const lightbox = h('div', 'fixed inset-0 flex items-center justify-center bg-black bg-opacity-90 z-50',
    lightboxTitle,
    h('button', 'hidden sm:flex absolute left-1 sm:left-4 md:left-8 lg:left-12 text-white text-lg bg-white/20 hover:bg-white/30 rounded-full p-5 transition-colors duration-300', solidIcon(CHEVRON_LEFT)),
    h('button', 'hidden sm:flex absolute right-1 sm:right-4 md:right-8 lg:right-12 text-white text-lg bg-white/20 hover:bg-white/30 rounded-full p-5 transition-colors duration-300', solidIcon(CHEVRON_RIGHT)),
    lightboxFrame,
    h('button', 'absolute items-center bottom-1/4 sm:bottom-1/4 md:bottom-20 lg:bottom-10 text-white text-lg bg-white/20 hover:bg-white/30 rounded-full p-5 transition-colors duration-300', solidIcon(TIMES_ICON)));
  const [lightboxPrev, lightboxNext, lightboxClose] = lightbox.querySelectorAll('button');
  let lightboxImage = null;

  const showSlide = (index) => {
    state.selectedIndex = index;
    const src = state.images[index];
    lightboxImage.src = src;
    lightboxImage.alt = src;
    lightboxTitle.textContent = slideTitle(src);
  };
  const stepLightbox = (step) => {
    const count = state.images.length;
    showSlide((state.selectedIndex + step + count) % count);
  };
  const onLightboxKey = (event) => {
    if (event.key === 'Escape') closeLightbox();
    if (event.key === 'ArrowLeft') stepLightbox(-1);
    if (event.key === 'ArrowRight') stepLightbox(1);
  };

  function openLightbox(index) {
    lightboxImage = h('img', 'object-contain px-4 py-40 max-w-full max-h-screen opacity-0 scale-95');
    lightboxImage.style.animation = 'fadeInAndScale 0.3s ease-out forwards';
    lightboxFrame.replaceChildren(lightboxImage);
    showSlide(index);
    grid.append(lightbox);
    window.addEventListener('keydown', onLightboxKey);
  }
  function closeLightbox() {
    state.selectedIndex = null;
    lightbox.remove();
    window.removeEventListener('keydown', onLightboxKey);
  }

  lightbox.addEventListener('click', closeLightbox);
  lightboxPrev.addEventListener('click', (event) => { event.stopPropagation(); stepLightbox(-1); });
  lightboxNext.addEventListener('click', (event) => { event.stopPropagation(); stepLightbox(1); });
  lightboxClose.addEventListener('click', closeLightbox);

  /* --------------------------------------------------------------- about */

  const about = h('div', 'fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-80 transition-opacity duration-300',
    h('div', 'bg-neutral-800 p-12 rounded-3xl shadow-lg w-11/12 max-w-xl transform transition-transform duration-300 scale-95 opacity-0 translate-y-4',
      h('h2', 'text-2xl font-bold mb-4 text-white', 'About This Project'),
      h('p', 'mb-4 font-light text-white/50 leading-relaxed',
        "This project is a curated collection of Apple's most iconic slides, showcasing the evolution of their products and designs through the years. It's a tribute to the innovation and elegance that Apple has brought to the tech industry."),
      h('p', 'mb-4 text-white/50 leading-relaxed',
        'Created by ',
        Object.assign(h('a', 'text-orange-500', 'Viggo'), { href: 'https://buymeacoffee.com/viggoz', target: '_blank' }),
        ", inspired by the need to preserve and appreciate the visual history of Apple's presentations. Special thanks to the open-source community for the inspiration from projects like ",
        Object.assign(h('a', 'text-orange-500', 'apple-summary-slides'), { href: 'https://github.com/rickyzhangca/apple-summary-slides' }),
        '.'),
      h('div', 'flex justify-between items-center mt-6',
        Object.assign(h('a', 'flex items-center space-x-2 text-orange-500',
          Object.assign(h('img', 'h-6 w-6'), { src: 'assets/coffee.svg', alt: 'Buy Me a Coffee' }),
          h('span', null, 'Buy Me a Coffee')), { href: 'https://buymeacoffee.com/viggoz', target: '_blank' }),
        Object.assign(h('a', 'flex items-center space-x-2 text-orange-500',
          Object.assign(h('img', 'h-6 w-6'), { src: 'assets/twitter.svg', alt: 'Twitter' }),
          h('span', null, '@viggo')), { href: 'https://x.com/decohack', target: '_blank' }))),
    h('button', 'absolute bottom-4 right-4 rounded-full bg-neutral-800 p-3 hover:bg-neutral-700 transition-colors duration-300',
      outlineIcon('M6 18L18 6M6 6l12 12', 'h-6 w-6 text-white')));
  const aboutPanel = about.firstElementChild;
  const aboutClose = about.lastElementChild;
  about.style.opacity = '1';
  aboutPanel.style.opacity = '1';
  aboutPanel.style.transform = 'scale(1) translateY(0)';

  // The dialog always sits right before the promo card in the tree, so the card stays on top of the backdrop.
  const openAbout = () => root.insertBefore(about, promo.parentElement === root ? promo : null);
  const closeAbout = () => about.remove();

  floatingActions.querySelector('a[href="#"]').addEventListener('click', openAbout);
  about.addEventListener('click', closeAbout);
  aboutPanel.addEventListener('click', (event) => event.stopPropagation());
  aboutClose.addEventListener('click', closeAbout);
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeAbout();
  });

  /* --------------------------------------------------------------- promo */

  const promo = h('div', 'fixed bottom-4 right-20 z-50',
    Object.assign(h('a', 'block relative bg-neutral-800 px-4 pt-2 pb-4 rounded-3xl shadow-lg hover:bg-neutral-700 transition-colors duration-300 bg-opacity-80 hover:bg-opacity-70 backdrop-blur-lg',
      h('p', 'pb-2 text-neutral-400 text-md text-center font-medium', 'Explore UIBoy'),
      h('button', 'absolute top-2 right-2 p-2 bg-white/10 opacity-70 rounded-full text-white z-10', outlineIcon('M6 18L18 6M6 6l12 12', 'h-2 w-2')),
      Object.assign(h('img', 'w-64 h-auto rounded-2xl'), { src: 'uiboy.webp', alt: 'UIBoy - Inspiration, Resources and Tools for Creatives' })),
      { href: 'https://uiboy.com', target: '_blank' }));
  const promoDismiss = promo.querySelector('button');
  const promoPicture = promo.querySelector('img');
  const closePromo = () => {
    state.promoClosed = true;
    promo.remove();
  };

  promoDismiss.addEventListener('click', (event) => {
    event.preventDefault();
    closePromo();
  });
  promoPicture.addEventListener('click', closePromo);

  /* -------------------------------------------------------- mobile menu */

  const backdrop = h('div', 'lg:hidden fixed inset-0 z-30 bg-black opacity-90 transition-opacity duration-500');
  const setSidebarOpen = (open) => {
    state.isSidebarOpen = open;
    mobileAside.classList.toggle('translate-x-0', open);
    mobileAside.classList.toggle('translate-x-n110', !open);
    if (open) root.insertBefore(backdrop, desktopAside);
    else backdrop.remove();
  };

  backdrop.addEventListener('click', () => setSidebarOpen(false));
  menuButton.addEventListener('click', () => setSidebarOpen(!state.isSidebarOpen));

  /* ---------------------------------------------------------- selection */

  function selectTime(time) {
    state.selectedTime = time;
    if (time === ALL) {
      state.visibleCategories = CATEGORIES;
    } else {
      state.visibleCategories = [...(state.categoryMap[time] || [])];
      // a category the new event doesn't have falls back to "All"
      if (!state.visibleCategories.includes(state.selectedCategory)) state.selectedCategory = ALL;
    }
    mobileSidebar.setSelected(time);
    desktopSidebar.setSelected(time);
    renderCategoryBar();
    state.images = visibleImages();
    renderTiles.render(state.images);
  }

  function selectCategory(category) {
    state.selectedCategory = category;
    renderCategoryBar();
    state.images = visibleImages();
    renderTiles.render(state.images);
  }

  const mobileSidebar = createSidebar(mobileAside.lastElementChild, (time) => {
    selectTime(time);
    setSidebarOpen(false);
  });
  const desktopSidebar = createSidebar(desktopAside.lastElementChild, selectTime);

  /* --------------------------------------------------------------- start */

  for (const src of SLIDES) {
    const { event, category } = parseSlide(src);
    if (!state.categoryMap[event]) state.categoryMap[event] = new Set();
    state.categoryMap[event].add(category);
  }

  const skeleton = main.querySelector(':scope > div:not(.fixed)');
  main.insertBefore(categoryBar, skeleton);
  main.insertBefore(grid, skeleton);
  skeleton.remove();

  mobileSidebar.setTimes(TIMES);
  desktopSidebar.setTimes(TIMES);
  selectTime(state.selectedTime);

  // The promo card slides in a few seconds after load, unless it was already dismissed.
  window.setTimeout(() => {
    if (!state.promoClosed) root.append(promo);
  }, 3000);
})();
