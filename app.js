(() => {
  'use strict';
  // Engine from the Reef landing (reef-landing-v4) via the Lagoon landing, adapted for Desa Harmonis Cliff:
  // every conversion button opens one popup with its own title (prices, payment schedule, Zoom, site visit, report…),
  // required email, an optional "when are you deciding" answer, background videos, gallery lightbox, video on click.
  const data = JSON.parse(document.getElementById('page-data').textContent);
  const el = id => document.getElementById(id);
  const ru = data.lang === 'ru';
  const text = (en, russian) => ru ? russian : en;
  const ARROW = '<svg class="ico-arrow" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 12.5 12.5 3.5M5 3.5h7.5V11"/></svg>';
  let ctx = 'prices', opener = null;

  // menu
  const menu = el('mobile-menu'), menuButton = document.querySelector('.menu-toggle');
  function setMenu(open) {
    menu.hidden = !open; menuButton.setAttribute('aria-expanded', String(open));
    menuButton.setAttribute('aria-label', open ? text('Close navigation', 'Закрыть меню') : text('Open navigation', 'Открыть меню'));
    document.body.classList.toggle('locked', open || !!document.querySelector('dialog[open]'));
  }
  menuButton.addEventListener('click', () => setMenu(menu.hidden));
  menu.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !menu.hidden) { setMenu(false); menuButton.focus(); } });

  // dialogs
  function openDialog(dialog, trigger) {
    setMenu(false); opener = trigger;
    if (dialog.id === 'lead-dialog') {
      ctx = (trigger && trigger.dataset.ctx) || 'prices';
      const c = data.contexts[ctx] || data.contexts.prices;
      el('lead-title').textContent = c.title;
      el('lead-sub').textContent = c.sub;
      el('lead-selection').hidden = !c.pick;
      el('lead-selection').textContent = c.pick || '';
      const submit = leadForm.querySelector('button[type=submit]');
      submit.innerHTML = '';
      submit.append(document.createTextNode(c.submit || text('Send', 'Отправить')));
      submit.insertAdjacentHTML('beforeend', ARROW);
    }
    dialog.showModal(); document.body.classList.add('locked');
    dialog.focus({ preventScroll: true });
    document.dispatchEvent(new Event('dh:dialog'));
  }
  document.querySelectorAll('[data-enquire]').forEach(button => button.addEventListener('click', () => openDialog(el('lead-dialog'), button)));
  document.querySelectorAll('[data-privacy]').forEach(button => button.addEventListener('click', event => {
    const inForm = event.currentTarget.closest('dialog');
    if (inForm) inForm.close();
    openDialog(el('privacy-dialog'), event.currentTarget);
  }));
  document.querySelectorAll('dialog').forEach(dialog => {
    dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
      const rect = dialog.getBoundingClientRect();
      if (event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) dialog.close();
    });
    dialog.addEventListener('close', () => {
      document.body.classList.toggle('locked', !!document.querySelector('dialog[open]'));
      if (opener && document.contains(opener) && !opener.closest('dialog')) opener.focus({ preventScroll: true });
      document.dispatchEvent(new Event('dh:dialog'));
    });
  });

  // Enquiries go to /api/lead (a Cloudflare Pages function, as on Lagoon and Reef) once the receiving sheet / CRM is
  // chosen. Until then the server answers 404 and the form says honestly that nothing was sent. On localhost, file:
  // and ?demo the form plays a preview: it shows the thank-you screen, sends nothing and fires no pixel event.
  const LEADS_URL = '/api/lead';
  const DEMO = /^(localhost|127\.0\.0\.1|\[::1\]|.*\.localhost)$/.test(location.hostname) || location.protocol === 'file:' || new URLSearchParams(location.search).has('demo');
  const leadForm = el('lead-form');
  const touch = (() => {
    const keys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid'];
    const query = new URLSearchParams(location.search);
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem('dh_touch') || 'null'); } catch (e) { /* storage blocked */ }
    if (saved && !keys.some(k => query.get(k))) return saved;
    const fresh = { page: location.href.split('#')[0].slice(0, 500), referrer: document.referrer.slice(0, 500) };
    keys.forEach(k => { if (query.get(k)) fresh[k] = query.get(k).slice(0, 300); });
    try { sessionStorage.setItem('dh_touch', JSON.stringify(fresh)); } catch (e) { /* ignore */ }
    return fresh;
  })();
  const cookie = key => { const m = document.cookie.match(new RegExp('(?:^|; )' + key + '=([^;]*)')); return m ? decodeURIComponent(m[1]) : ''; };
  const newId = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  class NotConnected extends Error {}
  function sendLead(payload) {
    if (DEMO) { console.info('[preview] lead payload, not sent:', payload); return new Promise(ok => setTimeout(() => ok({ ok: true, demo: true }), 600)); }
    return fetch(LEADS_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      .then(response => {
        if ([404, 405, 501].includes(response.status)) throw new NotConnected();
        return response.json().then(answer => {
          if (answer && answer.error === 'not configured') throw new NotConnected();
          if (!answer.ok) throw new Error(answer.error || 'rejected');
          return answer;
        });
      });
  }

  // phone: intl-tel-input, country by IP, loaded when someone heads for a button
  const phoneInput = leadForm.elements.phone_input;
  let iti = null;
  const geo = () => {
    try {
      const cached = JSON.parse(localStorage.getItem('dh_iso') || 'null');
      if (cached && cached.iso && Date.now() - cached.t < 7 * 864e5) return Promise.resolve(cached.iso);
    } catch (e) { /* storage blocked */ }
    const save = iso => {
      iso = String(iso || '').toLowerCase();
      if (!/^[a-z]{2}$/.test(iso)) throw new Error('bad iso');
      try { localStorage.setItem('dh_iso', JSON.stringify({ iso, t: Date.now() })); } catch (e) { /* ignore */ }
      return iso;
    };
    const get = (url, key) => fetch(url, { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(j => save(j[key]));
    return get('https://ipapi.co/json/', 'country_code').catch(() => get('https://get.geojs.io/v1/ip/country.json', 'country')).catch(() => null);
  };
  const ITI = 'https://cdn.jsdelivr.net/npm/intl-tel-input@24.8.2/build/';
  let itiReady = null;
  function warmForm() {
    const photo = document.querySelector('.dialog-photo img');
    if (photo) photo.loading = 'eager';
    if (!itiReady) {
      const css = document.createElement('link'), js = document.createElement('script');
      css.rel = 'stylesheet'; css.href = ITI + 'css/intlTelInput.min.css';
      js.src = ITI + 'js/intlTelInput.min.js';
      const loaded = node => new Promise((ok, fail) => { node.onload = ok; node.onerror = fail; });
      itiReady = Promise.all([loaded(css), loaded(js)]).catch(() => { itiReady = null; });
      document.querySelector('link[href^="style.css"]').before(css);
      document.head.append(js);
    }
    return itiReady;
  }
  function phoneMask() {
    if (iti || !window.intlTelInput) return;
    iti = window.intlTelInput(phoneInput, {
      initialCountry: 'auto',
      geoIpLookup: ok => geo().then(iso => ok(iso || (ru ? 'ru' : 'au'))),
      separateDialCode: true,
      strictMode: true,
      countrySearch: true,
      countryOrder: ru ? ['ru', 'kz', 'ua', 'by', 'id', 'ae', 'th', 'ge', 'il', 'de'] : ['au', 'sg', 'my', 'gb', 'de', 'it', 'fr', 'es', 'nl', 'us'],
      autoPlaceholder: 'aggressive',
      // WhatsApp only, so mobile numbers only: max length by the mobile plan (null = any type let through e.g. 10 digits
      // for +380, where real numbers have 9); validity is checked in validate()
      validationNumberType: 'MOBILE',
      useFullscreenPopup: false,
      loadUtilsOnInit: ITI + 'js/utils.js'
    });
    // strictMode in intl-tel-input 24 only filters key presses, so pasted text, autofill and Android keyboards
    // (key "Unidentified") are handled here.
    // beforeinput: inserted text is cut down to digits and a leading "+" before the library sees it (pasted words,
    // "tel:", a "+" in the middle would otherwise reach the field or switch the country); a pasted full number with
    // "+" replaces what is in the field.
    // input: whatever still got through (autofill, input that can't be cancelled) is cleaned the same way; a full
    // international number ("+48 538 568 280") goes through setNumber(), which picks the country and moves the code
    // out of the field (otherwise it shows "+48 +48 538…"); then the national part is trimmed to the mobile maximum.
    const phoneChars = text => { const kept = text.replace(/[^\d+]/g, ''); return (kept.startsWith('+') ? '+' : '') + kept.replace(/\+/g, ''); };
    const hasJunk = text => /[^\d\s+\-().]/.test(text) || /.\+/.test(text.trim());
    let tidying = false, lastCountry = '';
    phoneInput.addEventListener('beforeinput', e => {
      const current = iti.getSelectedCountryData().iso2;
      if (current) lastCountry = current;
      if (!e.cancelable || !e.inputType || !e.inputType.startsWith('insert')) return;
      const text = e.data != null ? e.data : (e.dataTransfer ? e.dataTransfer.getData('text/plain') : null);
      if (text == null) return;
      const clean = phoneChars(text), replaceAll = clean.length > 1 && clean.startsWith('+');
      if (!hasJunk(text) && !(replaceAll && phoneInput.value.trim())) return;
      e.preventDefault();
      if (!clean) return;
      const start = replaceAll ? 0 : phoneInput.selectionStart, end = replaceAll ? phoneInput.value.length : phoneInput.selectionEnd;
      const insert = replaceAll || start === 0 ? clean : clean.replace(/\+/g, '');
      if (!insert) return;
      phoneInput.setRangeText(insert, start, end, 'end');
      phoneInput.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: insert }));
    });
    phoneInput.addEventListener('input', () => {
      if (tidying) return;
      tidying = true;
      try {
        let value = phoneInput.value, cleaned = false;
        if (hasJunk(value)) { value = phoneChars(value); phoneInput.value = value; cleaned = true; }
        const utils = window.intlTelInput.utils;
        if (!utils) return;
        if (value.includes('+')) { iti.setNumber(value); cleaned = false; }
        else if (!iti.getSelectedCountryData().iso2 && lastCountry) iti.setCountry(lastCountry);
        const max = iti.maxCoreNumberLength, { iso2, dialCode } = iti.getSelectedCountryData();
        if (!max || !iso2 || !dialCode || phoneInput.value.includes('+')) return;
        const core = digits => utils.getCoreNumber('+' + dialCode + digits, iso2).length;
        let digits = phoneInput.value.replace(/\D/g, '');
        if (!digits) { phoneInput.value = ''; return; }
        if (core(digits) <= max && !cleaned) return;
        while (digits && core(digits) > max) digits = digits.slice(0, -1);
        iti.setNumber('+' + dialCode + digits);
      } finally { tidying = false; }
    });
  }
  el('lead-dialog').addEventListener('cancel', event => {
    if (document.querySelector('.iti__dropdown-content:not(.iti__hide)')) event.preventDefault();
  });
  document.querySelectorAll('[data-enquire]').forEach(button => {
    button.addEventListener('click', () => { const ready = warmForm(); if (ready) ready.then(phoneMask); });
    ['pointerenter', 'touchstart', 'focus'].forEach(type => button.addEventListener(type, warmForm, { once: true, passive: true }));
  });
  function validate(field) {
    const fields = field ? [field] : [...leadForm.querySelectorAll('.lf__field')];
    let ok = true;
    fields.forEach(f => {
      const name = f.querySelector('[name=name]'), email = f.querySelector('[name=email]'), tel = f.querySelector('[name=phone_input]');
      if (!name && !email && !tel) return;
      let bad = false;
      if (name) bad = name.value.trim().length < 2;
      if (email) bad = !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim());
      if (tel) {
        // isValidNumber() in intl-tel-input 24 only checks the length; check the real numbering plan and require a mobile
        let v = iti && iti.isValidNumberPrecise();
        if (v) { const t = iti.getNumberType(), types = window.intlTelInput.utils.numberType; v = t === types.MOBILE || t === types.FIXED_LINE_OR_MOBILE; }
        if (v === null || v === undefined) v = tel.value.replace(/\D/g, '').length >= 7;
        bad = !v;
      }
      f.classList.toggle('is-invalid', bad);
      (name || email || tel).setAttribute('aria-invalid', String(bad));
      if (bad) ok = false;
    });
    return ok;
  }
  leadForm.addEventListener('input', event => {
    const f = event.target.closest('.lf__field');
    if (f && f.classList.contains('is-invalid')) validate(f);
  });
  phoneInput.addEventListener('countrychange', () => {
    const f = phoneInput.closest('.lf__field');
    if (f.classList.contains('is-invalid')) validate(f);
  });

  // A sent enquiry fires the Meta Pixel Lead event (once per phone number, the lead ID as event ID for CAPI dedup).
  let lastLead = '', leadId = null, sending = false;
  const submit = leadForm.querySelector('button[type=submit]');
  const content = leadForm.closest('.dialog-content'), done = el('lead-done');
  leadForm.addEventListener('submit', event => {
    event.preventDefault();
    const status = el('form-status');
    status.hidden = true;
    if (sending) return;
    if (leadForm.elements.website.value) return; // bot
    if (!validate()) {
      const first = leadForm.querySelector('.is-invalid input[name]');
      if (first) first.focus();
      return;
    }
    const phone = (iti && iti.getNumber()) || phoneInput.value.trim();
    const place = opener && opener.closest('section[id], header, .mobile-cta, .mobile-menu');
    const c = data.contexts[ctx] || data.contexts.prices;
    leadId = leadId || newId();
    const payload = Object.assign({}, touch, {
      lead_id: leadId,
      name: leadForm.elements.name.value.trim(),
      phone,
      email: leadForm.elements.email.value.trim(),
      timeline: (leadForm.querySelector('[name=timeline]:checked') || {}).value || '',
      request: ctx,
      request_title: c.title,
      source: place ? (place.id || place.className.split(' ')[0] || 'header') : '',
      cta: opener ? opener.textContent.trim() : '',
      lang: data.lang,
      country: iti ? (iti.getSelectedCountryData().iso2 || '') : '',
      fbp: cookie('_fbp'),
      fbc: cookie('_fbc'),
      website: ''
    });
    sending = true; submit.disabled = true;
    const label = submit.firstChild.textContent;
    submit.firstChild.textContent = text('Sending…', 'Отправляем…');
    sendLead(payload).then(answer => {
      if (!answer.demo && window.fbq && phone !== lastLead && !answer.duplicate) {
        fbq('track', 'Lead', { content_name: ctx, content_category: 'villa' }, { eventID: leadId });
        lastLead = phone;
      }
      const first = payload.name.split(/\s+/)[0];
      el('lead-done-title').textContent = text(`Thank you, ${first}.`, `Спасибо, ${first}.`);
      const zoomNext = ['zoom', 'visit'].includes(ctx) ? '' : ' ' + text('Next step, if you like: a 15-minute Zoom with the team.', 'Следующий шаг, если захотите: 15-минутный Zoom с командой.');
      el('lead-done-text').textContent = c.done + zoomNext;
      el('lead-demo').hidden = !answer.demo;
      content.style.minHeight = content.offsetHeight + 'px';
      content.classList.add('is-done');
      done.hidden = false;
      done.focus({ preventScroll: true });
    }).catch(error => {
      status.textContent = error instanceof NotConnected
        ? text('Nothing was sent: requests are not connected on this page yet.', 'Заявка не отправлена: приём заявок на этой странице ещё не подключён.')
        : text('The request was not sent. Please check your connection and try again.', 'Заявка не отправилась. Проверьте интернет и попробуйте ещё раз.');
      status.hidden = false;
    }).finally(() => {
      sending = false; submit.disabled = false;
      submit.firstChild.textContent = label;
    });
  });
  done.querySelector('.lead-done__back').addEventListener('click', () => el('lead-dialog').close());
  el('lead-dialog').addEventListener('close', () => {
    if (!content.classList.contains('is-done')) return;
    leadForm.reset(); leadId = null;
    leadForm.querySelectorAll('.is-invalid').forEach(f => f.classList.remove('is-invalid'));
    el('form-status').hidden = true;
    content.classList.remove('is-done'); content.style.minHeight = '';
    done.hidden = true;
  });

  // header shadow and the sticky phone bar after the hero
  function scrollState() {
    el('header').classList.toggle('scrolled', scrollY > 20);
    const hero = document.querySelector('.hero');
    const closing = el('enquire');
    const past = scrollY > hero.offsetTop + hero.offsetHeight - 120;
    const atEnd = closing.getBoundingClientRect().top < innerHeight * .6;
    document.querySelector('.mobile-cta').classList.toggle('visible', past && !atEnd);
  }
  addEventListener('scroll', scrollState, { passive: true }); scrollState();

  // reveal on scroll and a slow camera move on stills
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if ('IntersectionObserver' in window && !reduce) {
    const revealer = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add('in-view'); revealer.unobserve(entry.target); } }), { threshold: .08 });
    document.querySelectorAll('.reveal').forEach(node => { if (node.getBoundingClientRect().top < innerHeight) node.classList.add('in-view'); else revealer.observe(node); });
    document.querySelectorAll('.kb').forEach(node => revealer.observe(node));
    document.documentElement.classList.add('motion-ready');
  }

  // Background videos (as on Reef): wide cut on desktop, vertical on phones, downloaded whole after the page has
  // loaded, paused off screen and behind dialogs; nothing loads with reduced motion or Save-Data.
  const saveData = navigator.connection && navigator.connection.saveData;
  const phone = matchMedia('(max-width: 800px)');
  const files = {};
  const download = url => files[url] || (files[url] = fetch(url, { priority: 'low' })
    .then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); })
    .then(blob => URL.createObjectURL(blob))
    .catch(error => { delete files[url]; throw error; }));
  const loaded = new Promise(ok => document.readyState === 'complete' ? ok() : addEventListener('load', ok, { once: true }))
    .then(() => new Promise(ok => setTimeout(ok, 300)));
  const players = [];
  function loopVideo(video, ext, after, ahead) {
    if (!video) return Promise.resolve();
    let visible = false, wanted = '';
    const source = () => (phone.matches ? video.dataset.mobile : video.dataset.desktop) + ext;
    const play = () => {
      if (!visible || !video.getAttribute('src') || document.querySelector('dialog[open]')) return;
      const p = video.play(); if (p) p.catch(() => {});
    };
    let doneLoading;
    const finished = new Promise(ok => { doneLoading = ok; });
    const load = () => {
      const url = source();
      if (wanted === url) return;
      wanted = url;
      after.then(() => download(url)).then(blobUrl => {
        if (wanted !== url) return;
        video.classList.remove('is-playing');
        video.src = blobUrl; play();
      }).catch(() => { if (wanted === url) wanted = ''; }).finally(doneLoading);
    };
    video.addEventListener('playing', () => video.classList.add('is-playing'));
    const box = video.parentElement;
    const near = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) load(); else if (!wanted) doneLoading(); }, { rootMargin: ahead });
    near.observe(box);
    const seen = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) play(); else video.pause(); });
    seen.observe(box);
    phone.addEventListener('change', () => { if (wanted) { wanted = ''; load(); } });
    players.push({ video, play });
    return finished;
  }
  document.addEventListener('dh:dialog', () => players.forEach(({ video, play }) => {
    if (document.querySelector('dialog[open]')) video.pause(); else play();
  }));
  if ('IntersectionObserver' in window && !saveData && !reduce) {
    const probe = document.createElement('video');
    const ext = probe.canPlayType('video/mp4; codecs="hvc1.1.6.L120.90"') === 'probably' ? '.hevc.mp4' : '.mp4';
    const hero = loopVideo(document.querySelector('.hero-video'), ext, loaded, '0px');
    const later = Promise.all([loaded, hero]);
    loopVideo(document.querySelector('.interlude-video'), ext, later, '150% 0px');
    loopVideo(document.querySelector('.build-video'), ext, later, '150% 0px');
    loopVideo(document.querySelector('.drone-video'), '.mp4', later, '100% 0px');
  }
  if ('IntersectionObserver' in window) {
    const ahead = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.loading = 'eager'; ahead.unobserve(entry.target); }
    }), { rootMargin: '200% 0px' });
    document.querySelectorAll('main img[loading=lazy]').forEach(img => ahead.observe(img));
  }
  loaded.then(() => setTimeout(warmForm, 2500));

  // villa photos: thumbnails swap the main image
  const main = el('villa-main');
  document.querySelectorAll('.thumbs button').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('.thumbs button').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
    const k = button.dataset.src;
    main.style.opacity = '0';
    const next = new Image();
    next.onload = next.onerror = () => {
      main.srcset = `assets/${k}.webp 1000w, assets/${k}-2x.webp 2000w`;
      main.src = `assets/${k}.webp`; main.alt = button.dataset.alt;
      main.style.opacity = '1';
    };
    next.src = `assets/${k}.webp`;
  }));

  // lightbox: the hotel gallery, and the floor plan on its own
  const box = el('lightbox'), big = el('lightbox-image');
  let list = [], shown = 0;
  const show = i => {
    shown = (i + list.length) % list.length;
    big.src = list[shown].src; big.alt = list[shown].alt;
    el('lightbox-count').textContent = list.length > 1 ? `${shown + 1} / ${list.length} · ${text('Visualisation', 'Визуализация')}` : list[shown].alt;
    box.querySelectorAll('.lightbox-prev,.lightbox-next').forEach(b => { b.hidden = list.length < 2; });
  };
  const shots = [...document.querySelectorAll('.resort-gallery [data-gallery]')];
  const resort = shots.map(b => { const img = b.querySelector('img'); return { src: img.srcset.split(',').pop().trim().split(' ')[0], alt: img.alt }; });
  shots.forEach((button, i) => button.addEventListener('click', () => { list = resort; show(i); openDialog(box, button); }));
  document.querySelectorAll('[data-gallery-one]').forEach(button => button.addEventListener('click', () => {
    list = [{ src: button.dataset.galleryOne, alt: button.dataset.alt }]; show(0); openDialog(box, button);
  }));
  box.querySelector('.lightbox-prev').addEventListener('click', () => show(shown - 1));
  box.querySelector('.lightbox-next').addEventListener('click', () => show(shown + 1));
  box.addEventListener('click', event => { if (event.target === box || event.target.tagName === 'FIGURE') box.close(); });
  box.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') show(shown - 1);
    if (event.key === 'ArrowRight') show(shown + 1);
  });
  let touchX = null;
  box.addEventListener('touchstart', event => { touchX = event.touches[0].clientX; }, { passive: true });
  box.addEventListener('touchend', event => {
    if (touchX === null) return;
    const dx = event.changedTouches[0].clientX - touchX;
    if (Math.abs(dx) > 50 && list.length > 1) show(shown + (dx < 0 ? 1 : -1));
    touchX = null;
  }, { passive: true });

  // project overview video: YouTube loads only on click
  document.querySelectorAll('[data-yt]').forEach(button => button.addEventListener('click', () => {
    const frame = document.createElement('iframe');
    frame.src = `https://www.youtube-nocookie.com/embed/${button.dataset.yt}?autoplay=1&rel=0&playsinline=1`;
    frame.title = text('Desa Harmonis II, brief project overview', 'Desa Harmonis II, коротко о проекте');
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    const wrap = document.createElement('div');
    wrap.className = 'yt'; wrap.append(frame);
    button.replaceWith(wrap);
  }, { once: true }));
})();
