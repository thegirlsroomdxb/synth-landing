/* The Synth Studio — outreach landing page
   Shared behaviour: nav state, reveal-on-scroll, scroll-scrubbed week hero,
   real-builds theatre, speed timeline, code morph.
   No dependencies. Engine ported from the iGaming draft (adaptive-chase pattern). */

(function () {
  'use strict';

  var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var capture = location.search.indexOf('capture') !== -1; /* freeze motion for screenshots */
  if (capture) document.documentElement.classList.add('capture');
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  /* data saver / very slow networks get posters, never video */
  var conn = navigator.connection || {};
  var leanData = !!conn.saveData || conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g';

  /* the theatre waits for the hero fetch before it spends bandwidth */
  var heroReadyResolve;
  window.__heroReady = new Promise(function (r) { heroReadyResolve = r; });

  /* ---------- nav ---------- */

  var nav = document.querySelector('.nav');
  function navState() {
    if (!nav) return;
    var scrubEl = document.querySelector('.scrub');
    var heroEl = document.querySelector('.page-hero');
    var threshold = scrubEl ? scrubEl.offsetHeight - innerHeight * 1.05
                  : heroEl ? heroEl.offsetHeight - 90
                  : innerHeight * 0.2;
    nav.classList.toggle('solid', scrollY > Math.max(threshold, 60));
  }
  addEventListener('scroll', navState, { passive: true });
  navState();

  /* ---------- reveal on scroll ---------- */

  if (!reduced && !capture && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.14 });
    document.querySelectorAll('.reveal').forEach(function (el) { io.observe(el); });
  } else {
    document.querySelectorAll('.reveal').forEach(function (el) { el.classList.add('in'); });
  }

  /* ---------- scroll-scrubbed week hero ----------
     Scroll position, not time, drives the video. All-intra encode makes
     currentTime seeks cheap in both directions. Falls back to the static
     hero on reduced motion or load failure. */

  var scrub = document.querySelector('.scrub');
  if (!scrub) { heroReadyResolve(); }
  if (scrub) {
    var stageWords = [].slice.call(document.querySelectorAll('.stage-word > span'));
    var stageLines = [].slice.call(document.querySelectorAll('.stage-line > span'));
    var hint = document.querySelector('.scrub-hint');
    var sv = document.getElementById('scrubVideo');

    var swapToFallback = function () {
      var tpl = document.getElementById('fallbackHero');
      if (tpl && scrub.parentNode) scrub.replaceWith(tpl.content.cloneNode(true));
      navState();
      heroReadyResolve();
    };

    if (reduced || !sv) {
      swapToFallback();
    } else {
      var svDur = 0, sTarget = 0, sCur = -1; /* -1 forces a seek on frame 1 */

      /* portrait phones get a dedicated 9:16 crop — the 16:9 encodes upscale
         ~5x under object-fit:cover on portrait screens and look soft. The
         pick is re-evaluated on resize because resizable panes and rotated
         tablets can load narrow and widen later (a stuck portrait source
         renders hugely zoomed on a wide window).
         Markup ships preload="none" so reduced-motion visitors never pay for
         the video; this motion path opts back in and starts the fetch. */
      var srcEl = sv.querySelector('source');
      var pickSrc = function () {
        if (innerHeight > innerWidth) return 'assets/week_scrub_portrait.mp4';
        return innerWidth < 1000 ? 'assets/week_scrub_960.mp4' : 'assets/week_scrub_1440.mp4';
      };
      var curSrc = pickSrc();
      if (srcEl) srcEl.src = curSrc;
      sv.preload = 'auto';
      sv.load();
      sv.pause();
      var srcTimer;
      addEventListener('resize', function () {
        clearTimeout(srcTimer);
        srcTimer = setTimeout(function () {
          var want = pickSrc();
          if (want === curSrc || !srcEl) return;
          curSrc = want;
          svDur = 0; /* chase loop re-seeks once new metadata lands */
          srcEl.src = want;
          sv.load();
          sv.pause();
        }, 280);
      }, { passive: true });
      sv.addEventListener('loadedmetadata', function () { svDur = sv.duration; });
      sv.addEventListener('canplaythrough', function () { heroReadyResolve(); });
      setTimeout(heroReadyResolve, 9000); /* a stalled hero never blocks the theatre */
      /* fallback policy: real decode/network errors swap immediately; a slow
         network gets patience. readyState 0 at 6s only swaps if the fetch is
         idle; an active load gets one 8s extension before giving up. */
      sv.addEventListener('error', swapToFallback);
      var svSrcEl = sv.querySelector('source');
      if (svSrcEl) svSrcEl.addEventListener('error', swapToFallback);
      setTimeout(function () {
        if (sv.readyState !== 0) return;
        if (sv.networkState === 2) {
          setTimeout(function () { if (sv.readyState === 0) swapToFallback(); }, 8000);
        } else {
          swapToFallback();
        }
      }, 6000);

      /* text choreography: the header holds the opening beat, then the three
         KPIs take over one by one as the main statement */
      var topline = document.querySelector('.hero-topline');
      var stages = [
        [0.00, 0], /* header only, storm builds  */
        [0.16, 1], /* days, not quarters.        */
        [0.46, 2], /* without the overhead.      */
        [0.76, 3]  /* built around you.          */
      ];
      var liveStage = -1;
      var setStage = function (p) {
        var idx = 0;
        for (var i = 0; i < stages.length; i++) if (p >= stages[i][0]) idx = stages[i][1];
        if (topline) topline.classList.toggle('gone', p > 0.13);
        if (idx === liveStage) return;
        liveStage = idx;
        stageWords.forEach(function (w, i) { w.classList.toggle('live', i === idx); });
        stageLines.forEach(function (l, i) { l.classList.toggle('live', i === idx); });
      };

      var onScroll = function () {
        var total = scrub.offsetHeight - innerHeight;
        sTarget = total > 0 ? clamp01(-scrub.getBoundingClientRect().top / total) : 0;
      };
      addEventListener('scroll', onScroll, { passive: true });
      addEventListener('resize', onScroll, { passive: true });
      onScroll();

      /* ?capture=0.5 — deterministic state for screenshots: seek directly, no rAF loop */
      if (capture) {
        var cf = clamp01(parseFloat(location.search.split('capture=')[1]) || 0);
        var applyCap = function () {
          if (sv.duration) { try { sv.currentTime = cf * Math.max(sv.duration - 0.06, 0); } catch (e) {} }
          setStage(cf);
          if (hint) hint.classList.add('gone');
        };
        /* headless captures can't decode a seek in time — pin the matching stage still over the video */
        var capStill = cf < 0.30 ? 'stage_a_1600.jpg' : cf < 0.62 ? 'stage_b_1600.jpg' : cf < 0.90 ? 'stage_c_1600.jpg' : 'stage_d_1600.jpg';
        var capImg = document.createElement('img');
        capImg.src = 'assets/' + capStill;
        capImg.alt = '';
        capImg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;';
        sv.insertAdjacentElement('afterend', capImg);
        sv.addEventListener('loadedmetadata', applyCap);
        applyCap();
        /* pin to fixed pixels in capture mode so tall full-page windows stack naturally */
        scrub.style.height = '900px';
        var capStage = scrub.querySelector('.scrub-stage');
        if (capStage) capStage.style.height = '900px';
        var capTop = scrub.querySelector('.hero-topline');
        if (capTop) capTop.style.paddingTop = '120px';
      } else {

      /* self-test: ?scrubtest auto-scrolls and records currentTime samples */
      if (location.search.indexOf('scrubtest') !== -1) {
        var stLog = [], stT0 = null;
        (function stStep(ts) {
          if (stT0 === null) stT0 = ts;
          var el = (ts - stT0) / 4000;
          scrollTo(0, (scrub.offsetHeight - innerHeight) * Math.min(el, 1));
          dispatchEvent(new Event('scroll'));
          stLog.push(sv.currentTime.toFixed(2));
          if (el < 1.3) requestAnimationFrame(stStep);
          else {
            var d = document.createElement('div');
            d.id = 'scrubtest-result';
            d.style.display = 'none';
            d.textContent = 'SCRUBTEST:' + stLog.filter(function (_, i) { return i % 25 === 0; }).join(',') + '|dur:' + (svDur || 0).toFixed(2);
            document.body.appendChild(d);
          }
        })(performance.now());
      }

      (function scrubLoop() {
        var gap = sTarget - sCur;
        /* adaptive chase, tuned soft: sprint on flings, long glide on eases */
        sCur += gap * (Math.abs(gap) > 0.18 ? 0.26 : 0.115);
        if (Math.abs(gap) < 0.0006) sCur = sTarget;
        if (svDur && !sv.seeking && Math.abs(sCur * svDur - sv.currentTime) > 0.008) {
          try { sv.currentTime = clamp01(sCur) * Math.max(svDur - 0.06, 0); } catch (e) {}
        }
        var p = clamp01(sCur);
        setStage(p);
        if (hint) hint.classList.toggle('gone', p > 0.06);
        requestAnimationFrame(scrubLoop);
      })();
      }
    }
  }

  /* ---------- real-builds theatre ----------
     Two stacked <video> elements double-buffer the loops so iOS only ever
     holds two decoders; a styled card carries any build that has no capture
     yet (or when video is refused). Loading waits for the hero fetch. */

  var theatre = document.getElementById('theatre');
  if (theatre) {
    /* a build with src null renders as its styled card until a capture lands */
    var BUILDS = [
      {
        name: 'Trader DNA',
        url: 'traderdna.me',
        live: 'https://traderdna.me',
        desc: 'A trading journal platform with AI analysis. Journals, equity curve, and a coach that reads the trades.',
        chips: ['Live product', 'AI analysis', 'Custom build'],
        src: 'assets/show_tdna_1600.mp4', srcM: 'assets/show_tdna_960.mp4',
        poster: 'assets/show_tdna_poster.webp', dur: 10.2, durM: 6
      },
      {
        name: 'Red Rose',
        url: 'Red Rose · site and CRM',
        live: null,
        desc: 'Website and CRM for a Dubai executive search firm. Placements, pipeline and reminders in one place.',
        chips: ['Executive search', 'Site and CRM', 'Sample data'],
        src: 'assets/show_redrose_1600.mp4', srcM: 'assets/show_redrose_960.mp4',
        poster: 'assets/show_redrose_poster.webp', dur: 9.5, durM: 6.6
      },
      {
        name: 'The Girls Room',
        url: 'thegirlsroomdxb.com',
        live: 'https://thegirlsroomdxb.com',
        desc: 'Website, membership platform and CRM for a Dubai women’s network, with QR perks at the door.',
        chips: ['Live site', 'Membership platform', 'QR perks'],
        src: 'assets/show_tgr_1600.mp4', srcM: 'assets/show_tgr_960.mp4',
        poster: 'assets/show_tgr_poster.webp', dur: 11.75, durM: 7.5
      }
    ];

    var frameBody = document.getElementById('frameBody');
    var frameUrl = document.getElementById('frameUrl');
    var frameLive = document.getElementById('frameLive');
    var framePoster = document.getElementById('framePoster');
    var frameCard = document.getElementById('frameCard');
    var vids = [].slice.call(theatre.querySelectorAll('.frame-vid'));
    var tabs = [].slice.call(theatre.querySelectorAll('.t-tab'));

    var CARD_DUR = 6000;
    var cur = 0, ab = 0, slideStart = 0, slideDur = CARD_DUR;
    var visible = false, hoverHold = false, posterMode = reduced || leanData || capture;
    var armed = false; /* videos may not fetch until the hero has finished loading */
    var narrow = matchMedia('(max-width: 767px)').matches;

    if (frameBody) frameBody.style.touchAction = 'pan-y';

    var clearVids = function () {
      vids.forEach(function (v) {
        v.classList.remove('on');
        if (v.getAttribute('src')) {
          v.pause();
          v.removeAttribute('src'); /* releases the decoder on iOS */
          v.load();
        }
      });
    };

    var showCard = function (b) {
      var html = '<b>' + b.name + '</b><p>' + b.desc + '</p><span class="frame-chips">';
      b.chips.forEach(function (c) { html += '<span class="frame-chip">' + c + '</span>'; });
      if (b.nda) html += '<span class="frame-chip nda">Under NDA</span>';
      html += '</span>';
      frameCard.innerHTML = html;
      frameCard.hidden = false;
      framePoster.classList.remove('on');
      frameCard.classList.add('on');
    };

    var showPoster = function (b) {
      if (!b.poster) return showCard(b);
      framePoster.src = b.poster;
      framePoster.hidden = false;
      frameCard.classList.remove('on');
      framePoster.classList.add('on');
    };

    var render = function (i) {
      cur = (i + BUILDS.length) % BUILDS.length;
      var b = BUILDS[cur];
      slideStart = performance.now();
      slideDur = CARD_DUR;

      tabs.forEach(function (t, ti) {
        t.setAttribute('aria-selected', ti === cur ? 'true' : 'false');
        if (ti !== cur) t.style.setProperty('--p', 0);
      });
      frameUrl.textContent = b.url;
      if (b.live) { frameLive.href = b.live; frameLive.hidden = false; }
      else { frameLive.hidden = true; }

      var wanted = narrow ? (b.srcM || b.src) : b.src;
      if (wanted && !posterMode && armed) {
        slideDur = ((narrow ? (b.durM || b.dur) : b.dur) || 9) * 1000;
        var next = vids[1 - ab];
        var prev = vids[ab];
        var settled = false;
        next.muted = true; /* Safari drops the attribute's effect on dynamic sources */
        next.setAttribute('src', wanted);
        next.load();
        var onPlaying = function () {
          if (settled) return;
          settled = true;
          next.classList.add('on');
          frameCard.classList.remove('on');
          framePoster.classList.remove('on');
          setTimeout(function () {
            prev.classList.remove('on');
            if (prev.getAttribute('src')) { prev.pause(); prev.removeAttribute('src'); prev.load(); }
          }, 520);
          ab = 1 - ab;
          slideStart = performance.now();
        };
        next.addEventListener('playing', onPlaying, { once: true });
        next.addEventListener('ended', function () { if (visible && !hoverHold) render(cur + 1); }, { once: true });
        var p = next.play();
        if (p && p.catch) p.catch(function () {});
        setTimeout(function () {
          if (!settled) { /* no frames in 3s: this session gets posters */
            settled = true;
            posterMode = true;
            clearVids();
            showPoster(b);
            slideDur = CARD_DUR;
            slideStart = performance.now();
          }
        }, 3000);
        showPoster(b); /* poster sits under the video until it actually plays */
      } else {
        clearVids();
        if (b.poster) showPoster(b); else showCard(b);
      }
    };

    /* progress tick + auto-advance (a watchdog covers dropped 'ended' events) */
    if (!capture && !reduced) {
      (function tick() {
        if (visible && !document.hidden) {
          var p = clamp01((performance.now() - slideStart) / slideDur);
          tabs[cur].style.setProperty('--p', p.toFixed(4));
          if (p >= 1 && !hoverHold) render(cur + 1);
        }
        requestAnimationFrame(tick);
      })();
    } else {
      tabs.forEach(function (t) { t.style.setProperty('--p', 0); });
    }

    tabs.forEach(function (t, ti) {
      t.addEventListener('click', function () { render(ti); });
    });

    /* the cycle always advances on its own: a resting cursor must not stall
       it (viewers park the mouse on the frame). Only keyboard focus holds. */
    theatre.addEventListener('focusin', function (e) {
      var kb = false;
      try { kb = e.target.matches(':focus-visible'); } catch (err) { kb = true; }
      if (kb) hoverHold = true;
    });
    theatre.addEventListener('focusout', function () { hoverHold = false; });

    /* swipe between builds; edge gutters stay clear of the webview back gesture */
    var swX = null, swY = null;
    frameBody.addEventListener('pointerdown', function (e) {
      swX = (e.clientX < 24 || e.clientX > innerWidth - 24) ? null : e.clientX;
      swY = e.clientY;
    });
    frameBody.addEventListener('pointerup', function (e) {
      if (swX === null) return;
      var dx = e.clientX - swX, dy = e.clientY - swY;
      if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(dy)) render(cur + (dx < 0 ? 1 : -1));
      swX = null;
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) vids.forEach(function (v) { if (v.getAttribute('src')) v.pause(); });
      else { var v = vids[ab]; if (v.getAttribute('src')) { var pp = v.play(); if (pp && pp.catch) pp.catch(function () {}); } }
    });

    if (!capture && 'IntersectionObserver' in window) {
      var tio = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          visible = e.isIntersecting;
          if (!visible) { vids.forEach(function (v) { if (v.getAttribute('src')) v.pause(); }); }
          else {
            slideStart = performance.now();
            var v = vids[ab];
            if (v.getAttribute('src')) { var pp = v.play(); if (pp && pp.catch) pp.catch(function () {}); }
          }
        });
      }, { threshold: 0.3 });
      tio.observe(theatre);

      /* approach: arm video loading only after the hero has what it needs */
      var aio = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (!e.isIntersecting) return;
          aio.disconnect();
          window.__heroReady.then(function () {
            armed = true;
            if (!posterMode && (BUILDS[cur].src || BUILDS[cur].srcM)) render(cur);
          });
        });
      }, { rootMargin: '100% 0px' });
      aio.observe(theatre);
    } else {
      visible = true;
      armed = !posterMode;
    }

    render(0);
  }

  /* ---------- speed timeline ---------- */

  var tl = document.getElementById('timeline');
  if (tl) {
    var tlFill = document.getElementById('tlFill');
    var tlStops = [].slice.call(tl.querySelectorAll('.tl-stops li'));
    var tlMarks = [0.05, 0.35, 0.6, 0.85];
    if (reduced || capture) {
      if (tlFill) tlFill.style.width = '100%';
      tlStops.forEach(function (s) { s.classList.add('lit'); });
    } else {
      var tlScroll = function () {
        var r = tl.getBoundingClientRect();
        var p = clamp01((innerHeight * 0.85 - r.top) / (r.height + innerHeight * 0.35));
        if (tlFill) tlFill.style.width = (p * 100).toFixed(2) + '%';
        tlStops.forEach(function (s, i) { s.classList.toggle('lit', p >= tlMarks[i]); });
      };
      addEventListener('scroll', tlScroll, { passive: true });
      addEventListener('resize', tlScroll, { passive: true });
      tlScroll();
    }
  }

  /* ---------- code morph: the lines type, the system assembles ---------- */

  var morph = document.getElementById('morph');
  if (morph) {
    var morphPre = document.getElementById('morphPre');
    var muRows = [].slice.call(morph.querySelectorAll('.mu-row'));
    var LINES = [
      'const lead = inbox.next();',
      'const reply = draft(lead, tone.yours);',
      'crm.assign(lead, bestFit(team));',
      'diary.hold(lead.slot);',
      'ping.owner(summary(lead));'
    ];
    if (reduced || capture) {
      morphPre.textContent = LINES.join('\n');
      muRows.forEach(function (r) { r.classList.add('on'); });
    } else {
      var caret = document.createElement('i');
      caret.className = 'caret';
      var typed = '';
      var typeAll = function () {
        var li = 0, ci = 0;
        (function step() {
          if (li >= LINES.length) return;
          typed += LINES[li][ci];
          ci++;
          if (ci >= LINES[li].length) {
            if (muRows[li]) muRows[li].classList.add('on');
            typed += '\n';
            li++; ci = 0;
            morphPre.textContent = typed;
            morphPre.appendChild(caret);
            setTimeout(step, 240);
            return;
          }
          morphPre.textContent = typed;
          morphPre.appendChild(caret);
          setTimeout(step, 14);
        })();
      };
      if ('IntersectionObserver' in window) {
        var mio = new IntersectionObserver(function (entries) {
          entries.forEach(function (e) {
            if (e.isIntersecting) { typeAll(); mio.disconnect(); }
          });
        }, { threshold: 0.35 });
        mio.observe(morph);
      } else {
        typeAll();
      }
    }
  }

  /* ---------- magnetic buttons (desktop pointers only) ---------- */

  if (!reduced && !capture && matchMedia('(pointer: fine)').matches) {
    document.querySelectorAll('.btn').forEach(function (b) {
      b.addEventListener('mousemove', function (e) {
        var r = b.getBoundingClientRect();
        var dx = (e.clientX - r.left - r.width / 2) / r.width;
        var dy = (e.clientY - r.top - r.height / 2) / r.height;
        b.style.transform = 'translate(' + (dx * 10).toFixed(1) + 'px,' + (dy * 7).toFixed(1) + 'px)';
      });
      b.addEventListener('mouseleave', function () { b.style.transform = ''; });
    });
  }

  /* ---------- aurora tint follows the section in view ---------- */

  if (!capture && 'IntersectionObserver' in window) {
    var zio = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) document.body.dataset.zone = e.target.id;
      });
    }, { threshold: 0.35 });
    ['proof', 'speed', 'difference', 'code', 'services', 'how', 'line', 'faq', 'call'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) zio.observe(el);
    });
  }

  /* ---------- footer year ---------- */

  var yr = document.getElementById('yr');
  if (yr) yr.textContent = new Date().getFullYear();
})();
