/**
 * Experimental public-page motion layer (isolated for instant one-step undo/removal).
 * Implements 13 GPU-composited animations on /tip and /konten:
 * 1. Button press (spring detent)
 * 2. Tab indicator (sliding liquid-glass pill)
 * 3. Number counter (interruptible rolling odometer)
 * 4. Expanding cards (smooth grid-rows accordion)
 * 5. Magnetic buttons (fine-pointer cursor pull)
 * 6. Mouse spotlight (radial glass specular tracker)
 * 7. Icon morphing (SVG rotate/stroke/crossfade)
 * 8. Expanding buttons (animated pill label/icon reveal)
 * 9. Slide direction (directional view transitions)
 * 10. Animated sorting (true FLIP reorder)
 * 11. Interruptible animations (WAAPI mid-flight retargeting)
 * 12. Animated undo (shrinking-bar Undo toast + Ctrl/Cmd+Z)
 */

export const PUBLIC_MOTION_CSS = String.raw`
/* ---------- 1. Button Press (Spring Tactile Detent) ---------- */
.btn,.w-cta,.w-chip,.chip,.promo-btn,.step-btn,.rate-btn,.pkg,.toggle-card,.ki,.pm-sort-btn,.pm-clear-chip,.pm-undo-btn{
  transition:transform .26s cubic-bezier(.22,1.35,.36,1),background-color .18s ease,border-color .18s ease,box-shadow .22s ease,color .18s ease,opacity .18s ease !important;
  will-change:transform;
}
.btn:active:not(:disabled),.w-cta:active:not(:disabled),.w-chip:active:not(:disabled),.chip:active:not(:disabled),.promo-btn:active:not(:disabled),.step-btn:active:not(:disabled),.rate-btn:active:not(:disabled),.pkg:active:not(:disabled),.toggle-card:active:not(:disabled),.ki:active,.pm-sort-btn:active,.pm-clear-chip:active,.pm-undo-btn:active{
  transform:translate3d(var(--pm-mx,0px),var(--pm-my,0px),0) scale(.945) !important;
  transition-duration:75ms !important;
  transition-timing-function:cubic-bezier(.2,0,.2,1) !important;
}

/* ---------- 2. Tab Indicator (Sliding Liquid-Glass Pill) ---------- */
.seg{position:relative;overflow:hidden}
.seg > button{position:relative;z-index:2;background:transparent !important;box-shadow:none !important}
.seg > button.on{background:transparent !important;box-shadow:none !important;color:#111112}
.seg.pm-no-ind > button.on{background:#F5F5F5 !important;color:#111112}
.pm-seg-ind{
  position:absolute;
  top:4px;
  bottom:4px;
  left:0;
  border-radius:10px;
  background:linear-gradient(160deg,#FFFFFF 0%,#ECECEF 70%,#DADADE 100%);
  box-shadow:0 1px 0 rgba(255,255,255,.9) inset,0 4px 12px -4px rgba(0,0,0,.45);
  z-index:1;
  pointer-events:none;
  transform:translate3d(var(--pm-ix,4px),0,0);
  width:var(--pm-iw,0px);
  opacity:0;
  transition:transform .34s cubic-bezier(.22,1.18,.36,1),width .34s cubic-bezier(.22,1.18,.36,1),opacity .18s ease;
}
.pm-seg-ind.ready{opacity:1}

/* ---------- 4. Expanding Cards (Smooth Accordion) ---------- */
.pm-acc-head{
  display:flex;align-items:center;justify-content:space-between;gap:10px;
  width:100%;border:0;background:transparent;color:inherit;padding:0;cursor:pointer;text-align:left;
}
.pm-acc-head b{font:700 11.5px Outfit,sans-serif;letter-spacing:.04em;text-transform:uppercase;color:#B8B8BE}
.pm-acc-body{
  display:grid;grid-template-rows:0fr;opacity:0;
  transition:grid-template-rows .3s cubic-bezier(.22,1,.36,1),opacity .22s ease,margin-top .26s ease;
  margin-top:0;
}
.pm-acc-body > div{overflow:hidden;min-height:0}
.pm-acc.open .pm-acc-body{grid-template-rows:1fr;opacity:1;margin-top:8px}
.pm-acc .pm-chev{
  width:16px;height:16px;color:#9A9AA0;flex-shrink:0;
  transition:transform .28s cubic-bezier(.22,1.15,.36,1),color .18s ease;
}
.pm-acc.open .pm-chev{transform:rotate(180deg);color:#F2F2F2}

/* ---------- 5. Magnetic Buttons ---------- */
.pm-mag{
  transform:translate3d(var(--pm-mx,0px),var(--pm-my,0px),0);
}
.pm-mag.pm-mag-on{
  transition:transform .14s cubic-bezier(.2,.8,.2,1),background-color .18s ease,border-color .18s ease,box-shadow .22s ease !important;
}

/* ---------- 6. Mouse Spotlight (Glass Specular Tracker) ---------- */
.pm-spot{position:relative;overflow:hidden}
.pm-spot::after{
  content:'';
  position:absolute;
  inset:0;
  border-radius:inherit;
  pointer-events:none;
  z-index:0;
  opacity:var(--pm-so,0);
  background:radial-gradient(240px circle at var(--pm-sx,50%) var(--pm-sy,50%),rgba(255,255,255,.115),rgba(255,255,255,.035) 38%,transparent 72%);
  transition:opacity .28s ease;
}
.pm-spot > *{position:relative;z-index:1}

/* ---------- 7. Icon Morphing ---------- */
.pm-ic{width:15px;height:15px;display:inline-block;flex-shrink:0;vertical-align:-2px;transition:transform .28s cubic-bezier(.22,1.25,.36,1),opacity .2s ease}
.pm-ic-plus{transition:transform .28s cubic-bezier(.22,1.3,.36,1)}
.pm-open .pm-ic-plus{transform:rotate(45deg)}
.pm-ic-arrow{transition:transform .26s cubic-bezier(.22,1.2,.36,1)}
.w-cta:hover .pm-ic-arrow,.btn:hover .pm-ic-arrow{transform:translateX(3px)}
.pm-ic-sort{transition:transform .28s cubic-bezier(.22,1.25,.36,1)}
.pm-desc .pm-ic-sort{transform:rotate(180deg)}
.pm-ic-check{stroke-dasharray:24;stroke-dashoffset:24;transition:stroke-dashoffset .32s cubic-bezier(.22,1,.36,1)}
.pm-done .pm-ic-check{stroke-dashoffset:0}

/* ---------- 8. Expanding Buttons ---------- */
.pm-exp-btn{
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  transition:padding .26s cubic-bezier(.22,1.15,.36,1),min-width .26s cubic-bezier(.22,1.15,.36,1),transform .24s cubic-bezier(.22,1.3,.36,1),background-color .2s ease,border-color .2s ease !important;
}
.pm-amt-row{display:flex;align-items:center;gap:8px;margin-top:10px}
.pm-amt-row > input{margin-top:0 !important;flex:1;min-width:0}
.pm-clear-chip{
  display:inline-flex;align-items:center;justify-content:center;gap:0;
  height:48px;width:0;padding:0;opacity:0;overflow:hidden;border-radius:14px;
  border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);
  color:#E6E6EA;font:700 12px Outfit,sans-serif;cursor:pointer;flex-shrink:0;pointer-events:none;
  transition:width .26s cubic-bezier(.22,1.15,.36,1),padding .26s cubic-bezier(.22,1.15,.36,1),gap .22s ease,opacity .18s ease,transform .22s cubic-bezier(.22,1.3,.36,1) !important;
}
.pm-clear-chip.show{width:auto;min-width:74px;padding:0 12px;gap:5px;opacity:1;pointer-events:auto}
.pm-clear-chip:hover{background:rgba(255,255,255,.12);border-color:rgba(255,255,255,.24)}

/* ---------- 10. Animated Sorting Bar ---------- */
.pm-sort-bar{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  margin-bottom:12px;flex-wrap:wrap;
}
.pm-sort-pills{
  display:inline-flex;align-items:center;gap:3px;padding:3px;border-radius:12px;
  background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.1);
}
.pm-sort-btn{
  display:inline-flex;align-items:center;gap:4px;border:0;background:transparent;
  color:#9A9AA0;font:700 11px Outfit,sans-serif;letter-spacing:.02em;
  padding:6px 10px;border-radius:9px;min-height:30px;cursor:pointer;white-space:nowrap;
}
.pm-sort-btn:hover{color:#E6E6EA}
.pm-sort-btn.on{background:#F5F5F5;color:#111112;box-shadow:0 2px 8px -2px rgba(0,0,0,.4)}

/* ---------- Animated Undo Toast ---------- */
.pm-undo{
  position:fixed;
  left:50%;
  bottom:max(20px,env(safe-area-inset-bottom));
  transform:translate3d(-50%,26px,0) scale(.94);
  opacity:0;
  pointer-events:none;
  z-index:90;
  min-width:min(360px,calc(100vw - 28px));
  max-width:calc(100vw - 28px);
  overflow:hidden;
  border-radius:16px;
  background:linear-gradient(160deg,rgba(42,42,46,.92),rgba(20,20,22,.96));
  backdrop-filter:blur(14px) saturate(140%);
  -webkit-backdrop-filter:blur(14px) saturate(140%);
  border:1px solid rgba(255,255,255,.16);
  box-shadow:0 1px 0 rgba(255,255,255,.22) inset,0 18px 42px -12px rgba(0,0,0,.85);
  transition:transform .34s cubic-bezier(.22,1.25,.36,1),opacity .22s ease;
}
.pm-undo.show{
  transform:translate3d(-50%,0,0) scale(1);
  opacity:1;
  pointer-events:auto;
}
.pm-undo-row{
  display:flex;align-items:center;justify-content:space-between;gap:12px;
  padding:11px 12px 13px 15px;
}
.pm-undo-msg{font:600 13px 'Plus Jakarta Sans',sans-serif;color:#EAEAEF;flex:1;min-width:0}
.pm-undo-btn{
  display:inline-flex;align-items:center;gap:5px;flex-shrink:0;
  border:0;border-radius:10px;padding:7px 12px;min-height:34px;
  background:#F5F5F5;color:#111112;font:700 12px Outfit,sans-serif;cursor:pointer;
}
.pm-undo-btn:hover{background:#FFFFFF}
.pm-undo-bar{
  position:absolute;left:0;right:0;bottom:0;height:2.5px;
  background:rgba(255,255,255,.82);
  transform-origin:left center;
  transform:scaleX(1);
}

/* ---------- Reduced Motion Safety ---------- */
@media(prefers-reduced-motion:reduce){
  .pm-seg-ind,.pm-acc-body,.pm-chev,.pm-ic,.pm-clear-chip,.pm-undo,.pm-mag,.pm-spot::after{
    transition:none !important;
  }
  .btn:active,.w-cta:active,.w-chip:active,.chip:active,.promo-btn:active,.ki:active{
    transform:none !important;
  }
}
`;

export const PUBLIC_MOTION_JS = String.raw`
(function(){
  if(window.__pmInit) return;
  window.__pmInit = true;
  const reduceMotion = () => {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch(e){ return false; }
  };
  const finePointer = () => {
    try { return window.matchMedia('(pointer: fine) and (hover: hover)').matches; } catch(e){ return false; }
  };

  /* ---------- 2. Sliding Tab Indicator ---------- */
  function syncSeg(seg, instant){
    if(!seg) return;
    const active = seg.querySelector(':scope > button.on');
    let ind = seg.querySelector(':scope > .pm-seg-ind');
    if(!ind){
      ind = document.createElement('span');
      ind.className = 'pm-seg-ind';
      ind.setAttribute('aria-hidden', 'true');
      seg.insertBefore(ind, seg.firstChild);
    }
    if(!active || seg.offsetParent === null){
      ind.classList.remove('ready');
      return;
    }
    const x = active.offsetLeft;
    const w = active.offsetWidth;
    if(w <= 0){ ind.classList.remove('ready'); return; }
    if(instant){
      const oldT = ind.style.transition;
      ind.style.transition = 'none';
      ind.style.setProperty('--pm-ix', x + 'px');
      ind.style.setProperty('--pm-iw', w + 'px');
      ind.classList.add('ready');
      void ind.offsetWidth;
      ind.style.transition = oldT;
    } else {
      ind.style.setProperty('--pm-ix', x + 'px');
      ind.style.setProperty('--pm-iw', w + 'px');
      ind.classList.add('ready');
    }
  }
  function syncAllSegs(instant){
    document.querySelectorAll('.seg').forEach(s => syncSeg(s, instant));
  }
  window.pmSyncSegs = syncAllSegs;

  const segObs = new MutationObserver(() => {
    requestAnimationFrame(() => syncAllSegs(false));
  });
  segObs.observe(document.body, { childList:true, subtree:true, attributes:true, attributeFilter:['class'] });
  window.addEventListener('resize', () => syncAllSegs(true));
  document.addEventListener('click', e => {
    const b = e.target && e.target.closest ? e.target.closest('.seg > button') : null;
    if(b) requestAnimationFrame(() => syncSeg(b.parentElement, false));
  }, true);
  setTimeout(() => syncAllSegs(true), 60);

  /* ---------- 3. Interruptible Number Counter ---------- */
  const rollState = new WeakMap();
  window.pmRollNumber = function(el, target, formatFn, ms){
    if(!el) return;
    const to = Number(target) || 0;
    const fmt = formatFn || (n => 'Rp ' + Math.round(n).toLocaleString('id-ID'));
    const prev = rollState.get(el);
    if(prev && prev.raf) cancelAnimationFrame(prev.raf);
    const from = prev && isFinite(prev.cur) ? prev.cur : to;
    if(reduceMotion() || Math.abs(to - from) < 1){
      el.textContent = fmt(to);
      rollState.set(el, { cur: to, raf: 0 });
      return;
    }
    const dur = ms || 380;
    const t0 = performance.now();
    const st = { cur: from, raf: 0 };
    rollState.set(el, st);
    const step = now => {
      const p = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - p, 3);
      const val = from + (to - from) * e;
      st.cur = val;
      el.textContent = fmt(p >= 1 ? to : val);
      if(p < 1) st.raf = requestAnimationFrame(step);
      else { st.cur = to; st.raf = 0; }
    };
    st.raf = requestAnimationFrame(step);
  };
  const numMemory = new Map();
  window.pmRollRemember = function(key, el, target, formatFn){
    if(!el) return;
    const to = Number(target) || 0;
    const prev = numMemory.has(key) ? numMemory.get(key) : to;
    numMemory.set(key, to);
    if(prev !== to && !reduceMotion()){
      rollState.set(el, { cur: prev, raf: 0 });
      window.pmRollNumber(el, to, formatFn, 400);
    } else {
      el.textContent = (formatFn || (n => 'Rp ' + Math.round(n).toLocaleString('id-ID')))(to);
      rollState.set(el, { cur: to, raf: 0 });
    }
  };

  /* ---------- 5. Magnetic Buttons & 6. Mouse Spotlight ---------- */
  const SPOT_SEL = '.card,.q-card,.ki,.pkg,.rate-btn,.toggle-card,.promo,.t-card,.limits-box,.item';
  const MAG_SEL = '.w-cta,.w-chip,.btn:not(:disabled),.promo-btn,.brand-btn,.pm-sort-btn';

  if(finePointer()){
    let activeMag = null;
    let activeSpot = null;
    let spotRaf = 0, lastE = null;

    const flushSpot = () => {
      spotRaf = 0;
      if(!lastE) return;
      const e = lastE;
      // Spotlight
      const sp = e.target && e.target.closest ? e.target.closest(SPOT_SEL) : null;
      if(activeSpot && activeSpot !== sp){
        activeSpot.style.setProperty('--pm-so', '0');
        activeSpot = null;
      }
      if(sp){
        sp.classList.add('pm-spot');
        const r = sp.getBoundingClientRect();
        sp.style.setProperty('--pm-sx', (e.clientX - r.left) + 'px');
        sp.style.setProperty('--pm-sy', (e.clientY - r.top) + 'px');
        sp.style.setProperty('--pm-so', '1');
        activeSpot = sp;
      }
      // Magnetic pull
      if(!reduceMotion()){
        const mg = e.target && e.target.closest ? e.target.closest(MAG_SEL) : null;
        if(activeMag && activeMag !== mg){
          activeMag.style.setProperty('--pm-mx', '0px');
          activeMag.style.setProperty('--pm-my', '0px');
          activeMag.classList.remove('pm-mag-on');
          activeMag = null;
        }
        if(mg && !mg.disabled && mg.offsetWidth < 460){
          mg.classList.add('pm-mag', 'pm-mag-on');
          const r = mg.getBoundingClientRect();
          const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
          const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
          const mx = Math.max(-6, Math.min(6, dx * 5.2));
          const my = Math.max(-4.5, Math.min(4.5, dy * 4.2));
          mg.style.setProperty('--pm-mx', mx.toFixed(2) + 'px');
          mg.style.setProperty('--pm-my', my.toFixed(2) + 'px');
          activeMag = mg;
        }
      }
    };

    document.addEventListener('pointermove', e => {
      if(e.pointerType !== 'mouse') return;
      lastE = e;
      if(!spotRaf) spotRaf = requestAnimationFrame(flushSpot);
    }, { passive:true });

    document.addEventListener('pointerleave', () => {
      if(activeSpot){ activeSpot.style.setProperty('--pm-so', '0'); activeSpot = null; }
      if(activeMag){
        activeMag.style.setProperty('--pm-mx', '0px');
        activeMag.style.setProperty('--pm-my', '0px');
        activeMag.classList.remove('pm-mag-on');
        activeMag = null;
      }
    }, true);
  }

  /* ---------- 9 & 12. Interruptible Directional Slide ---------- */
  const slideAnims = new WeakMap();
  window.pmSlideView = function(el, dir){
    if(!el || reduceMotion() || typeof el.animate !== 'function') return;
    const prev = slideAnims.get(el);
    if(prev){ try { prev.cancel(); } catch(e){} }
    const fromX = dir === 'left' ? -28 : dir === 'right' ? 28 : 0;
    const fromY = dir === 'up' ? 18 : dir === 'down' ? -18 : 0;
    const anim = el.animate([
      { opacity: 0.01, transform: 'translate3d(' + fromX + 'px,' + fromY + 'px,0)' },
      { opacity: 1, transform: 'translate3d(0,0,0)' }
    ], { duration: 300, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'none' });
    slideAnims.set(el, anim);
    anim.onfinish = anim.oncancel = () => { if(slideAnims.get(el) === anim) slideAnims.delete(el); };
  };

  /* ---------- 10. Interruptible FLIP Reorder ---------- */
  const flipAnims = new WeakMap();
  window.pmFlipList = function(container, itemSelector, mutateFn){
    if(!container || typeof mutateFn !== 'function') return;
    const firstRects = new Map();
    container.querySelectorAll(itemSelector).forEach(el => {
      const id = el.dataset.cid || el.dataset.i || el.id;
      if(id) firstRects.set(id, el.getBoundingClientRect());
    });
    mutateFn();
    if(reduceMotion()) return;
    container.querySelectorAll(itemSelector).forEach(el => {
      const id = el.dataset.cid || el.dataset.i || el.id;
      const oldR = id ? firstRects.get(id) : null;
      if(!oldR || typeof el.animate !== 'function') return;
      const newR = el.getBoundingClientRect();
      const dx = oldR.left - newR.left;
      const dy = oldR.top - newR.top;
      if(Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      const prev = flipAnims.get(el);
      if(prev){ try { prev.cancel(); } catch(e){} }
      const anim = el.animate([
        { transform: 'translate3d(' + dx + 'px,' + dy + 'px,0)' },
        { transform: 'translate3d(0,0,0)' }
      ], { duration: 380, easing: 'cubic-bezier(.22,1.15,.36,1)' });
      flipAnims.set(el, anim);
      anim.onfinish = anim.oncancel = () => { if(flipAnims.get(el) === anim) flipAnims.delete(el); };
    });
  };

  /* ---------- Animated Undo Toast + Ctrl/Cmd+Z ---------- */
  let undoEl = null, undoMsg = null, undoBtn = null, undoBar = null;
  let undoStack = [], undoTimer = null, undoBarAnim = null;
  function ensureUndoDom(){
    if(undoEl) return;
    undoEl = document.createElement('div');
    undoEl.className = 'pm-undo';
    undoEl.id = 'pm-undo';
    undoEl.setAttribute('role', 'status');
    undoEl.innerHTML =
      '<div class="pm-undo-row">' +
        '<span class="pm-undo-msg"></span>' +
        '<button type="button" class="pm-undo-btn">' +
          '<svg class="pm-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>' +
          '<span class="pm-undo-lbl">Urungkan</span>' +
        '</button>' +
      '</div>' +
      '<div class="pm-undo-bar"></div>';
    document.body.appendChild(undoEl);
    undoMsg = undoEl.querySelector('.pm-undo-msg');
    undoBtn = undoEl.querySelector('.pm-undo-btn');
    undoBar = undoEl.querySelector('.pm-undo-bar');
    undoBtn.onclick = () => window.pmTriggerUndo();
    undoEl.addEventListener('pointerenter', () => {
      if(undoBarAnim){ try { undoBarAnim.pause(); } catch(e){} }
      clearTimeout(undoTimer);
    });
    undoEl.addEventListener('pointerleave', () => {
      if(!undoEl.classList.contains('show')) return;
      if(undoBarAnim){ try { undoBarAnim.play(); } catch(e){} }
      clearTimeout(undoTimer);
      undoTimer = setTimeout(hideUndo, 2500);
    });
  }
  function hideUndo(){
    clearTimeout(undoTimer);
    if(undoBarAnim){ try { undoBarAnim.cancel(); } catch(e){} undoBarAnim = null; }
    if(undoEl) undoEl.classList.remove('show');
  }
  window.pmPushUndo = function(label, fn, btnText){
    if(typeof fn !== 'function') return;
    ensureUndoDom();
    undoStack.push({ label, fn });
    if(undoStack.length > 10) undoStack.shift();
    undoMsg.textContent = label;
    const lbl = undoEl.querySelector('.pm-undo-lbl');
    if(lbl) lbl.textContent = btnText || (document.documentElement.lang === 'en' ? 'Undo' : 'Urungkan');
    undoEl.classList.remove('show');
    void undoEl.offsetWidth;
    undoEl.classList.add('show');
    clearTimeout(undoTimer);
    if(undoBarAnim){ try { undoBarAnim.cancel(); } catch(e){} }
    if(typeof undoBar.animate === 'function' && !reduceMotion()){
      undoBarAnim = undoBar.animate(
        [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }],
        { duration: 5000, easing: 'linear', fill: 'forwards' }
      );
    } else {
      undoBar.style.transform = 'scaleX(1)';
    }
    undoTimer = setTimeout(hideUndo, 5000);
  };
  window.pmTriggerUndo = function(){
    const entry = undoStack.pop();
    hideUndo();
    if(!entry) return false;
    try { entry.fn(); } catch(e){}
    return true;
  };
  document.addEventListener('keydown', e => {
    const tag = (e.target && e.target.tagName || '').toLowerCase();
    if(tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && undoStack.length){
      e.preventDefault();
      window.pmTriggerUndo();
    }
  });
})();
`;
