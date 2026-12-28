/**
 * Landing page interactions (ported from design/source.html without inline scripts).
 * The word scan on the landing page stays strictly local in the browser.
 */

const VAGUE_WORDS: Record<string, string> = {
  modern: 'What does “modern” look like? Share an example.',
  simple: 'Which features are essential?',
  soon: 'By what date?',
  quickly: 'By what date?',
  asap: 'By what date?',
  pop: 'What should stand out?',
  nice: 'Which sites do you like?',
  clean: 'Which sites feel clean to you?',
  cheap: 'What is your budget?',
  better: 'Better than what, and how?',
};

export function initLanding(): void {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Hero evidence sheet tabs
  const panel = document.getElementById('panel');
  const heroTabs = document.querySelectorAll<HTMLButtonElement>('[data-t]');
  heroTabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      heroTabs.forEach((other) => other.setAttribute('aria-pressed', String(other === btn)));
      if (panel) panel.textContent = btn.dataset.t ?? '';
    });
  });

  // Typewriter headings (skip animation when reduced motion is enabled)
  const typeEls = document.querySelectorAll<HTMLElement>('.type');
  if (reducedMotion) {
    typeEls.forEach((el) => el.classList.add('done'));
  } else {
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        io.unobserve(entry.target);
        const el = entry.target as HTMLElement;
        const text = el.dataset.text ?? '';
        let n = 0;
        const id = window.setInterval(() => {
          n++;
          el.textContent = '';
          const ghost = document.createElement('span');
          ghost.className = 'ghost';
          ghost.textContent = text.slice(n);
          el.append(text.slice(0, n), ghost);
          if (n >= text.length) {
            window.clearInterval(id);
            el.textContent = text;
            el.classList.add('done');
          }
        }, 55);
      }
    });
    typeEls.forEach((el) => {
      const text = el.textContent ?? '';
      el.dataset.text = text;
      el.setAttribute('aria-label', text);
      el.textContent = '';
      const ghost = document.createElement('span');
      ghost.className = 'ghost';
      ghost.textContent = text;
      el.append(ghost);
      io.observe(el);
    });
  }

  // Red-string detective board
  const board = document.getElementById('board');
  const svg = document.getElementById('strings') as SVGSVGElement | null;
  if (board && svg) {
    const drawStrings = () => {
      const o = board.getBoundingClientRect();
      svg.textContent = '';
      board.querySelectorAll<HTMLButtonElement>('.msg button').forEach((w) => {
        const key = w.dataset.k;
        const pin = board.querySelector<HTMLElement>(`.pin[data-k="${key}"]`);
        if (!pin || !key) return;
        const a = w.getBoundingClientRect();
        const b = pin.getBoundingClientRect();
        const x = a.left + a.width / 2 - o.left - 10;
        const y = a.bottom - o.top - 10;
        const u = b.left + b.width / 2 - o.left - 10;
        const v = b.top - o.top - 10;
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', `M${x} ${y}Q${(x + u) / 2} ${(y + v) / 2 + 45} ${u} ${v}`);
        path.setAttribute('pathLength', '1');
        path.dataset.k = key;
        svg.append(path);
      });
    };

    void document.fonts.ready.then(drawStrings);
    window.addEventListener('resize', drawStrings, { passive: true });
    new IntersectionObserver(
      (entries, obs) => {
        if (entries[0]?.isIntersecting) {
          drawStrings();
          requestAnimationFrame(() => requestAnimationFrame(() => board.classList.add('on')));
          obs.disconnect();
        }
      },
      { threshold: 0.4 }
    ).observe(board);

    const setHot = (key: string | undefined) => {
      board.querySelectorAll<Element>('.pin, #strings path, .msg button').forEach((el) => {
        const htmlEl = el as HTMLElement | SVGElement;
        htmlEl.classList.toggle('hot', htmlEl.dataset.k === key);
      });
    };

    board.querySelectorAll<HTMLElement>('.pin, .msg button').forEach((el) => {
      el.addEventListener('pointerenter', () => setHot(el.dataset.k));
      el.addEventListener('focus', () => setHot(el.dataset.k));
      el.addEventListener('click', () => setHot(el.dataset.k));
    });
  }

  // Local word scan preview (explicitly stays in browser)
  const scanBtn = document.getElementById('run');
  const scanInput = document.getElementById('in') as HTMLTextAreaElement | null;
  const scanOut = document.getElementById('out');
  const scanAsk = document.getElementById('ask');
  if (scanBtn && scanInput && scanOut && scanAsk) {
    scanBtn.addEventListener('click', () => {
      const text = scanInput.value;
      const found = new Set<string>();
      scanOut.textContent = '';
      scanAsk.textContent = '';
      text.split(/(\b[a-z]+\b)/i).forEach((part) => {
        const k = part.toLowerCase();
        if (Object.hasOwn(VAGUE_WORDS, k)) {
          const mark = document.createElement('mark');
          mark.textContent = part;
          scanOut.append(mark);
          found.add(VAGUE_WORDS[k]);
        } else {
          scanOut.append(document.createTextNode(part));
        }
      });
      const items = found.size
        ? [...found]
        : ['No words from the preview list found. That does not mean the message is clear.'];
      items.forEach((question) => {
        const li = document.createElement('li');
        li.textContent = question;
        scanAsk.append(li);
      });
    });
  }

  // 3D tilt on case file cards (skip for reduced motion)
  if (!reducedMotion) {
    document.querySelectorAll<HTMLElement>('.file').forEach((f) => {
      f.addEventListener('pointermove', (e) => {
        const r = f.getBoundingClientRect();
        f.style.transform = `perspective(700px) rotateY(${((e.clientX - r.left) / r.width - 0.5) * 12}deg) rotateX(${(0.5 - (e.clientY - r.top) / r.height) * 12}deg)`;
      });
      f.addEventListener('pointerleave', () => {
        f.style.transform = '';
      });
    });
  }

  // Scroll progress bar
  const bar = document.getElementById('bar');
  if (bar) {
    window.addEventListener(
      'scroll',
      () => {
        const denom = document.documentElement.scrollHeight - window.innerHeight;
        const ratio = denom > 0 ? Math.min(1, Math.max(0, window.scrollY / denom)) : 0;
        bar.style.transform = `scaleX(${ratio})`;
      },
      { passive: true }
    );
  }

  // App brand click smooth-scroll when already on #top
  document.querySelectorAll<HTMLAnchorElement>('[data-brand-home]').forEach((a) => {
    a.addEventListener('click', (e) => {
      if (window.location.hash === '#top') {
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
      }
    });
  });
}
