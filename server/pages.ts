/**
 * Standalone HTML pages served at /api/tip, /api/konten, and /api/overlay/{alert|goal|qr}
 * Direct port of tipstream backend/pages.py with local fonts & safe HTML escaping.
 */

import { PUBLIC_MOTION_CSS, PUBLIC_MOTION_JS } from './publicMotion.ts';

const FONTS = `<link rel="preload" href="/fonts/Outfit.ttf" as="font" type="font/ttf" crossorigin>
<link rel="preload" href="/fonts/PlusJakartaSans.ttf" as="font" type="font/ttf" crossorigin>
<style>
@font-face{font-family:'Outfit';src:url('/fonts/Outfit.ttf') format('truetype');font-weight:100 900;font-display:swap}
@font-face{font-family:'Plus Jakarta Sans';src:url('/fonts/PlusJakartaSans.ttf') format('truetype');font-weight:200 800;font-display:swap}
</style>`;

const COMMON_JS = String.raw`
const rp = n => 'Rp ' + Number(n||0).toLocaleString('id-ID');
const H = {left:'flex-start',center:'center',right:'flex-end'}, V = {top:'flex-start',center:'center',bottom:'flex-end'};
function align(c){ document.body.style.justifyContent = H[c.align_h] || 'center'; document.body.style.alignItems = V[c.align_v] || 'center'; }
const esc = s => String(s||'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeHex = (v, fb) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(v||'')) ? String(v) : fb;
const safeId = v => /^[a-zA-Z0-9_-]+$/.test(String(v||'')) ? String(v) : '';
const safeThumbUrl = c => {
  if(!c) return '';
  const td = String(c.thumbnail_data || '').trim();
  if(td && td.length <= 200000 && /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(td)) return td;
  const tid = safeId(c.thumbnail_id);
  return tid ? '/api/media/' + tid : '';
};
const safeThumbBg = c => { const u = safeThumbUrl(c); return u ? 'background-image:url(' + u + ')' : ''; };
let actx, uiNoise, uiSnd = { enabled: true, source: 'preset', preset: 'thock', sound_id: '', volume: 0.65 }, uiAudioMap = {};
const UI_PRESETS = { none:1, thock:1, glass:1, paper:1, matte:1, wood:1 };
function getAc(){
  try{
    const AC = window.AudioContext || window.webkitAudioContext;
    if(!AC) return null;
    if(!actx) actx = new AC();
    if(actx.state === 'suspended') actx.resume().catch(function(){});
    return actx;
  }catch(e){ return null; }
}
function getNoise(ac){
  if(uiNoise && uiNoise.sampleRate === ac.sampleRate) return uiNoise;
  const n = Math.floor(ac.sampleRate * 0.08), buf = ac.createBuffer(1, n, ac.sampleRate), ch = buf.getChannelData(0);
  for(let i = 0; i < n; i++) ch[i] = Math.random() * 2 - 1;
  uiNoise = buf; return buf;
}
function setUiSnd(u){
  if(!u || typeof u !== 'object') return;
  const preset = UI_PRESETS[u.preset] ? u.preset : uiSnd.preset;
  const source = u.source === 'custom' ? 'custom' : u.source === 'preset' ? 'preset' : uiSnd.source;
  const sid = safeId(u.sound_id);
  const v = Number(u.volume);
  uiSnd = {
    enabled: typeof u.enabled === 'boolean' ? u.enabled : uiSnd.enabled,
    source: source,
    preset: preset,
    sound_id: sid,
    volume: isFinite(v) ? Math.max(0, Math.min(1, v)) : uiSnd.volume
  };
  if(uiSnd.source === 'custom' && uiSnd.sound_id){
    try{
      const src = '/api/media/' + uiSnd.sound_id;
      if(!uiAudioMap[src]){ const el = new Audio(src); el.preload = 'auto'; uiAudioMap[src] = el; }
    }catch(e){}
  }
}
function playUiClick(){
  if(!uiSnd.enabled || uiSnd.volume <= 0.005) return;
  if(uiSnd.source === 'custom' && uiSnd.sound_id){
    try{
      const src = '/api/media/' + uiSnd.sound_id;
      let el = uiAudioMap[src];
      if(!el){ el = new Audio(src); uiAudioMap[src] = el; }
      el.pause(); el.currentTime = 0; el.volume = uiSnd.volume;
      el.play().catch(function(){});
      return;
    }catch(e){}
  }
  const p = uiSnd.preset;
  if(p === 'none') return;
  const ac = getAc(); if(!ac) return;
  const t = ac.currentTime, v = uiSnd.volume;
  const nHit = function(freq, q, dur, pk, type){
    const s = ac.createBufferSource(); s.buffer = getNoise(ac);
    const f = ac.createBiquadFilter(); f.type = type || 'bandpass';
    f.frequency.setValueAtTime(freq, t); f.Q.setValueAtTime(q, t);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(pk * v, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(ac.destination);
    s.start(t); s.stop(t + dur + 0.01);
  };
  const bHit = function(f0, f1, dur, pk, wave){
    const o = ac.createOscillator(); o.type = wave || 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(pk * v, t + 0.0025);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ac.destination);
    o.start(t); o.stop(t + dur + 0.012);
  };
  if(p === 'thock'){ bHit(165, 88, 0.052, 0.34, 'sine'); nHit(720, 2.0, 0.022, 0.22, 'bandpass'); }
  else if(p === 'glass'){ bHit(2150, 1980, 0.042, 0.09, 'sine'); bHit(3480, 3260, 0.026, 0.04, 'sine'); nHit(4200, 3.2, 0.012, 0.06, 'highpass'); }
  else if(p === 'paper'){ nHit(2600, 1.5, 0.015, 0.20, 'highpass'); bHit(320, 220, 0.018, 0.06, 'sine'); }
  else if(p === 'matte'){ bHit(290, 118, 0.042, 0.30, 'sine'); nHit(980, 1.1, 0.014, 0.08, 'lowpass'); }
  else if(p === 'wood'){ bHit(560, 380, 0.044, 0.18, 'triangle'); nHit(1180, 4.2, 0.024, 0.20, 'bandpass'); }
}
function tone(f0, f1, dur, vol, delay){
  try{
    const ac = getAc(); if(!ac) return;
    const t = ac.currentTime + (delay||0);
    const o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain();
    o.type='sine'; o2.type='triangle';
    o.frequency.setValueAtTime(f0,t); o.frequency.exponentialRampToValueAtTime(f1,t+dur*0.6);
    o2.frequency.setValueAtTime(f0*2,t); o2.frequency.exponentialRampToValueAtTime(f1*2,t+dur*0.6);
    const g2 = ac.createGain(); g2.gain.value = 0.18;
    g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(vol,t+0.008);
    g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(ac.destination);
    o.start(t); o2.start(t); o.stop(t+dur+0.02); o2.stop(t+dur+0.02);
  }catch(e){}
}
`;

const TIP_CSS = String.raw`
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
html{background:#141414;overflow-x:clip}
body{font-family:'Plus Jakarta Sans',sans-serif;color:#F2F2F2;min-height:100svh;background:#141414}
.ambient-bg{position:fixed;top:-15vh;left:-15vw;width:130vw;height:130vh;z-index:0;pointer-events:none;background-color:#141414;
background-image:
radial-gradient(64% 48% at 24% 14%,rgba(255,255,255,.075) 0%,rgba(255,255,255,.048) 18%,rgba(255,255,255,.028) 36%,rgba(255,255,255,.014) 56%,rgba(255,255,255,.005) 74%,transparent 92%),
radial-gradient(58% 46% at 84% 72%,rgba(220,220,226,.048) 0%,rgba(220,220,226,.026) 26%,rgba(220,220,226,.010) 52%,transparent 84%);
transform:translate3d(0,0,0)}
.dof-top,.dof-bot{position:fixed;left:0;right:0;pointer-events:none;z-index:20;opacity:0;transition:opacity .22s cubic-bezier(.22,1,.36,1);backdrop-filter:blur(7px) saturate(118%);-webkit-backdrop-filter:blur(7px) saturate(118%);transform:translate3d(0,0,0)}
.dof-top.on,.dof-bot.on{opacity:1}
.dof-top{top:0;height:66px;background:linear-gradient(to bottom,rgba(20,20,20,.58) 0%,rgba(20,20,20,.18) 54%,transparent 100%);
-webkit-mask-image:linear-gradient(to bottom,#000 0%,rgba(0,0,0,.62) 38%,rgba(0,0,0,.14) 74%,transparent 100%);
mask-image:linear-gradient(to bottom,#000 0%,rgba(0,0,0,.62) 38%,rgba(0,0,0,.14) 74%,transparent 100%)}
.dof-bot{bottom:0;height:74px;background:linear-gradient(to top,rgba(20,20,20,.58) 0%,rgba(20,20,20,.18) 52%,transparent 100%);
-webkit-mask-image:linear-gradient(to top,#000 0%,rgba(0,0,0,.68) 40%,rgba(0,0,0,.16) 76%,transparent 100%);
mask-image:linear-gradient(to top,#000 0%,rgba(0,0,0,.68) 40%,rgba(0,0,0,.16) 76%,transparent 100%)}
:focus-visible{outline:2px solid #DCDCE0;outline-offset:2px}
code,pre,.total,.kp,.kp-old,.kp-new,.pp,.dur-num,.timer,.total-val,.q-val{font-variant-numeric:slashed-zero tabular-nums}
.wrap{position:relative;z-index:1;max-width:960px;margin:0 auto;padding:22px 18px 80px;min-width:0}
.hidden{display:none !important}

/* Welcome */
.welcome{min-height:80svh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:30px 16px;isolation:isolate;will-change:transform,opacity;animation:rise .42s cubic-bezier(.22,1,.36,1) both}
.w-badge{display:inline-flex;gap:8px;align-items:center;font:600 12px 'Plus Jakarta Sans',sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#B5B5BA;border-bottom:1px solid #38383B;padding:0 0 8px;margin-bottom:22px;white-space:nowrap}
.dot{width:6px;height:6px;border-radius:9px;background:#F2F2F2;box-shadow:0 0 10px rgba(242,242,242,.55);animation:pulse 1.8s ease-in-out infinite}
@keyframes pulse{0%,100%{opacity:1;transform:scale3d(1,1,1)}50%{opacity:.4;transform:scale3d(.85,.85,1)}}
.w-title{font:700 clamp(40px,7.5vw,60px) Outfit,'Helvetica Neue',sans-serif;line-height:1.02;letter-spacing:-.035em;color:#F5F5F5;text-wrap:balance}
.w-sub{color:#A8A8AD;font-size:15.5px;font-weight:400;margin-top:14px;max-width:440px;line-height:1.6;text-wrap:balance}
.w-cta{margin-top:30px;border:0;border-radius:999px;padding:15px 46px;font:700 15px Outfit,'Helvetica Neue',sans-serif;letter-spacing:.01em;white-space:nowrap;background:linear-gradient(160deg,#FFFFFF 0%,#F3F3F5 36%,#E2E2E5 74%,#D3D3D7 100%);color:#111112;cursor:pointer;box-shadow:0 1px 0 rgba(255,255,255,.85) inset,0 -1px 0 rgba(0,0,0,.14) inset,0 12px 26px -8px rgba(255,255,255,.24),0 3px 10px rgba(0,0,0,.48);transition:transform .16s cubic-bezier(.22,1,.36,1),box-shadow .2s ease}
.w-cta:hover{box-shadow:0 1px 0 rgba(255,255,255,.95) inset,0 -1px 0 rgba(0,0,0,.14) inset,0 16px 32px -8px rgba(255,255,255,.30),0 4px 12px rgba(0,0,0,.52)}
.w-cta:active{transform:scale3d(.97,.97,1)}
.w-links{display:flex;flex-wrap:wrap;justify-content:center;gap:9px;margin-top:26px}
.w-chip{border:1px solid rgba(255,255,255,.14);background:linear-gradient(160deg,rgba(255,255,255,.075) 0%,rgba(255,255,255,.022) 100%);box-shadow:0 1px 0 rgba(255,255,255,.16) inset;color:#E0E0E3;border-radius:14px;padding:10px 16px;font:600 13px Outfit,'Helvetica Neue',sans-serif;white-space:nowrap;cursor:pointer;transition:border-color .16s,color .16s,background .16s,transform .14s}
.w-chip:hover{border-color:rgba(255,255,255,.28);color:#FFFFFF;background:linear-gradient(160deg,rgba(255,255,255,.13) 0%,rgba(255,255,255,.045) 100%)}

/* Nav */
.hub-nav{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:22px;padding-bottom:14px;border-bottom:1px solid #252527}
.brand-btn{border:0;background:transparent;color:#F5F5F5;font:700 22px Outfit,'Helvetica Neue',sans-serif;letter-spacing:-.03em;cursor:pointer;display:inline-flex;align-items:baseline;gap:10px;white-space:nowrap}
.brand-btn small{font:500 12px 'Plus Jakarta Sans',sans-serif;color:#919196;letter-spacing:.01em}
.seg{display:inline-flex;background:linear-gradient(180deg,rgba(255,255,255,.065) 0%,rgba(22,22,24,.72) 100%);backdrop-filter:blur(10px) saturate(130%);-webkit-backdrop-filter:blur(10px) saturate(130%);border:1px solid rgba(255,255,255,.12);box-shadow:0 1px 0 rgba(255,255,255,.16) inset;border-radius:14px;padding:4px;gap:4px;flex-wrap:wrap}
.seg button{border:0;background:transparent;color:#9C9CA1;font:700 13px Outfit,sans-serif;padding:9px 14px;border-radius:10px;white-space:nowrap;cursor:pointer;transition:background .16s,color .16s,box-shadow .16s}
.seg button.on{background:linear-gradient(160deg,#FFFFFF 0%,#E6E6E8 65%,#DCDCE0 100%);color:#111112;box-shadow:0 1px 0 rgba(255,255,255,.8) inset,0 4px 14px -4px rgba(255,255,255,.22)}
.seg.full{display:flex;width:100%;flex-wrap:nowrap}
.seg.full button{flex:1;padding:9px 10px}
.nav-right{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.lang-sw{display:inline-flex;background:rgba(255,255,255,.055);border:1px solid rgba(255,255,255,.12);box-shadow:0 1px 0 rgba(255,255,255,.14) inset;border-radius:999px;padding:3px;gap:2px;flex-shrink:0}
.lang-sw button{border:0;background:transparent;color:#9C9CA1;font:700 11px Outfit,sans-serif;letter-spacing:.04em;padding:5px 10px;border-radius:999px;min-height:28px;cursor:pointer;transition:background .15s,color .15s}
.lang-sw button.on{background:#F5F5F5;color:#111112}
@keyframes langPulse{0%,100%{opacity:.55}50%{opacity:1}}
.lang-sw button.loading{animation:langPulse .9s ease-in-out infinite}
.w-lang{position:absolute;top:18px;right:18px;z-index:5}
.consult-links{display:flex;flex-direction:column;gap:10px;margin-top:16px}
.consult-links .btn{margin-top:0}
@media(max-width:520px){
  .hub-nav .seg{width:100%;display:grid;grid-template-columns:repeat(3,1fr)}
  .hub-nav .seg button{padding:9px 6px;font-size:12.5px}
}

/* Cards & layout — GPU-budgeted smoked Liquid Glass (10px capped blur + specular bevel) */
.card{background:linear-gradient(158deg,rgba(255,255,255,.082) 0%,rgba(255,255,255,.030) 36%,rgba(24,24,26,.72) 70%,rgba(255,255,255,.038) 100%);backdrop-filter:blur(10px) saturate(130%);-webkit-backdrop-filter:blur(10px) saturate(130%);border:1px solid rgba(255,255,255,.12);border-radius:24px;padding:22px;box-shadow:0 1px 0 rgba(255,255,255,.20) inset,0 -1px 0 rgba(255,255,255,.035) inset,0 18px 40px -22px rgba(0,0,0,.78),0 2px 8px rgba(0,0,0,.28);contain:layout style;isolation:isolate;transform:translateZ(0);animation:rise .3s cubic-bezier(.22,1,.36,1) both}
.single{max-width:540px;margin:0 auto}
.wide-single{max-width:720px;margin:0 auto}
.grid2{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;align-items:start}
@media(min-width:820px){.grid2{grid-template-columns:minmax(0,1.02fr) minmax(0,.98fr)}}
.win-hdr{display:flex;align-items:baseline;justify-content:space-between;gap:10px;padding-bottom:12px;margin-bottom:16px;border-bottom:1px solid #272729;flex-wrap:wrap}
.win-title{font:700 19px Outfit,'Helvetica Neue',sans-serif;letter-spacing:-.025em;color:#F5F5F5}
.win-sub{font-size:12px;font-weight:500;color:#96969B;text-decoration:none}
@keyframes rise{from{opacity:0;transform:translate3d(0,14px,0)}to{opacity:1;transform:translate3d(0,0,0)}}

/* Form controls */
label{display:block;font-size:11.5px;font-weight:600;letter-spacing:.09em;text-transform:uppercase;color:#98989D;margin:15px 0 6px}
label:first-child{margin-top:0}
input,textarea{width:100%;background:rgba(12,12,14,.58);border:1px solid rgba(255,255,255,.11);box-shadow:0 1px 0 rgba(255,255,255,.06) inset,0 2px 6px rgba(0,0,0,.24) inset;border-radius:14px;color:#F2F2F2;
font:500 14.5px 'Plus Jakarta Sans',sans-serif;padding:12px 14px;transition:border-color .18s,background .18s}
input:focus,textarea:focus{border-color:rgba(255,255,255,.34);background:rgba(16,16,18,.78)}
textarea{resize:vertical;min-height:76px}
.hint{font-size:12px;font-weight:500;color:#95959A;margin-top:5px;line-height:1.45}
.row2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
@media(max-width:520px){.row2{grid-template-columns:1fr}}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chip{border:1px solid rgba(255,255,255,.14);background:linear-gradient(160deg,rgba(255,255,255,.07) 0%,rgba(255,255,255,.02) 100%);box-shadow:0 1px 0 rgba(255,255,255,.14) inset;color:#E6E6E8;border-radius:999px;padding:9px 14px;font:600 13.5px Outfit,sans-serif;white-space:nowrap;cursor:pointer;transition:background .15s,color .15s,border-color .15s,box-shadow .15s}
.chip.on{background:linear-gradient(160deg,#FFFFFF 0%,#E4E4E6 100%);color:#111112;border-color:#F2F2F2;box-shadow:0 1px 0 rgba(255,255,255,.85) inset,0 6px 16px -6px rgba(255,255,255,.22)}
.btn{width:100%;margin-top:18px;border:0;border-radius:999px;padding:15px 20px;font:700 15px Outfit,sans-serif;white-space:nowrap;cursor:pointer;
background:linear-gradient(160deg,#FFFFFF 0%,#F3F3F5 36%,#E2E2E5 74%,#D3D3D7 100%);color:#111112;box-shadow:0 1px 0 rgba(255,255,255,.85) inset,0 -1px 0 rgba(0,0,0,.14) inset,0 10px 24px -8px rgba(255,255,255,.22),0 3px 8px rgba(0,0,0,.44);transition:transform .14s cubic-bezier(.22,1,.36,1),box-shadow .18s}
.btn:hover:not(:disabled){box-shadow:0 1px 0 rgba(255,255,255,.95) inset,0 14px 28px -8px rgba(255,255,255,.28),0 4px 10px rgba(0,0,0,.48)}
.btn:active{transform:scale3d(.97,.97,1)} .btn:disabled{opacity:.45;cursor:not-allowed;box-shadow:none}
.btn.ghost{background:linear-gradient(160deg,rgba(255,255,255,.065) 0%,rgba(255,255,255,.018) 100%);color:#E6E6E8;border:1px solid rgba(255,255,255,.14);box-shadow:0 1px 0 rgba(255,255,255,.14) inset;margin-top:10px}
.btn.ghost:hover:not(:disabled){background:linear-gradient(160deg,rgba(255,255,255,.12) 0%,rgba(255,255,255,.04) 100%);border-color:rgba(255,255,255,.26);box-shadow:0 1px 0 rgba(255,255,255,.2) inset}
.btn.sm{padding:8px 14px;font-size:12.5px;margin-top:0;width:auto}
.err{color:#E4A5A5;font-size:13px;font-weight:500;margin-top:10px;min-height:16px}
.foot{text-align:center;color:#86868B;font-size:11.5px;font-weight:600;margin-top:26px;letter-spacing:.12em;text-transform:uppercase}

/* QR & states */
.qr{background:#FFFFFF;border-radius:20px;padding:14px;margin:8px auto 0;width:100%;max-width:290px;box-shadow:0 18px 36px -18px rgba(255,255,255,.14)}
.qr img{width:100%;display:block}
.total{font-family:Outfit,'Helvetica Neue',sans-serif;font-weight:700;font-size:34px;letter-spacing:-.03em;text-align:center;margin-top:16px;color:#F5F5F5}
.muted{color:#A0A0A5;font-size:13.5px;font-weight:500;text-align:center;line-height:1.5;margin-top:6px}
.timer{font:600 13.5px Outfit,sans-serif;text-align:center;margin-top:10px;color:#DADADE}
.state{text-align:center;padding:18px 0}
.ring{width:56px;height:56px;border-radius:99px;border:2px solid #3A3A3D;border-top-color:#F2F2F2;margin:8px auto 18px;will-change:transform;animation:spin 1s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.big{font:700 24px Outfit,'Helvetica Neue',sans-serif;letter-spacing:-.025em;margin-bottom:8px;color:#F5F5F5;text-wrap:balance}
.cnt{text-align:right;font-size:11.5px;font-weight:500;color:#919196;margin-top:5px}
.mhint{font-size:12px;font-weight:500;color:#C4B18C;margin-top:5px;display:none}
.pv{margin-top:16px}
.pvl{font-size:11.5px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:#96969B;margin-bottom:7px}
.pvb{padding:15px 16px;text-align:center;border:1px solid rgba(255,255,255,.16);box-shadow:0 12px 28px -18px rgba(0,0,0,.7)}
.pvb .a{font:800 24px Outfit,sans-serif;line-height:1;font-variant-numeric:slashed-zero tabular-nums}
.pvb .t{font:600 13.5px Outfit,sans-serif;margin-top:5px;line-height:1.35}
.pvb .m{font-size:12.5px;font-weight:500;opacity:.88;margin-top:5px;line-height:1.45;word-break:break-word;hanging-punctuation:first last}

/* Discount Banner & Content */
.promo{display:none;margin:0 0 16px;background:linear-gradient(135deg,rgba(42,42,45,.92) 0%,rgba(29,29,31,.9) 100%);border:1px solid rgba(255,255,255,.24);border-radius:18px;padding:13px 15px;align-items:center;gap:12px;isolation:isolate;box-shadow:0 12px 28px -18px rgba(255,255,255,.12);animation:rise .32s cubic-bezier(.22,1,.36,1) both}
.promo.show{display:flex}
.promo-body{flex:1;min-width:0}
.promo-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.promo-tag{display:inline-block;background:#F2F2F2;color:#111112;font:800 11.5px Outfit,sans-serif;letter-spacing:.03em;padding:3px 8px;border-radius:7px;text-transform:uppercase;white-space:nowrap}
.promo-title{font:800 14.5px Outfit,sans-serif;color:#F5F5F5}
.promo-desc{font-size:12px;font-weight:500;color:#B5B5BA;margin-top:3px;line-height:1.4}
.promo-btn{flex-shrink:0;border:0;border-radius:999px;padding:10px 18px;font:700 12.5px Outfit,'Helvetica Neue',sans-serif;white-space:nowrap;cursor:pointer;background:linear-gradient(135deg,#FFFFFF 0%,#E6E6E8 60%,#DCDCE0 100%);color:#111112;box-shadow:0 8px 20px -8px rgba(255,255,255,.16);transition:transform .14s cubic-bezier(.22,1,.36,1),box-shadow .18s}
.promo-btn:hover{box-shadow:0 10px 24px -8px rgba(255,255,255,.22)}
.promo-btn.claimed{background:#1F3124;color:#A5E0AE;border:1px solid #4A7253;box-shadow:0 8px 20px -8px rgba(74,175,98,.42)}
@media(max-width:480px){.promo{flex-direction:column;align-items:stretch}.promo-btn{width:100%}}
.ki{display:flex;gap:12px;align-items:center;padding:12px;margin:0 0 10px;border-radius:16px;width:100%;text-align:left;color:inherit;font:inherit;cursor:pointer;background:linear-gradient(160deg,rgba(255,255,255,.06) 0%,rgba(22,22,24,.68) 100%);border:1px solid rgba(255,255,255,.10);box-shadow:0 1px 0 rgba(255,255,255,.12) inset;contain:layout style;transition:border-color .16s,background .16s,transform .14s}
.ki:last-child{margin-bottom:0}
.ki:hover{background:linear-gradient(160deg,rgba(255,255,255,.10) 0%,rgba(34,34,36,.78) 100%);border-color:rgba(255,255,255,.22)}
.ki.disc{border-color:rgba(142,199,150,.44);box-shadow:0 8px 20px -16px rgba(102,190,118,.35)}
.kth{width:62px;height:62px;border-radius:12px;background:#212123 center/cover no-repeat;flex-shrink:0;border:1px solid rgba(255,255,255,.10)}
.kn{font:700 15px Outfit,sans-serif;line-height:1.25;color:#F4F4F5}
.kc{color:#9A9A9F;font-size:12px;font-weight:500;margin-top:3px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.kprice{margin-left:auto;text-align:right;flex-shrink:0;padding-left:8px}
.kp{font:800 14px Outfit,sans-serif;white-space:nowrap;color:#F2F2F2}
.kp-old{font:600 11.5px Outfit,sans-serif;color:#8A8A8F;text-decoration:line-through}
.kp-new{font:800 14px Outfit,sans-serif;color:#A2DDA9}
.ktag{display:inline-block;margin-top:3px;font:800 11px Outfit,sans-serif;color:#111112;background:#A2DDA9;padding:2px 6px;border-radius:6px;white-space:nowrap}
.khero{width:100%;aspect-ratio:16/9;border-radius:16px;background:#1D1D1F center/cover no-repeat;border:1px solid rgba(255,255,255,.12);margin-bottom:14px}

/* Custom Audio */
.queue-strip{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:16px}
@media(max-width:640px){.queue-strip{grid-template-columns:1fr}}
.q-card{background:linear-gradient(158deg,rgba(255,255,255,.075) 0%,rgba(24,24,26,.72) 100%);border:1px solid rgba(255,255,255,.11);box-shadow:0 1px 0 rgba(255,255,255,.16) inset;border-radius:18px;padding:13px 15px;min-width:0;contain:layout style}
.q-label{font-size:11.5px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:#96969B}
.q-val{font:800 19px Outfit,sans-serif;margin-top:3px;color:#F5F5F5}
.q-sub{font-size:12px;font-weight:500;color:#9C9CA1;margin-top:2px}
.q-dot{display:inline-block;width:7px;height:7px;border-radius:9px;background:#7ED48C;box-shadow:0 0 10px rgba(126,212,140,.7);margin-right:7px;vertical-align:middle}
.q-dot.off{background:#D98F8F;box-shadow:0 0 10px rgba(217,143,143,.65)}
.rating-row{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.rate-btn{border:1px solid rgba(255,255,255,.11);background:linear-gradient(160deg,rgba(255,255,255,.055) 0%,rgba(22,22,24,.66) 100%);box-shadow:0 1px 0 rgba(255,255,255,.10) inset;color:#E0E0E3;border-radius:14px;padding:11px 12px;font:700 13px Outfit,sans-serif;cursor:pointer;text-align:left;transition:border-color .15s,background .15s,box-shadow .15s}
.rate-btn small{display:block;font:500 11.5px 'Plus Jakarta Sans',sans-serif;color:#96969B;margin-top:2px}
.rate-btn.on{border-color:#F2F2F2;background:linear-gradient(160deg,#FFFFFF 0%,#E4E4E6 100%);color:#111112;box-shadow:0 1px 0 rgba(255,255,255,.85) inset,0 8px 20px -10px rgba(255,255,255,.22)}
.rate-btn.on small{color:#444447}
.rate-btn.nsfw.on{border-color:#D99A9A;background:linear-gradient(135deg,#331B1E 0%,#261417 100%);color:#F7DDDD;box-shadow:0 8px 22px -8px rgba(217,108,108,.48)}
.rate-btn.nsfw.on small{color:#D5A6A6}
.pkgs{display:grid;gap:9px}
.pkg{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;text-align:left;background:linear-gradient(160deg,rgba(255,255,255,.055) 0%,rgba(22,22,24,.66) 100%);border:1px solid rgba(255,255,255,.10);box-shadow:0 1px 0 rgba(255,255,255,.10) inset;border-radius:15px;padding:12px 14px;color:inherit;font:inherit;cursor:pointer;transition:border-color .15s,background .15s}
.pkg.on{border-color:rgba(255,255,255,.42);background:linear-gradient(160deg,rgba(255,255,255,.13) 0%,rgba(34,34,36,.78) 100%);box-shadow:0 1px 0 rgba(255,255,255,.24) inset}
.pn{font:800 14px Outfit,sans-serif;color:#F2F2F2}
.pd{font-size:12px;font-weight:500;color:#9C9CA1;margin-top:2px;line-height:1.4}
.pp{font:800 14.5px Outfit,sans-serif;white-space:nowrap;text-align:right;color:#F2F2F2}
.pp small{display:block;font:500 11.5px 'Plus Jakarta Sans',sans-serif;color:#919196}
.dur-row{display:flex;align-items:center;justify-content:space-between;gap:12px;background:rgba(16,16,18,.58);border:1px solid rgba(255,255,255,.10);box-shadow:0 1px 0 rgba(255,255,255,.08) inset;border-radius:15px;padding:9px 12px}
.dur-ctrl{display:flex;align-items:center;gap:10px}
.step-btn{width:34px;height:34px;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.07);color:#F2F2F2;font:800 17px Outfit,sans-serif;cursor:pointer}
.step-btn:disabled{opacity:.3;cursor:not-allowed}
.dur-num{font:800 17px Outfit,sans-serif;min-width:74px;text-align:center;color:#F5F5F5}
.dur-sub{font-size:11.5px;font-weight:500;color:#96969B}
.toggle-card{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;text-align:left;background:linear-gradient(160deg,rgba(255,255,255,.055) 0%,rgba(22,22,24,.66) 100%);border:1px solid rgba(255,255,255,.10);box-shadow:0 1px 0 rgba(255,255,255,.10) inset;border-radius:15px;padding:12px 14px;color:inherit;font:inherit;cursor:pointer;transition:border-color .15s,background .15s}
.toggle-card.on{border-color:rgba(255,255,255,.42);background:linear-gradient(160deg,rgba(255,255,255,.13) 0%,rgba(34,34,36,.78) 100%);box-shadow:0 1px 0 rgba(255,255,255,.24) inset}
.sw{width:38px;height:22px;border-radius:999px;background:#38383B;position:relative;flex-shrink:0}
.sw::after{content:'';position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:999px;background:#9C9CA1;transition:transform .16s cubic-bezier(.22,1,.36,1),background .16s}
.toggle-card.on .sw{background:#F2F2F2}
.toggle-card.on .sw::after{transform:translate3d(16px,0,0);background:#141414}
.breakdown{background:rgba(12,12,14,.58);border:1px solid rgba(255,255,255,.10);box-shadow:0 1px 0 rgba(255,255,255,.06) inset;border-radius:15px;padding:12px 14px;margin-top:14px}
.br-row{display:flex;justify-content:space-between;gap:8px;font-size:12.5px;font-weight:500;color:#A1A7B8;margin-bottom:5px}
.br-row.total{border-top:1px solid #2F2F32;padding-top:8px;margin-top:7px;margin-bottom:0;color:#F5F5F5;align-items:baseline}
.total-val{font:800 21px Outfit,sans-serif}
.foot-note{margin-top:11px;font-size:12px;font-weight:500;color:#95959A;text-align:center;line-height:1.45}
.limits-box{margin-top:13px;padding:11px 13px;border-radius:13px;background:#150E10;border:1px solid #3D282C;font-size:12px;font-weight:500;line-height:1.48;color:#D1B8BC}
.limits-box b{color:#F0C9CC;display:block;margin-bottom:4px;font-family:Outfit,sans-serif;font-size:12.5px}
.limits-list{padding-left:15px;margin:0;display:grid;grid-template-columns:1fr 1fr;gap:2px 12px}
@media(max-width:480px){.limits-list{grid-template-columns:1fr}}
.check{display:flex;gap:9px;align-items:flex-start;margin-top:10px;font-size:12px;font-weight:500;line-height:1.45;color:#A8AEBF;cursor:pointer}
.check input{width:16px;height:16px;margin-top:1px;flex-shrink:0;accent-color:#F2F2F2}

/* Testimonials */
.testi-sec{margin-top:18px}
.marquee-wrap{position:relative;overflow:hidden;margin:0 -6px;padding:4px 0;
-webkit-mask-image:linear-gradient(90deg,transparent 0%,rgba(0,0,0,.35) 3%,#000 8%,#000 92%,rgba(0,0,0,.35) 97%,transparent 100%);
mask-image:linear-gradient(90deg,transparent 0%,rgba(0,0,0,.35) 3%,#000 8%,#000 92%,rgba(0,0,0,.35) 97%,transparent 100%)}
.marquee-track{display:flex;gap:12px;width:max-content;will-change:transform;animation:testiSlide 30s linear infinite}
.marquee-wrap:hover .marquee-track,.marquee-wrap:active .marquee-track{animation-play-state:paused}
@keyframes testiSlide{from{transform:translate3d(0,0,0)}to{transform:translate3d(-50%,0,0)}}
.t-card{width:264px;flex-shrink:0;background:linear-gradient(158deg,rgba(255,255,255,.065) 0%,rgba(22,22,24,.72) 100%);border:1px solid rgba(255,255,255,.10);box-shadow:0 1px 0 rgba(255,255,255,.12) inset;border-radius:16px;padding:15px 16px;display:flex;flex-direction:column;justify-content:space-between;gap:9px;contain:layout style}
.t-stars{color:#E6D29E;font-size:12.5px;letter-spacing:.12em}
.t-msg{font-family:'Plus Jakarta Sans',sans-serif;font-size:13.5px;font-weight:500;font-style:normal;color:#EAEAEF;line-height:1.52;hanging-punctuation:first last;text-indent:-0.45em;padding-left:0.45em}
.t-foot{display:flex;align-items:center;justify-content:space-between;font-size:11.5px;font-weight:500;color:#919196}
.t-name{font:700 12px Outfit,sans-serif;color:#D8D8DC}
.t-form{margin-top:13px;padding:14px;border-radius:16px;background:rgba(16,16,18,.58);border:1px solid rgba(255,255,255,.10);box-shadow:0 1px 0 rgba(255,255,255,.08) inset}
.star-pick{display:inline-flex;gap:4px}
.star-pick button{border:0;background:transparent;color:#3E4354;font-size:22px;min-width:36px;min-height:36px;cursor:pointer;padding:2px 4px;line-height:1;transition:transform .12s cubic-bezier(.34,1.56,.64,1),color .15s}
.star-pick button:active{transform:scale3d(1.24,1.24,1)}
.star-pick button.on{color:#E6D29E}
.toast{position:fixed;bottom:20px;left:50%;transform:translate3d(-50%,6px,0);background:linear-gradient(160deg,#FFFFFF 0%,#E4E4E6 100%);color:#111112;font:700 13px Outfit,sans-serif;padding:10px 18px;border-radius:999px;box-shadow:0 1px 0 rgba(255,255,255,.85) inset,0 12px 30px -6px rgba(0,0,0,.7),0 4px 12px -4px rgba(255,255,255,.22);opacity:0;pointer-events:none;isolation:isolate;transition:opacity .2s ease,transform .2s cubic-bezier(.22,1,.36,1);z-index:50;max-width:92vw;text-align:center}
.toast.show{opacity:1;transform:translate3d(-50%,0,0)}

/* Compositor-only motion & pulse to confirm (neutral silver-white pulse) */
@keyframes confirmPulse{0%{transform:scale3d(.96,.96,1);box-shadow:0 0 0 0 rgba(255,255,255,.34)}55%{transform:scale3d(1.025,1.025,1);box-shadow:0 0 0 10px rgba(255,255,255,0)}100%{transform:scale3d(1,1,1);box-shadow:0 0 0 0 rgba(255,255,255,0)}}
.pulse-confirm{animation:confirmPulse .36s cubic-bezier(.22,1,.36,1) !important}

@keyframes maskReveal{from{opacity:0;clip-path:inset(0 0 12% 0 round 24px);transform:translate3d(0,10px,0)}to{opacity:1;clip-path:inset(0 0 0% 0 round 24px);transform:translate3d(0,0,0)}}
.card{animation:maskReveal .28s cubic-bezier(.22,1,.36,1) both}
@media(prefers-reduced-transparency:reduce){.card,.seg{backdrop-filter:none !important;-webkit-backdrop-filter:none !important;background:#1D1D1F !important}.dof-top,.dof-bot{display:none !important}}

/* Stage the focus */
.welcome > *{will-change:transform,opacity;animation:rise .3s cubic-bezier(.22,1,.36,1) both}
.welcome > *:nth-child(1){animation-delay:0ms}
.welcome > *:nth-child(2){animation-delay:45ms}
.welcome > *:nth-child(3){animation-delay:90ms}
.welcome > *:nth-child(4){animation-delay:140ms}
.welcome > *:nth-child(5){animation-delay:190ms}
.queue-strip > .q-card{animation:rise .28s cubic-bezier(.22,1,.36,1) both}
.queue-strip > .q-card:nth-child(2){animation-delay:50ms}
.queue-strip > .q-card:nth-child(3){animation-delay:100ms}

/* Expand the same element (testimonial inline panel) */
.t-expand{display:grid;grid-template-rows:0fr;opacity:0;margin-top:0;transition:grid-template-rows .26s cubic-bezier(.22,1,.36,1),opacity .2s ease,margin-top .22s ease}
.t-expand > .t-expand-inner{overflow:hidden;min-height:0}
.t-expand.open{grid-template-rows:1fr;opacity:1;margin-top:13px}
.t-expand .t-form{margin-top:0}

/* Rubber band overscroll & soft edge mask */
.chips,.marquee-wrap{overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch}

/* Fitts's Law: generous >= 44px touch targets */
.w-chip,.seg button,.chip,.promo-btn,.btn.sm{min-height:42px}
.btn,.w-cta{min-height:48px}
.step-btn{min-width:42px;min-height:42px}

/* Doherty threshold: crisp instant press response */
.w-cta:active,.btn:active,.chip:active,.w-chip:active,.seg button:active,.promo-btn:active,.ki:active,.step-btn:active,.rate-btn:active,.pkg:active,.toggle-card:active{transition-duration:80ms !important}

/* Subtle blur-scale fade when promo button morphs into claimed state */
@keyframes blurPop{from{opacity:.5;filter:blur(2.5px);transform:scale3d(.92,.92,1)}to{opacity:1;filter:blur(0);transform:scale3d(1,1,1)}}
.promo-btn.claimed{animation:blurPop .22s cubic-bezier(.22,1,.36,1) both}

@media(prefers-reduced-motion:reduce){
  .welcome,.welcome > *,.card,.promo,.dot,.ring,.marquee-track,.queue-strip > .q-card,.pulse-confirm,.promo-btn.claimed{animation:none !important}
  .w-cta,.btn,.chip,.seg button,.ki,.toggle-card,.sw::after,.toast,.t-expand,.star-pick button{transition:none !important}
}
`;

export const TIP_PAGE = `<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<title>TipStream</title>${FONTS}<style>${TIP_CSS}${PUBLIC_MOTION_CSS}</style></head><body><div class="ambient-bg" aria-hidden="true"></div><div class="dof-top" aria-hidden="true"></div><div class="dof-bot" aria-hidden="true"></div><div class="wrap">

<!-- WELCOME -->
<section id="welcome-view" class="welcome" style="position:relative">
  <div class="lang-sw w-lang" data-lang-sw><button type="button" data-lang="id">ID</button><button type="button" data-lang="en">EN</button></div>
  <div class="w-badge"><span class="dot"></span><span id="w-badge-txt">Creator Hub</span></div>
  <h1 class="w-title" id="w-name">…</h1>
  <p class="w-sub" id="w-greet"></p>
  <button type="button" class="w-cta pm-exp-btn" id="btn-enter"><span>Masuk</span><svg class="pm-ic pm-ic-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m13 5 7 7-7 7"/></svg></button>
  <div class="w-links">
    <button type="button" class="w-chip" data-go="support">Support Me</button>
    <button type="button" class="w-chip" data-go="content">Content</button>
    <button type="button" class="w-chip" data-go="audio">Custom Audio</button>
  </div>
</section>

<!-- MAIN 3-TAB HUB -->
<section id="hub-view" class="hidden">
  <nav class="hub-nav">
    <button type="button" class="brand-btn" id="btn-home"><span id="nav-name">…</span><small id="nav-welcome">← Welcome</small></button>
    <div class="nav-right">
      <div class="seg" role="tablist">
        <button type="button" data-nav="support" class="on">Support Me</button>
        <button type="button" data-nav="content">Content</button>
        <button type="button" data-nav="audio">Custom Audio</button>
      </div>
      <div class="lang-sw" data-lang-sw><button type="button" data-lang="id">ID</button><button type="button" data-lang="en">EN</button></div>
    </div>
  </nav>

  <!-- DEAL PAYMENT VIEW (when opened via /tip?deal=...) -->
  <div id="view-deal" class="hidden">
    <div class="card single" id="deal-card"><div class="state"><div class="ring"></div></div></div>
  </div>

  <!-- TAB 1: SUPPORT ME -->
  <div id="view-support">
    <div class="card single" id="tip-card"><div class="state"><div class="ring"></div></div></div>
  </div>

  <!-- TAB 2: CONTENT -->
  <div id="view-content" class="hidden">
    <div class="wide-single">
      <div class="promo" id="promo"></div>
      <div class="card" id="content-card"><div class="state"><div class="ring"></div></div></div>
    </div>
  </div>

  <!-- TAB 3: CUSTOM AUDIO -->
  <div id="view-audio" class="hidden">
    <div id="audio-queue-strip" class="queue-strip"></div>
    <div id="audio-qr-wrap" class="card single hidden"></div>
    <div id="audio-main-wrap">
      <div class="seg" style="margin-bottom:14px">
        <button type="button" id="am-order" class="on">Pesan</button>
        <button type="button" id="am-consult">Konsul</button>
      </div>
      <div class="grid2" id="audio-order-panel">
        <div class="card" id="audio-left"></div>
        <div class="card" id="audio-right"></div>
      </div>
      <div class="single hidden" id="audio-consult-panel">
        <div class="card">
          <div class="win-hdr"><div class="win-title" id="consult-title">Konsul via DM</div><span class="win-sub" id="consult-sub">Discord &amp; Email</span></div>
          <p id="consult-desc" style="font-size:13.5px;color:#A8A8AD;line-height:1.6">Mau tanya theme, custom script, atau jadwal? Kirim pesan pribadi langsung lewat Discord atau Email. File akhir dikirim via link Google Drive private.</p>
          <div id="consult-links" class="consult-links"></div>
        </div>
      </div>
      <!-- Testimonials -->
      <div class="card testi-sec">
        <div class="win-hdr" style="align-items:center">
          <div><div class="win-title" id="testi-title">Testimoni</div><div class="win-sub" id="testi-sub" style="margin-top:2px">Geser otomatis · arahkan kursor untuk berhenti</div></div>
          <button type="button" class="btn sm ghost pm-exp-btn" id="t-toggle"><svg class="pm-ic pm-ic-plus" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg><span id="t-toggle-lbl">Tulis Testimoni</span></button>
        </div>
        <div class="marquee-wrap"><div class="marquee-track" id="testi-track"></div></div>
        <div class="t-expand" id="t-form-wrap"><div class="t-expand-inner"><div class="t-form" id="t-form">
          <div class="row2">
            <div><label id="t-lbl-name" style="margin-top:0">Nama / Inisial</label><input id="t-name" maxlength="24" placeholder="Anonim boleh"></div>
            <div><label id="t-lbl-rating" style="margin-top:0">Rating</label><div class="star-pick" id="t-stars" style="padding:7px 0"></div></div>
          </div>
          <label id="t-lbl-msg">Kesan kamu</label>
          <textarea id="t-msg" style="min-height:60px" maxlength="220" placeholder="Tulis testimoni singkat..."></textarea>
          <div style="display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap">
            <button type="button" class="btn sm" id="t-submit">Kirim</button>
            <button type="button" class="btn sm ghost" id="t-cancel">Batal</button>
            <span class="err" id="t-err" style="margin:0"></span>
          </div>
        </div></div></div>
      </div>
    </div>
  </div>

  <div class="foot" id="foot-qris">PEMBAYARAN VIA QRIS</div>
</section>
</div><div class="toast" id="toast"></div>
<script>${COMMON_JS}${PUBLIC_MOTION_JS}
const params = new URLSearchParams(location.search);
let P = null, C = null, A = null;
let amount = 0, timerInt = null, pollInt = null, tipEs = null;
let curTab = 'support', cSort = 'default', aLimitsOpen = true;
let claimed = false;
try { claimed = sessionStorage.getItem('ts_disc_claimed') === '1' || params.get('claim') === '1'; } catch(e){}
let aRating = 'SFW', aPkg = 'raw', aMins = 5, a8d = false, aFmt = 'MP3', aStyle = 'improv', aChan = 'discord', tRating = 5;
const click = () => playUiClick();
let LANG = 'id';
try { const sl = localStorage.getItem('ts_lang'); if(sl === 'en' || sl === 'id') LANG = sl; } catch(e){}
const I18N = {
  id: {
    enter:'Masuk', backWelcome:'← Welcome', footQris:'PEMBAYARAN VIA QRIS',
    order:'Pesan', consult:'Konsul',
    consultTitle:'Konsul via DM', consultSub:'Discord & Email',
    consultDesc:'Mau tanya theme, custom script, atau jadwal? Kirim pesan pribadi langsung lewat Discord atau Email. File akhir dikirim via link Google Drive private.',
    openDiscord:'Buka Discord', copyDiscord:'Salin Discord: ', discordCopied:'Username Discord disalin!',
    noContact:'Kontak Discord / Email belum diatur oleh creator.',
    testiTitle:'Testimoni', testiSub:'Geser otomatis · arahkan kursor untuk berhenti',
    testiWrite:'+ Tulis Testimoni', testiClose:'Tutup Form',
    testiEmpty:'Belum ada testimoni. Jadilah yang pertama!',
    testiNameLbl:'Nama / Inisial', testiNamePh:'Anonim boleh', testiRating:'Rating',
    testiMsgLbl:'Kesan kamu', testiMsgPh:'Tulis testimoni singkat...',
    send:'Kirim', cancel:'Batal', testiThanks:'Terima kasih atas testimoninya!',
    qrScan:'Scan dengan e-wallet / m-banking',
    qrExact:'Bayar <b>tepat</b> sesuai nominal (kode unik ',
    qrPaid:'Saya sudah bayar', qrSending:'Mengirim…',
    qrRetry:'Coba lagi: Saya sudah bayar',
    qrConnErr:'Gagal terhubung. Silakan coba lagi.',
    qrValid:'Berlaku ', qrExpired:'Waktu QRIS habis. Jika sudah bayar, tetap tekan tombol di bawah.',
    waitTitle:'Menunggu verifikasi', waitDesc:'Pembayaran sedang dicek. Jangan tutup halaman ini.',
    notReady:'Belum siap', noQris:'Creator belum mengatur QRIS.',
    nameLbl:'Nama', namePh:'Nama atau username', amountLbl:'Nominal',
    otherAmt:'Nominal lain (min ', msgMinHint:'Pesan tampil minimal ',
    pvLive:'Preview di live', you:'Kamu', payNow:'Bayar Sekarang', creatingQr:'Membuat QRIS…',
    errName:'Isi nama dulu', errMin:'Minimal tip ', errMsgMin:'Pesan minimal tip ',
    errEmail:'Email tidak valid',
    tipThanks:'Terima kasih!', payRejected:'Pembayaran ditolak',
    tipDoneDesc:'Tip kamu sudah dikonfirmasi & tampil di live.',
    contactCreator:'Hubungi creator jika kamu sudah membayar.',
    sendAgain:'Kirim lagi', loadFail:'Gagal memuat',
    discClaimed:'Diklaim ✓', discClaim:'Klaim Sebelum Berakhir', discToast:'Diskon diklaim!',
    discOff:'DISKON ', discSave:'HEMAT ',
    noContent:'Belum ada konten', stayTuned:'Nantikan update berikutnya.',
    back:'← Kembali', yourName:'Nama kamu', emailGdrive:'Email (untuk akses GDrive)',
    buy:'Beli', buyOk:'Berhasil!', buyOkDesc:'Akses Google Drive segera dikirim ke email kamu.',
    audioFail:'Gagal memuat Custom Audio.',
    statusLbl:'Status', open:'Buka', closed:'Tutup', queueLbl:'Antrean',
    slotEmpty:'Slot kosong — ambil urutan #1', yourQueue:'Urutan kamu: ke-',
    estLbl:'Paling Lambat', catLbl:'Kategori', qualLbl:'Kualitas', durLbl:'Durasi',
    durUnit:' mnt', durMul:'Kelipatan 5 menit', formatLbl:'Format',
    callName:'Nama Panggilan', callNamePh:'Nama panggilan atau petname (opsional)',
    themePh:'Tulis theme bebas...', styleLbl:'Gaya', ownScript:'Script sendiri',
    briefLbl:'Brief', briefPh:'Alur singkat, tempo, atau kalimat wajib...',
    scriptPh:'Tempel script lengkap...', avoidLbl:'Yang Harus Dihindari',
    avoidPh:'Opsional (kata, nada, atau efek tertentu)...',
    sendLinkTo:'Kirim Link GDrive Ke', notAccepted:'Tidak Diterima',
    age18:'Saya berusia 18+ dan request ini fiktif & dewasa.',
    tosAccept:'Setuju batasan di atas & tanpa refund setelah mulai direkam.',
    orderClosed:'Order Ditutup Sementara', qrisUnset:'QRIS Belum Diatur',
    continuePay:'Lanjut Bayar QRIS', orderOk:'Pesanan Diterima!',
    orderOkDesc:'Order kamu sudah masuk antrean. Link Google Drive dikirim setelah selesai.',
    backBtn:'Kembali', payViaQris:'Bayar via QRIS',
    dealDoneDesc:'Order deal kamu sudah masuk antrean.', linkNotFound:'Link tidak ditemukan',
  },
  en: {
    enter:'Enter', backWelcome:'← Welcome', footQris:'PAYMENTS VIA QRIS',
    order:'Order', consult:'Consult',
    consultTitle:'Consult via DM', consultSub:'Discord & Email',
    consultDesc:'Questions about themes, custom scripts, or turnaround? Send a private message directly on Discord or Email. Final audio is delivered via a private Google Drive link.',
    openDiscord:'Open Discord', copyDiscord:'Copy Discord: ', discordCopied:'Discord username copied!',
    noContact:'Discord / Email contact has not been set yet.',
    testiTitle:'Testimonials', testiSub:'Auto-scrolling · hover to pause',
    testiWrite:'+ Write a Review', testiClose:'Close Form',
    testiEmpty:'No testimonials yet. Be the first!',
    testiNameLbl:'Name / Initials', testiNamePh:'Anonymous is fine', testiRating:'Rating',
    testiMsgLbl:'Your thoughts', testiMsgPh:'Write a short review...',
    send:'Submit', cancel:'Cancel', testiThanks:'Thank you for your review!',
    qrScan:'Scan with any e-wallet / mobile banking',
    qrExact:'Pay the <b>exact</b> total (unique code ',
    qrPaid:'I have paid', qrSending:'Sending…',
    qrRetry:'Retry: I have paid',
    qrConnErr:'Connection failed. Please try again.',
    qrValid:'Valid for ', qrExpired:'QRIS expired. If you already paid, still press the button below.',
    waitTitle:'Awaiting verification', waitDesc:'Checking your payment. Please keep this page open.',
    notReady:'Not ready yet', noQris:'Creator has not configured QRIS yet.',
    nameLbl:'Name', namePh:'Your name or username', amountLbl:'Amount',
    otherAmt:'Custom amount (min ', msgMinHint:'Message appears from ',
    pvLive:'Live preview', you:'You', payNow:'Pay Now', creatingQr:'Creating QRIS…',
    errName:'Please enter your name', errMin:'Minimum tip ', errMsgMin:'Minimum tip for message is ',
    errEmail:'Invalid email address',
    tipThanks:'Thank you!', payRejected:'Payment rejected',
    tipDoneDesc:'Your tip is confirmed and will appear on stream.',
    contactCreator:'Contact the creator if you have already paid.',
    sendAgain:'Send another', loadFail:'Failed to load',
    discClaimed:'Claimed ✓', discClaim:'Claim Discount', discToast:'Discount claimed!',
    discOff:'OFF ', discSave:'SAVE ',
    noContent:'No content yet', stayTuned:'Check back soon for updates.',
    back:'← Back', yourName:'Your name', emailGdrive:'Email (for GDrive access)',
    buy:'Buy', buyOk:'Success!', buyOkDesc:'Google Drive access will be sent to your email shortly.',
    audioFail:'Failed to load Custom Audio.',
    statusLbl:'Status', open:'Open', closed:'Closed', queueLbl:'Queue',
    slotEmpty:'Open slot — grab #1 in line', yourQueue:'Your spot: #',
    estLbl:'Est. Ready', catLbl:'Category', qualLbl:'Quality', durLbl:'Duration',
    durUnit:' min', durMul:'Increments of 5 min', formatLbl:'Format',
    callName:'Preferred Name', callNamePh:'Nickname or petname (optional)',
    themePh:'Describe your theme freely...', styleLbl:'Style', ownScript:'Own script',
    briefLbl:'Brief', briefPh:'Short flow, pacing, or must-say lines...',
    scriptPh:'Paste your full script...', avoidLbl:'Things to Avoid',
    avoidPh:'Optional (words, tone, or specific effects)...',
    sendLinkTo:'Send GDrive Link To', notAccepted:'Not Accepted',
    age18:'I am 18+ and this request is fictional & consenting adults.',
    tosAccept:'I agree to the limits above & no refunds once recording starts.',
    orderClosed:'Orders Temporarily Closed', qrisUnset:'QRIS Not Set Yet',
    continuePay:'Proceed to QRIS', orderOk:'Order Received!',
    orderOkDesc:'Your order is in the queue. A Google Drive link will be sent once finished.',
    backBtn:'Back', payViaQris:'Pay via QRIS',
    dealDoneDesc:'Your agreed deal order is now in the queue.', linkNotFound:'Link not found',
  }
};
const tr = k => (I18N[LANG] && I18N[LANG][k]) || I18N.id[k] || k;
let EN_MAP = {}, EN_AT = 0, EN_INFLIGHT = null;
const tx = s => {
  if(typeof s !== 'string') return s || '';
  if(LANG !== 'en') return s;
  const k = s.trim();
  return EN_MAP[k] || s;
};
function setLangLoading(on){
  document.querySelectorAll('[data-lang-sw] button[data-lang="en"]').forEach(b => b.classList.toggle('loading', Boolean(on)));
}
async function ensureEn(force){
  if(LANG !== 'en') return;
  if(!force && EN_AT && (Date.now() - EN_AT < 15000)) return;
  if(EN_INFLIGHT) return EN_INFLIGHT;
  setLangLoading(true);
  EN_INFLIGHT = fetch('/api/public/translations?lang=en')
    .then(r => r.ok ? r.json() : null)
    .then(d => {
      if(d && d.map && typeof d.map === 'object'){
        EN_MAP = Object.assign({}, EN_MAP, d.map);
        EN_AT = d.partial ? 0 : Date.now();
        if(LANG === 'en') applyLang();
      }
    })
    .catch(() => {})
    .finally(() => { EN_INFLIGHT = null; setLangLoading(false); });
  return EN_INFLIGHT;
}
function applyLang(){
  document.documentElement.lang = LANG;
  document.querySelectorAll('[data-lang-sw] button').forEach(b => b.classList.toggle('on', b.dataset.lang === LANG));
  const set = (id, v) => { const el = document.getElementById(id); if(el) el.textContent = v; };
  const setPh = (id, v) => { const el = document.getElementById(id); if(el) el.placeholder = v; };
  const beSpan = document.querySelector('#btn-enter > span'); if(beSpan) beSpan.textContent = tr('enter'); else set('btn-enter', tr('enter'));
  set('nav-welcome', tr('backWelcome'));
  set('foot-qris', tr('footQris'));
  set('am-order', tr('order'));
  set('am-consult', tr('consult'));
  set('consult-title', tr('consultTitle'));
  set('consult-sub', tr('consultSub'));
  set('consult-desc', tr('consultDesc'));
  set('testi-title', tr('testiTitle'));
  set('testi-sub', tr('testiSub'));
  const tOpen = document.getElementById('t-form-wrap')?.classList.contains('open');
  const ttLbl = document.getElementById('t-toggle-lbl');
  if(ttLbl) ttLbl.textContent = (tOpen ? tr('testiClose') : tr('testiWrite')).replace(/^\\+\\s*/, '');
  else set('t-toggle', tOpen ? tr('testiClose') : tr('testiWrite'));
  const tBtnEl = document.getElementById('t-toggle');
  if(tBtnEl) tBtnEl.classList.toggle('pm-open', Boolean(tOpen));
  set('t-lbl-name', tr('testiNameLbl'));
  setPh('t-name', tr('testiNamePh'));
  set('t-lbl-rating', tr('testiRating'));
  set('t-lbl-msg', tr('testiMsgLbl'));
  setPh('t-msg', tr('testiMsgPh'));
  set('t-submit', tr('send'));
  set('t-cancel', tr('cancel'));
  if(P) set('w-greet', tx(P.greeting));
  if(P && !document.getElementById('qr-paid')){ P.qris_ready ? tipForm() : tipEmpty(); }
  if(C && !document.getElementById('kb-go') && !document.getElementById('qr-paid')){ renderPromo(); renderContentList(); }
  if(A){
    renderAudioQueue();
    renderAudioBuilder(true);
    renderConsultLinks();
    renderTesti();
  }
}
function setLang(l){
  if(l !== 'id' && l !== 'en') return;
  LANG = l;
  try { localStorage.setItem('ts_lang', l); } catch(e){}
  click();
  applyLang();
  if(l === 'en') ensureEn();
}
document.querySelectorAll('[data-lang-sw] button').forEach(b => b.onclick = () => setLang(b.dataset.lang));
const pulseEl = el => { if(!el) return; el.classList.remove('pulse-confirm'); void el.offsetWidth; el.classList.add('pulse-confirm'); };
const toast = m => { const el = document.getElementById('toast'); el.textContent = m; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2300); };
async function j(url, opt){
  const r = await fetch(url, opt || {});
  const d = await r.json().catch(() => ({}));
  if(!r.ok) throw new Error(typeof d.detail === 'string' ? d.detail : 'Terjadi kesalahan');
  return d;
}
function stopTimers(){ clearInterval(timerInt); clearInterval(pollInt); timerInt = null; pollInt = null; if(tipEs){ try{ tipEs.close(); }catch(e){} tipEs = null; } }

function enterHub(tab){
  document.getElementById('welcome-view').classList.add('hidden');
  document.getElementById('hub-view').classList.remove('hidden');
  showTab(tab || 'support');
}
const TAB_ORDER = ['support','content','audio'];
function showTab(t){
  const prevIdx = TAB_ORDER.indexOf(curTab);
  const nextIdx = TAB_ORDER.indexOf(t);
  const dir = prevIdx === nextIdx ? 'up' : (nextIdx > prevIdx ? 'right' : 'left');
  curTab = t;
  stopTimers();
  document.getElementById('view-deal').classList.add('hidden');
  ['support','content','audio'].forEach(k => {
    const ve = document.getElementById('view-' + k);
    ve.classList.toggle('hidden', k !== t);
    const nb = document.querySelector('[data-nav="' + k + '"]');
    if(nb) nb.classList.toggle('on', k === t);
  });
  if(window.pmSyncSegs) requestAnimationFrame(() => window.pmSyncSegs(false));
  if(window.pmSlideView) window.pmSlideView(document.getElementById('view-' + t), dir);
  if(t === 'support' && P){ if(P.qris_ready) tipForm(); else tipEmpty(); }
  if(t === 'content'){ loadContents(); }
  if(t === 'audio'){ loadAudio(); }
  try { history.replaceState(null, '', '#' + t); } catch(e){}
  window.scrollTo({ top:0, behavior:'smooth' });
}

document.getElementById('btn-enter').onclick = () => { click(); enterHub('support'); };
document.getElementById('btn-home').onclick = () => {
  click(); stopTimers();
  document.getElementById('hub-view').classList.add('hidden');
  document.getElementById('welcome-view').classList.remove('hidden');
  try { history.replaceState(null, '', location.pathname); } catch(e){}
};
document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { click(); enterHub(b.dataset.go); });
document.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => { click(); showTab(b.dataset.nav); });

// ---------- Shared QRIS Flow ----------
function renderQrFlow(host, d, tipObj, onCancel, onDone){
  stopTimers();
  host.innerHTML = '<p class="muted" style="margin:0 0 10px">' + tr('qrScan') + '</p>' +
    '<div class="qr"><img src="' + esc(d.qr) + '" alt="QRIS"></div>' +
    '<div class="total">' + rp(tipObj.total) + '</div>' +
    '<p class="muted">' + tr('qrExact') + Number(tipObj.unique_code) + ').<br>' + esc(d.merchant || '') + '</p>' +
    '<div class="timer" id="qr-timer"></div>' +
    '<button class="btn" id="qr-paid">' + tr('qrPaid') + '</button>' +
    '<div class="err" id="qr-err"></div>' +
    '<button class="btn ghost" id="qr-cancel">' + tr('cancel') + '</button>';
  const end = new Date(d.expires_at).getTime();
  const tick = () => {
    const s = Math.max(0, Math.floor((end - Date.now()) / 1000));
    const el = document.getElementById('qr-timer'); if(!el) return;
    el.textContent = s ? (tr('qrValid') + String(Math.floor(s/60)).padStart(2,'0') + ':' + String(s%60).padStart(2,'0')) : tr('qrExpired');
    if(!s) clearInterval(timerInt);
  };
  tick(); timerInt = setInterval(tick, 1000);
  document.getElementById('qr-cancel').onclick = () => { stopTimers(); onCancel(); };
  let sending = false;
  document.getElementById('qr-paid').onclick = async () => {
    if(sending) return; sending = true; click();
    const btn = document.getElementById('qr-paid'), perr = document.getElementById('qr-err');
    btn.disabled = true; btn.textContent = tr('qrSending'); perr.textContent = '';
    try{
      const r = await j('/api/public/tips/' + encodeURIComponent(tipObj.id) + '/paid', { method:'POST' });
      stopTimers();
      if(r.status === 'approved' || r.status === 'rejected') return onDone(r.status === 'approved');
      host.innerHTML = '<div class="state"><div class="ring"></div><div class="big">' + tr('waitTitle') + '</div>' +
        '<p class="muted">' + tr('waitDesc') + '</p></div>';
      const checkTip = async () => {
        try{
          const st = await j('/api/public/tips/' + encodeURIComponent(tipObj.id));
          if(st.status === 'approved' || st.status === 'rejected'){ stopTimers(); onDone(st.status === 'approved'); }
        }catch(e){}
      };
      try{
        tipEs = new EventSource('/api/stream');
        tipEs.addEventListener('tips', checkTip);
        tipEs.addEventListener('alert', checkTip);
      }catch(e){}
      pollInt = setInterval(checkTip, 1500);
    }catch(e){
      perr.textContent = e.message || tr('qrConnErr');
      btn.disabled = false; btn.textContent = tr('qrRetry');
    }finally{ sending = false; }
  };
}

// ---------- TAB 1: SUPPORT ME ----------
function tipEmpty(){
  document.getElementById('tip-card').innerHTML = '<div class="state"><div class="big">' + tr('notReady') + '</div><p class="muted">' + tr('noQris') + '</p></div>';
}
function tipForm(){
  const card = document.getElementById('tip-card');
  const prevName = document.getElementById('f-name')?.value || '';
  const prevMsg = document.getElementById('f-msg')?.value || '';
  const msgHtml = P.message.enabled
    ? '<label>' + esc(tx(P.message.label)) + '</label><textarea id="f-msg" maxlength="' + Number(P.message.max_length||150) + '" placeholder="' + esc(tx(P.message.placeholder)) + '">' + esc(prevMsg) + '</textarea>' +
      '<div class="cnt" id="cnt">' + prevMsg.length + '/' + Number(P.message.max_length||150) + '</div>' +
      '<div class="mhint" id="mhint">' + tr('msgMinHint') + rp(P.message.min_amount) + '</div>'
    : '';
  card.innerHTML = '<div class="win-hdr"><div class="win-title">Support Me</div><span class="win-sub">Live Tipping</span></div>' +
    '<label>' + tr('nameLbl') + '</label><input id="f-name" maxlength="30" placeholder="' + tr('namePh') + '" value="' + esc(prevName) + '">' +
    '<label>' + tr('amountLbl') + '</label><div class="chips" id="chips">' + P.presets.map(p => '<button type="button" class="chip' + (amount===+p?' on':'') + '" data-v="' + Number(p) + '">' + rp(p).replace('Rp ','') + '</button>').join('') + '</div>' +
    '<div class="pm-amt-row"><input id="f-amount" inputmode="numeric" placeholder="' + tr('otherAmt') + rp(P.min_amount) + ')" value="' + (amount?amount.toLocaleString('id-ID'):'') + '">' +
    '<button type="button" id="f-amt-clear" class="pm-clear-chip' + (amount>0?' show':'') + '" aria-label="Reset"><svg class="pm-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg><span>' + (LANG==='en'?'Clear':'Hapus') + '</span></button></div>' +
    msgHtml +
    '<div class="pv"><div class="pvl">' + tr('pvLive') + '</div><div class="pvb" id="pvb"></div></div>' +
    '<button type="button" class="btn" id="go-tip">' + tr('payNow') + '</button><div class="err" id="tip-err"></div>';
  const amt = document.getElementById('f-amount');
  const clr = document.getElementById('f-amt-clear');
  const syncClear = () => { if(clr) clr.classList.toggle('show', amount > 0); };
  document.querySelectorAll('#chips .chip').forEach(c => c.onclick = () => {
    click(); document.querySelectorAll('#chips .chip').forEach(x => x.classList.remove('on')); c.classList.add('on'); pulseEl(c);
    amount = +c.dataset.v; amt.value = amount.toLocaleString('id-ID'); syncClear(); previewTip();
  });
  amt.oninput = () => {
    const v = amt.value.replace(/\\D/g,''); amount = +v; amt.value = v ? (+v).toLocaleString('id-ID') : '';
    document.querySelectorAll('#chips .chip').forEach(x => x.classList.toggle('on', +x.dataset.v === amount)); syncClear(); previewTip();
  };
  if(clr) clr.onclick = () => {
    const prevAmt = amount;
    if(!prevAmt) return;
    click(); amount = 0; amt.value = '';
    document.querySelectorAll('#chips .chip').forEach(x => x.classList.remove('on'));
    syncClear(); previewTip();
    if(window.pmPushUndo) window.pmPushUndo(
      (LANG==='en' ? 'Amount cleared (' : 'Nominal dihapus (') + rp(prevAmt) + ')',
      () => {
        amount = prevAmt;
        const inp = document.getElementById('f-amount');
        if(inp) inp.value = amount.toLocaleString('id-ID');
        document.querySelectorAll('#chips .chip').forEach(x => x.classList.toggle('on', +x.dataset.v === amount));
        const cb = document.getElementById('f-amt-clear'); if(cb) cb.classList.toggle('show', amount > 0);
        previewTip();
      }
    );
  };
  const msg = document.getElementById('f-msg');
  if(msg) msg.oninput = () => { document.getElementById('cnt').textContent = msg.value.length + '/' + P.message.max_length; previewTip(); };
  document.getElementById('f-name').oninput = previewTip;
  document.getElementById('go-tip').onclick = submitTip;
  previewTip();
}
function previewTip(){
  const a = P.alert, b = document.getElementById('pvb'); if(!b) return;
  const er = document.getElementById('tip-err'); if(er) er.textContent = '';
  const name = document.getElementById('f-name').value.trim() || tr('you');
  const msgEl = document.getElementById('f-msg'); const msg = msgEl ? msgEl.value.trim() : '';
  const okMsg = msg && amount >= P.message.min_amount;
  const hint = document.getElementById('mhint'); if(hint) hint.style.display = (msg && !okMsg) ? 'block' : 'none';
  const am = Math.max(amount, P.min_amount);
  const title = esc(tx(a.template)).replace(/\\{name\\}/g, '<b>' + esc(name) + '</b>').replace(/\\{amount\\}/g, rp(am)).replace(/\\{message\\}/g, okMsg ? esc(msg) : '');
  b.style.background = 'linear-gradient(135deg,' + safeHex(a.bg_from,'#0A0A0A') + ',' + safeHex(a.bg_to,'#3A3A3A') + ')';
  b.style.color = safeHex(a.text_color,'#FFFFFF');
  b.style.borderRadius = Math.min(Number(a.radius)||24, 24) + 'px';
  b.innerHTML = '<div class="a" id="pvb-amt" style="color:' + safeHex(a.accent_color,'#FFFFFF') + '">' + rp(am) + '</div><div class="t">' + title + '</div>' +
    (a.show_message && okMsg && !a.template.includes('{message}') ? '<div class="m">“' + esc(msg) + '”</div>' : '');
  if(window.pmRollRemember) window.pmRollRemember('pv-amt', document.getElementById('pvb-amt'), am, n => 'Rp ' + Math.round(n).toLocaleString('id-ID'));
}
async function submitTip(){
  const err = document.getElementById('tip-err'), btn = document.getElementById('go-tip');
  const name = document.getElementById('f-name').value.trim();
  const msgEl = document.getElementById('f-msg'), message = msgEl ? msgEl.value.trim() : '';
  if(!name) return err.textContent = tr('errName');
  if(amount < P.min_amount) return err.textContent = tr('errMin') + rp(P.min_amount);
  if(message && amount < P.message.min_amount) return err.textContent = tr('errMsgMin') + rp(P.message.min_amount);
  click(); btn.disabled = true; btn.textContent = tr('creatingQr');
  try{
    const d = await j('/api/public/tips', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ name, amount, message }) });
    const card = document.getElementById('tip-card');
    renderQrFlow(card, d, d.tip, () => { amount = 0; tipForm(); }, ok => {
      if(ok){ tone(523,540,.35,.3); tone(784,800,.5,.25,.12); }
      card.innerHTML = '<div class="state"><div class="big">' + (ok?tr('tipThanks'):tr('payRejected')) + '</div>' +
        '<p class="muted">' + (ok?tr('tipDoneDesc'):tr('contactCreator')) + '</p>' +
        '<button type="button" class="btn" id="tip-again">' + tr('sendAgain') + '</button></div>';
      document.getElementById('tip-again').onclick = () => { amount = 0; tipForm(); };
    });
  }catch(e){ err.textContent = e.message; btn.disabled = false; btn.textContent = tr('payNow'); }
}

// ---------- TAB 2: CONTENT ----------
async function loadContents(){
  const card = document.getElementById('content-card');
  try{
    C = await j('/api/public/contents');
    if((!C.contents || !C.contents.length) && cloudFallback && cloudFallback.contents.length){
      C = { contents: cloudFallback.contents, discount: (C.discount && C.discount.enabled) ? C.discount : cloudFallback.discount };
    }
    renderPromo();
    const pick = params.get('c');
    if(pick){
      const found = C.contents.find(x => x.id === pick);
      if(found) return renderContentDetail(found);
    }
    renderContentList();
  }catch(e){ card.innerHTML = '<div class="state"><div class="big">' + tr('loadFail') + '</div></div>'; }
}
function renderPromo(){
  const el = document.getElementById('promo');
  const d = C && C.discount;
  if(!d || !d.enabled){ el.className = 'promo'; el.innerHTML = ''; return; }
  const lbl = d.discount_type === 'percent' ? (tr('discOff') + Number(d.value) + '%') : (tr('discSave') + rp(d.value));
  el.className = 'promo show';
  el.innerHTML = '<div class="promo-body"><div class="promo-top"><span class="promo-tag">' + esc(lbl) + '</span><span class="promo-title">' + esc(tx(d.title)) + '</span></div>' +
    '<div class="promo-desc">' + esc(tx(d.target_label)) + '</div></div>' +
    '<button type="button" class="promo-btn pm-exp-btn' + (claimed?' claimed pm-done':'') + '" id="claim-btn">' +
    (claimed ? '<svg class="pm-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path class="pm-ic-check" d="M20 6 9 17l-5-5"/></svg>' : '') +
    '<span>' + (claimed?tr('discClaimed'):esc(tx(d.button_label||tr('discClaim')))) + '</span></button>';
  document.getElementById('claim-btn').onclick = () => {
    if(claimed) return;
    click(); claimed = true;
    try { sessionStorage.setItem('ts_disc_claimed', '1'); } catch(e){}
    renderPromo(); renderContentList(); toast(tr('discToast'));
    if(window.pmPushUndo) window.pmPushUndo(
      LANG==='en' ? 'Discount claimed' : 'Diskon diklaim',
      () => {
        claimed = false;
        try { sessionStorage.removeItem('ts_disc_claimed'); } catch(e){}
        renderPromo(); renderContentList();
      }
    );
  };
}
function orderedContents(){
  const raw = (C && Array.isArray(C.contents)) ? C.contents.slice() : [];
  if(cSort === 'low') return raw.sort((a,b) => (claimed && a.has_discount ? a.discounted_price : a.price) - (claimed && b.has_discount ? b.discounted_price : b.price));
  if(cSort === 'high') return raw.sort((a,b) => (claimed && b.has_discount ? b.discounted_price : b.price) - (claimed && a.has_discount ? a.discounted_price : a.price));
  return raw;
}
function buildContentItemsHtml(list, discTag){
  return list.map(c => {
    const thBg = safeThumbBg(c);
    const showD = c.has_discount && claimed;
    const pHtml = showD
      ? '<div class="kp-old">' + rp(c.original_price) + '</div><div class="kp-new">' + rp(c.discounted_price) + '</div><span class="ktag">' + esc(discTag) + '</span>'
      : c.has_discount ? '<div class="kp">' + rp(c.price) + '</div><span class="ktag">' + esc(discTag) + '</span>'
      : '<div class="kp">' + rp(c.price) + '</div>';
    return '<button type="button" class="ki' + (showD?' disc':'') + '" data-cid="' + esc(c.id) + '">' +
      '<div class="kth" style="' + thBg + '"></div>' +
      '<div style="min-width:0;flex:1"><div class="kn">' + esc(tx(c.title)) + '</div><div class="kc">' + esc(tx(c.caption)) + '</div></div>' +
      '<div class="kprice">' + pHtml + '</div></button>';
  }).join('');
}
function bindContentListItems(listEl){
  listEl.querySelectorAll('[data-cid]').forEach(b => {
    b.onclick = () => {
      const item = C.contents.find(x => x.id === b.dataset.cid);
      if(item){ click(); renderContentDetail(item); }
    };
  });
}
function renderContentList(flipOnly){
  const card = document.getElementById('content-card');
  if(!C || !C.contents.length){
    card.innerHTML = '<div class="state"><div class="big">' + tr('noContent') + '</div><p class="muted">' + tr('stayTuned') + '</p></div>';
    return;
  }
  const discTag = C.discount ? (C.discount.discount_type === 'percent' ? '-' + Number(C.discount.value) + '%' : 'PROMO') : '';
  const listWrap = document.getElementById('content-items-wrap');
  if(flipOnly && listWrap && window.pmFlipList){
    window.pmFlipList(listWrap, '.ki', () => {
      listWrap.innerHTML = buildContentItemsHtml(orderedContents(), discTag);
    });
    bindContentListItems(listWrap);
    document.querySelectorAll('[data-csort]').forEach(x => x.classList.toggle('on', x.dataset.csort === cSort));
    return;
  }
  const sortHtml = '<div class="pm-sort-bar">' +
    '<div class="pm-sort-pills">' +
      '<button type="button" class="pm-sort-btn' + (cSort==='default'?' on':'') + '" data-csort="default">' + (LANG==='en'?'Default':'Default') + '</button>' +
      '<button type="button" class="pm-sort-btn' + (cSort==='low'?' on':'') + '" data-csort="low">' + (LANG==='en'?'Lowest':'Termurah') + '</button>' +
      '<button type="button" class="pm-sort-btn' + (cSort==='high'?' on':'') + '" data-csort="high">' + (LANG==='en'?'Highest':'Termahal') + '</button>' +
    '</div>' +
  '</div>';
  card.innerHTML = '<div class="win-hdr"><div class="win-title">Content</div><span class="win-sub">' + C.contents.length + ' item</span></div>' +
    sortHtml + '<div id="content-items-wrap">' + buildContentItemsHtml(orderedContents(), discTag) + '</div>';
  const wrapEl = document.getElementById('content-items-wrap');
  bindContentListItems(wrapEl);
  card.querySelectorAll('[data-csort]').forEach(btn => btn.onclick = () => {
    const nextSort = btn.dataset.csort;
    if(nextSort === cSort) return;
    const prevSort = cSort;
    click(); cSort = nextSort;
    renderContentList(true);
    if(window.pmPushUndo) window.pmPushUndo(
      LANG==='en' ? 'Sorted content list' : 'Urutan harga diterapkan',
      () => { cSort = prevSort; renderContentList(true); }
    );
  });
}
function renderContentDetail(c){
  const card = document.getElementById('content-card');
  const thBg = safeThumbBg(c);
  const showD = c.has_discount && claimed;
  const price = showD ? c.discounted_price : c.price;
  card.innerHTML = '<div class="win-hdr"><button type="button" class="btn sm ghost" id="k-back">' + tr('back') + '</button><span class="win-sub">' + rp(price) + '</span></div>' +
    (thBg ? '<div class="khero" style="' + thBg + '"></div>' : '') +
    '<div style="font:700 22px Outfit,sans-serif;letter-spacing:-.025em">' + esc(tx(c.title)) + '</div>' +
    (c.description ? '<p style="font-size:13.5px;color:#a6a6a6;margin-top:8px;line-height:1.55;white-space:pre-wrap">' + esc(tx(c.description)) + '</p>' : '') +
    '<label>' + tr('nameLbl') + '</label><input id="kb-name" maxlength="30" placeholder="' + tr('yourName') + '">' +
    '<label>' + tr('emailGdrive') + '</label><input id="kb-email" type="email" maxlength="120" placeholder="name@email.com">' +
    '<button type="button" class="btn" id="kb-go">' + tr('buy') + ' · ' + rp(price) + '</button><div class="err" id="kb-err"></div>';
  if(window.pmSlideView) window.pmSlideView(card, 'right');
  document.getElementById('k-back').onclick = () => { click(); renderContentList(); if(window.pmSlideView) window.pmSlideView(card, 'left'); };
  document.getElementById('kb-go').onclick = async () => {
    const err = document.getElementById('kb-err'), btn = document.getElementById('kb-go');
    const name = document.getElementById('kb-name').value.trim();
    const email = document.getElementById('kb-email').value.trim();
    if(!name) return err.textContent = tr('errName');
    if(!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(email)) return err.textContent = tr('errEmail');
    btn.disabled = true; btn.textContent = tr('creatingQr');
    try{
      const d = await j('/api/public/contents/' + encodeURIComponent(c.id) + '/buy', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({ name, email, claim_discount: showD })
      });
      renderQrFlow(card, d, d.tip, () => renderContentDetail(c), ok => {
        if(ok){ tone(523,540,.35,.3); tone(784,800,.5,.25,.12); }
        card.innerHTML = '<div class="state"><div class="big">' + (ok?tr('buyOk'):tr('payRejected')) + '</div>' +
          '<p class="muted">' + (ok?tr('buyOkDesc'):tr('contactCreator')) + '</p>' +
          '<button type="button" class="btn" id="kb-done">' + tr('backBtn') + '</button></div>';
        document.getElementById('kb-done').onclick = () => renderContentList();
      });
    }catch(e){ err.textContent = e.message; btn.disabled = false; btn.textContent = tr('buy') + ' · ' + rp(price); }
  };
}

// ---------- TAB 3: CUSTOM AUDIO ----------
async function loadAudio(){
  try{
    A = await j('/api/public/audio');
    if(cloudFallback && !P.qris_ready && cloudFallback.profile && cloudFallback.profile.audio){
      A.config = Object.assign({}, A.config, cloudFallback.profile.audio);
      if(!A.active_queue && cloudFallback.profile.active_queue) A.active_queue = cloudFallback.profile.active_queue;
      if((!A.testimonials || !A.testimonials.length) && cloudFallback.testimonials.length){
        A.testimonials = cloudFallback.testimonials;
      }
    }
    renderAudioQueue();
    renderAudioBuilder();
    renderConsultLinks();
    renderTesti();
  }catch(e){
    document.getElementById('audio-queue-strip').innerHTML = '<div class="card"><p class="muted">' + tr('audioFail') + '</p></div>';
  }
}
function fmtDateLoc(iso){
  return new Date(iso).toLocaleDateString(LANG === 'en' ? 'en-US' : 'id-ID', { weekday:'short', day:'numeric', month:'short' });
}
function renderAudioQueue(){
  const cfg = A.config;
  const active = Number(A.active_queue || 0);
  document.getElementById('audio-queue-strip').innerHTML =
    '<div class="q-card"><div class="q-label">' + tr('statusLbl') + '</div><div class="q-val"><span class="q-dot' + (cfg.open?'':' off') + '"></span>' + (cfg.open?tr('open'):tr('closed')) + '</div><div class="q-sub">' + esc(tx(cfg.hero_sub)) + '</div></div>' +
    '<div class="q-card"><div class="q-label">' + tr('queueLbl') + '</div><div class="q-val">' + active + ' order</div><div class="q-sub">' + (active===0?tr('slotEmpty'):(tr('yourQueue') + (active+1))) + '</div></div>' +
    '<div class="q-card"><div class="q-label">' + tr('estLbl') + '</div><div class="q-val">' + esc(fmtDateLoc(A.eta_date)) + '</div><div class="q-sub">' + esc(tx(cfg.eta_note)) + '</div></div>';
}
function renderAudioBuilder(forceRight){
  const cfg = A.config;
  const blocks = aMins / 5;
  const unit = aPkg === 'sfx' ? cfg.sfx_price_per_5 : cfg.raw_price_per_5;
  const base = unit * blocks;
  const sum = base + (a8d ? cfg.d8_price_flat : 0);

  document.getElementById('audio-left').innerHTML =
    '<div class="win-hdr"><div class="win-title">' + esc(tx(cfg.s1_title)) + '</div><span class="win-sub">' + esc(tx(cfg.s1_cap)) + '</span></div>' +
    '<label style="margin-top:0">' + tr('catLbl') + '</label>' +
    '<div class="rating-row">' +
      '<button type="button" class="rate-btn' + (aRating==='SFW'?' on':'') + '" id="ar-sfw">SFW<small>' + esc(tx(cfg.sfw_desc)) + '</small></button>' +
      '<button type="button" class="rate-btn nsfw' + (aRating==='NSFW'?' on':'') + '" id="ar-nsfw">NSFW (18+)<small>' + esc(tx(cfg.nsfw_desc)) + '</small></button>' +
    '</div>' +
    '<label>' + tr('qualLbl') + '</label>' +
    '<div class="pkgs">' +
      '<button type="button" class="pkg' + (aPkg==='raw'?' on':'') + '" id="ap-raw"><div><div class="pn">Raw Audio</div><div class="pd">' + esc(tx(cfg.raw_desc)) + '</div></div><div class="pp">' + rp(cfg.raw_price_per_5) + '<small>/ 5' + tr('durUnit') + '</small></div></button>' +
      '<button type="button" class="pkg' + (aPkg==='sfx'?' on':'') + '" id="ap-sfx"><div><div class="pn">Full SFX</div><div class="pd">' + esc(tx(cfg.sfx_desc)) + '</div></div><div class="pp">' + rp(cfg.sfx_price_per_5) + '<small>/ 5' + tr('durUnit') + '</small></div></button>' +
    '</div>' +
    '<label>' + tr('durLbl') + '</label>' +
    '<div class="dur-row"><div><div style="font:700 13.5px Outfit,sans-serif">' + blocks + ' × 5' + tr('durUnit') + '</div><div class="dur-sub">' + tr('durMul') + '</div></div>' +
      '<div class="dur-ctrl"><button type="button" class="step-btn" id="ad-min"' + (aMins<=5?' disabled':'') + '>−</button><div class="dur-num">' + aMins + tr('durUnit') + '</div><button type="button" class="step-btn" id="ad-plu"' + (aMins>=60?' disabled':'') + '>+</button></div></div>' +
    '<label>Add-on</label>' +
    '<button type="button" class="toggle-card' + (a8d?' on':'') + '" id="ad-8d"><div><div class="pn">8D Audio (+' + rp(cfg.d8_price_flat) + ')</div><div class="pd">' + esc(tx(cfg.d8_desc)) + '</div></div><span class="sw"></span></button>' +
    '<label>' + tr('formatLbl') + '</label>' +
    '<div class="seg full"><button type="button" id="af-mp3" class="' + (aFmt==='MP3'?'on':'') + '">MP3</button><button type="button" id="af-wav" class="' + (aFmt==='WAV'?'on':'') + '">WAV</button></div>' +
    '<div class="breakdown">' +
      '<div class="br-row"><span>' + (aPkg==='sfx'?'Full SFX':'Raw Audio') + ' · ' + aMins + tr('durUnit') + '</span><span id="ab-base">' + rp(base) + '</span></div>' +
      (a8d ? '<div class="br-row"><span>8D Audio (flat)</span><span>' + rp(cfg.d8_price_flat) + '</span></div>' : '') +
      '<div class="br-row total"><div><div style="font-size:10px;color:#787878;text-transform:uppercase;letter-spacing:.1em">Total</div><div style="font-size:11.5px;color:#8e8e8e">' + aRating + ' · ' + aFmt + (a8d?' · 8D':'') + ' · Private</div></div><div class="total-val" id="ab-total">' + rp(sum) + '</div></div>' +
    '</div>' +
    '<div class="foot-note">' + esc(tx(cfg.rights_note)) + '</div>';

  if(window.pmRollRemember){
    window.pmRollRemember('ab-base', document.getElementById('ab-base'), base);
    window.pmRollRemember('ab-total', document.getElementById('ab-total'), sum);
  }
  const snapA = () => ({ r:aRating, p:aPkg, m:aMins, d8:a8d, f:aFmt });
  const pushAudioUndo = (label, prev) => {
    if(window.pmPushUndo) window.pmPushUndo(label, () => {
      aRating = prev.r; aPkg = prev.p; aMins = prev.m; a8d = prev.d8; aFmt = prev.f;
      renderAudioBuilder(); syncNsfwCheck();
    });
  };
  document.getElementById('ar-sfw').onclick = () => { click(); aRating = 'SFW'; renderAudioBuilder(); syncNsfwCheck(); };
  document.getElementById('ar-nsfw').onclick = () => { click(); aRating = 'NSFW'; renderAudioBuilder(); syncNsfwCheck(); };
  document.getElementById('ap-raw').onclick = () => { if(aPkg==='raw') return; const pv = snapA(); click(); aPkg = 'raw'; renderAudioBuilder(); pushAudioUndo(LANG==='en'?'Switched to Raw Audio':'Ubah ke Raw Audio', pv); };
  document.getElementById('ap-sfx').onclick = () => { if(aPkg==='sfx') return; const pv = snapA(); click(); aPkg = 'sfx'; renderAudioBuilder(); pushAudioUndo(LANG==='en'?'Switched to Full SFX':'Ubah ke Full SFX', pv); };
  document.getElementById('ad-min').onclick = () => { if(aMins>5){ const pv = snapA(); click(); aMins -= 5; renderAudioBuilder(); pushAudioUndo(LANG==='en'?'Duration changed':'Durasi diubah', pv); } };
  document.getElementById('ad-plu').onclick = () => { if(aMins<60){ const pv = snapA(); click(); aMins += 5; renderAudioBuilder(); pushAudioUndo(LANG==='en'?'Duration changed':'Durasi diubah', pv); } };
  document.getElementById('ad-8d').onclick = () => { const pv = snapA(); click(); a8d = !a8d; renderAudioBuilder(); pushAudioUndo(a8d ? (LANG==='en'?'8D Audio enabled':'8D Audio aktif') : (LANG==='en'?'8D Audio removed':'8D Audio dihapus'), pv); };
  document.getElementById('af-mp3').onclick = () => { click(); aFmt = 'MP3'; renderAudioBuilder(); };
  document.getElementById('af-wav').onclick = () => { click(); aFmt = 'WAV'; renderAudioBuilder(); };

  if(forceRight || !document.getElementById('ao-submit')){
    const saved = {
      name: document.getElementById('ao-name')?.value || '',
      theme: document.getElementById('ao-theme')?.value || '',
      script: document.getElementById('ao-script')?.value || '',
      avoid: document.getElementById('ao-avoid')?.value || '',
      contact: document.getElementById('ao-contact')?.value || '',
      c18: Boolean(document.getElementById('ao-18')?.checked),
      tos: Boolean(document.getElementById('ao-tos')?.checked),
    };
    document.getElementById('audio-right').innerHTML =
      '<div class="win-hdr"><div class="win-title">' + esc(tx(cfg.s2_title)) + '</div><span class="win-sub">' + esc(tx(cfg.s2_cap)) + '</span></div>' +
      '<label style="margin-top:0">' + tr('callName') + '</label><input id="ao-name" maxlength="40" placeholder="' + tr('callNamePh') + '" value="' + esc(saved.name) + '">' +
      '<label>Theme</label><input id="ao-theme" maxlength="140" placeholder="' + tr('themePh') + '" value="' + esc(saved.theme) + '"><div class="hint">' + esc(tx(cfg.theme_hint)) + '</div>' +
      '<label>' + tr('styleLbl') + '</label><div class="seg full"><button type="button" id="as-imp" class="' + (aStyle==='improv'?'on':'') + '">Improv</button><button type="button" id="as-scr" class="' + (aStyle==='script'?'on':'') + '">' + tr('ownScript') + '</button></div>' +
      '<label id="ao-blbl">' + (aStyle==='script'?'Script':tr('briefLbl')) + '</label><textarea id="ao-script" maxlength="4000" placeholder="' + (aStyle==='script'?tr('scriptPh'):tr('briefPh')) + '">' + esc(saved.script) + '</textarea>' +
      '<label>' + tr('avoidLbl') + '</label><textarea id="ao-avoid" style="min-height:58px" maxlength="600" placeholder="' + tr('avoidPh') + '">' + esc(saved.avoid) + '</textarea>' +
      '<label>' + tr('sendLinkTo') + '</label><div class="seg full" style="margin-bottom:8px"><button type="button" id="ac-dc" class="' + (aChan==='discord'?'on':'') + '">Discord</button><button type="button" id="ac-em" class="' + (aChan==='email'?'on':'') + '">Email</button></div>' +
      '<input id="ao-contact" maxlength="120" type="' + (aChan==='email'?'email':'text') + '" placeholder="' + (aChan==='email'?'name@email.com':'@username Discord') + '" value="' + esc(saved.contact) + '">' +
      '<div class="limits-box pm-acc' + (aLimitsOpen?' open':'') + '" id="ao-lim-acc"><button type="button" class="pm-acc-head" id="ao-lim-btn"><b>' + tr('notAccepted') + '</b><svg class="pm-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></button><div class="pm-acc-body"><div><ul class="limits-list">' + (cfg.limits||[]).map(x => '<li>' + esc(tx(x)) + '</li>').join('') + '</ul></div></div></div>' +
      '<label class="check hidden" id="ao-18w"><input type="checkbox" id="ao-18"' + (saved.c18?' checked':'') + '><span>' + tr('age18') + '</span></label>' +
      '<label class="check"><input type="checkbox" id="ao-tos"' + (saved.tos?' checked':'') + '><span>' + tr('tosAccept') + '</span></label>' +
      '<button type="button" class="btn" id="ao-submit"' + (!cfg.open || !A.qris_ready ? ' disabled' : '') + '>' + (!cfg.open ? tr('orderClosed') : !A.qris_ready ? tr('qrisUnset') : tr('continuePay')) + '</button>' +
      '<div class="err" id="ao-err"></div>';

    document.getElementById('ao-lim-btn').onclick = () => {
      click(); aLimitsOpen = !aLimitsOpen;
      document.getElementById('ao-lim-acc').classList.toggle('open', aLimitsOpen);
    };
    document.getElementById('as-imp').onclick = () => { click(); aStyle = 'improv'; syncStyleBtns(); };
    document.getElementById('as-scr').onclick = () => { click(); aStyle = 'script'; syncStyleBtns(); };
    document.getElementById('ac-dc').onclick = () => { click(); aChan = 'discord'; syncChanBtns(); };
    document.getElementById('ac-em').onclick = () => { click(); aChan = 'email'; syncChanBtns(); };
    document.getElementById('ao-submit').onclick = submitAudioOrder;
  }
  syncNsfwCheck();
}
function syncNsfwCheck(){ const w = document.getElementById('ao-18w'); if(w) w.classList.toggle('hidden', aRating !== 'NSFW'); }
function syncStyleBtns(){
  document.getElementById('as-imp').classList.toggle('on', aStyle === 'improv');
  document.getElementById('as-scr').classList.toggle('on', aStyle === 'script');
  document.getElementById('ao-blbl').textContent = aStyle === 'script' ? 'Script' : tr('briefLbl');
  document.getElementById('ao-script').placeholder = aStyle === 'script' ? tr('scriptPh') : tr('briefPh');
}
function syncChanBtns(){
  document.getElementById('ac-dc').classList.toggle('on', aChan === 'discord');
  document.getElementById('ac-em').classList.toggle('on', aChan === 'email');
  const inp = document.getElementById('ao-contact');
  inp.placeholder = aChan === 'email' ? 'name@email.com' : '@username Discord';
  inp.type = aChan === 'email' ? 'email' : 'text';
}
async function submitAudioOrder(){
  const err = document.getElementById('ao-err'), btn = document.getElementById('ao-submit');
  err.textContent = '';
  const payload = {
    rating: aRating, pkg: aPkg, minutes: aMins, is_8d: a8d, format: aFmt, style: aStyle,
    name: document.getElementById('ao-name').value.trim(),
    theme: document.getElementById('ao-theme').value.trim(),
    script: document.getElementById('ao-script').value.trim(),
    avoid: document.getElementById('ao-avoid').value.trim(),
    channel: aChan,
    contact: document.getElementById('ao-contact').value.trim(),
    age_confirmed: document.getElementById('ao-18').checked,
    tos_accepted: document.getElementById('ao-tos').checked,
  };
  btn.disabled = true; btn.textContent = tr('creatingQr');
  try{
    const d = await j('/api/public/audio/orders', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload) });
    const qWrap = document.getElementById('audio-qr-wrap'), mWrap = document.getElementById('audio-main-wrap');
    mWrap.classList.add('hidden'); qWrap.classList.remove('hidden');
    window.scrollTo({ top:0, behavior:'smooth' });
    renderQrFlow(qWrap, d, d.tip, () => {
      qWrap.classList.add('hidden'); mWrap.classList.remove('hidden');
      btn.disabled = false; btn.textContent = tr('continuePay');
    }, ok => {
      if(ok){ tone(523,540,.35,.3); tone(784,800,.5,.25,.12); }
      qWrap.innerHTML = '<div class="state"><div class="big">' + (ok?tr('orderOk'):tr('payRejected')) + '</div>' +
        '<p class="muted">' + (ok?tr('orderOkDesc'):tr('contactCreator')) + '</p>' +
        '<button type="button" class="btn" id="ao-back">' + tr('backBtn') + '</button></div>';
      document.getElementById('ao-back').onclick = () => {
        qWrap.classList.add('hidden'); mWrap.classList.remove('hidden');
        document.getElementById('audio-right').innerHTML = ''; loadAudio();
      };
    });
  }catch(e){ err.textContent = e.message; btn.disabled = false; btn.textContent = tr('continuePay'); }
}

document.getElementById('am-order').onclick = () => {
  click();
  document.getElementById('am-order').classList.add('on');
  document.getElementById('am-consult').classList.remove('on');
  const op = document.getElementById('audio-order-panel');
  op.classList.remove('hidden');
  document.getElementById('audio-consult-panel').classList.add('hidden');
  if(window.pmSlideView) window.pmSlideView(op, 'left');
};
document.getElementById('am-consult').onclick = () => {
  click();
  document.getElementById('am-consult').classList.add('on');
  document.getElementById('am-order').classList.remove('on');
  const cp = document.getElementById('audio-consult-panel');
  cp.classList.remove('hidden');
  document.getElementById('audio-order-panel').classList.add('hidden');
  if(window.pmSlideView) window.pmSlideView(cp, 'right');
};
function renderConsultLinks(){
  const cfg = A.config, box = document.getElementById('consult-links');
  const dc = String(cfg.discord_url || '').trim();
  const em = String(cfg.contact_email || '').trim();
  let h = '';
  if(dc){
    if(/^https?:\\/\\//i.test(dc)){
      h += '<a class="btn pm-exp-btn" style="display:flex;align-items:center;justify-content:center;text-decoration:none" target="_blank" rel="noopener noreferrer" href="' + esc(dc) + '"><span>' + tr('openDiscord') + '</span><svg class="pm-ic pm-ic-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M7 7h10v10"/></svg></a>';
    } else {
      h += '<button type="button" class="btn pm-exp-btn" id="dc-copy-btn"><svg class="pm-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg><span id="dc-copy-lbl">' + tr('copyDiscord') + esc(dc) + '</span></button>';
    }
  }
  if(em){
    h += '<a class="btn ghost pm-exp-btn" style="display:flex;align-items:center;justify-content:center;text-decoration:none" href="mailto:' + esc(em) + '">Email: ' + esc(em) + '</a>';
  }
  box.innerHTML = h || '<div class="hint" style="margin-top:8px">' + tr('noContact') + '</div>';
  const cb = document.getElementById('dc-copy-btn');
  if(cb) cb.onclick = async () => {
    click();
    try { await navigator.clipboard.writeText(dc); toast(tr('discordCopied')); } catch(e){ toast(dc); }
    cb.classList.add('pm-done');
    cb.innerHTML = '<svg class="pm-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path class="pm-ic-check" d="M20 6 9 17l-5-5"/></svg><span id="dc-copy-lbl">' + tr('discordCopied') + '</span>';
    setTimeout(() => { if(document.body.contains(cb)){ cb.classList.remove('pm-done'); renderConsultLinks(); } }, 2200);
  };
}

// Testimonials
function starsText(n){ const k = Math.max(1, Math.min(5, Number(n)||5)); return '★'.repeat(k) + '☆'.repeat(5-k); }
function renderTesti(){
  const list = (A && A.testimonials) || [];
  const track = document.getElementById('testi-track');
  if(!list.length){
    track.innerHTML = '<div style="font-size:13px;color:#7e7e7e;padding:10px">' + tr('testiEmpty') + '</div>';
    track.style.animation = 'none';
  } else {
    let pool = list.slice();
    while(pool.length < 4) pool = pool.concat(list);
    const cards = pool.map(t =>
      '<div class="t-card"><div class="t-stars">' + starsText(t.rating) + '</div>' +
      '<div class="t-msg">“' + esc(tx(t.message)) + '”</div>' +
      '<div class="t-foot"><span class="t-name">' + esc(t.name) + '</span><span>Verified</span></div></div>'
    ).join('');
    track.innerHTML = cards + cards;
    track.style.animation = 'testiSlide ' + Math.max(18, pool.length * 7) + 's linear infinite';
  }
  const sb = document.getElementById('t-stars');
  sb.innerHTML = [1,2,3,4,5].map(n => '<button type="button" data-star="' + n + '" class="' + (n<=tRating?'on':'') + '">★</button>').join('');
  sb.querySelectorAll('[data-star]').forEach(b => b.onclick = () => { click(); tRating = Number(b.dataset.star); renderTesti(); });
}
const syncTestiBtn = (open) => {
  const b = document.getElementById('t-toggle');
  const l = document.getElementById('t-toggle-lbl');
  if(b) b.classList.toggle('pm-open', Boolean(open));
  if(l) l.textContent = (open ? tr('testiClose') : tr('testiWrite')).replace(/^\\+\\s*/, '');
};
document.getElementById('t-toggle').onclick = () => {
  click();
  const w = document.getElementById('t-form-wrap');
  const open = w.classList.toggle('open');
  syncTestiBtn(open);
};
document.getElementById('t-cancel').onclick = () => {
  click();
  document.getElementById('t-form-wrap').classList.remove('open');
  syncTestiBtn(false);
};
document.getElementById('t-submit').onclick = async () => {
  const err = document.getElementById('t-err'), sb = document.getElementById('t-submit'); err.textContent = ''; pulseEl(sb);
  try{
    const item = await j('/api/public/audio/testimonials', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({ name: document.getElementById('t-name').value.trim(), rating: tRating, message: document.getElementById('t-msg').value.trim() })
    });
    A.testimonials.unshift(item);
    document.getElementById('t-name').value = '';
    document.getElementById('t-msg').value = '';
    tRating = 5;
    document.getElementById('t-form-wrap').classList.remove('open');
    syncTestiBtn(false);
    renderTesti(); toast(tr('testiThanks'));
  }catch(e){ err.textContent = e.message; }
};

// Deal link (?deal=...)
async function loadDeal(dealId){
  document.getElementById('welcome-view').classList.add('hidden');
  document.getElementById('hub-view').classList.remove('hidden');
  ['support','content','audio'].forEach(k => document.getElementById('view-' + k).classList.add('hidden'));
  document.getElementById('view-deal').classList.remove('hidden');
  const card = document.getElementById('deal-card');
  try{
    const deal = await j('/api/public/audio/deals/' + encodeURIComponent(dealId));
    card.innerHTML = '<div class="win-hdr"><div class="win-title">Custom Audio · Deal</div><span class="win-sub">' + esc(deal.name) + '</span></div>' +
      '<p style="font-size:13.5px;color:#b5b5b5;line-height:1.5">' + esc(deal.deal_note) + '</p>' +
      '<div class="total" style="margin-top:16px">' + rp(deal.deal_price) + '</div>' +
      '<button type="button" class="btn" id="deal-pay"' + (!deal.qris_ready?' disabled':'') + '>' + (!deal.qris_ready?tr('qrisUnset'):tr('payViaQris')) + '</button>' +
      '<div class="err" id="deal-err"></div>';
    document.getElementById('deal-pay').onclick = async () => {
      try{
        const d = await j('/api/public/audio/deals/' + encodeURIComponent(dealId) + '/pay', { method:'POST' });
        renderQrFlow(card, d, d.tip, () => loadDeal(dealId), ok => {
          card.innerHTML = '<div class="state"><div class="big">' + (ok?tr('orderOk'):tr('payRejected')) + '</div><p class="muted">' + (ok?tr('dealDoneDesc'):tr('contactCreator')) + '</p></div>';
        });
      }catch(e){ document.getElementById('deal-err').textContent = e.message; }
    };
  }catch(e){ card.innerHTML = '<div class="state"><div class="big">' + tr('linkNotFound') + '</div><button type="button" class="btn" onclick="showTab(\\'support\\')">' + tr('backBtn') + '</button></div>'; }
}

// Public Firestore REST fallback (sanitized read-only docs)
const FB_BASE = 'https://firestore.googleapis.com/v1/projects/knowledgeable-rope-s3x0l/databases/ai-studio-mavesqrisstreamo-6fa92076-ba0d-4e15-9d32-78be48f3f912/documents';
let cloudFallback = null;
function fsVal(v){
  if(!v || typeof v !== 'object') return null;
  if('stringValue' in v) return v.stringValue;
  if('integerValue' in v) return Number(v.integerValue);
  if('doubleValue' in v) return Number(v.doubleValue);
  if('booleanValue' in v) return Boolean(v.booleanValue);
  if('nullValue' in v) return null;
  if('arrayValue' in v) return (v.arrayValue.values || []).map(fsVal);
  if('mapValue' in v) return fsObj(v.mapValue.fields);
  return null;
}
function fsObj(fields){
  const out = {};
  if(!fields) return out;
  Object.keys(fields).forEach(k => { out[k] = fsVal(fields[k]); });
  return out;
}
async function loadCloudFallback(){
  try{
    const profRes = await fetch(FB_BASE + '/publicProfiles/main');
    if(!profRes.ok) return null;
    const profJson = await profRes.json();
    const profile = fsObj(profJson.fields);
    const runQ = async (col) => {
      const r = await fetch(FB_BASE + ':runQuery', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: col }],
            where: { fieldFilter: { field: { fieldPath: 'publicVisible' }, op: 'EQUAL', value: { booleanValue: true } } },
            limit: 100
          }
        })
      });
      if(!r.ok) return [];
      const rows = await r.json();
      return (Array.isArray(rows) ? rows : []).filter(x => x && x.document && x.document.fields).map(x => fsObj(x.document.fields));
    };
    const [contents, testimonials] = await Promise.all([runQ('publicContents'), runQ('publicTestimonials')]);
    return {
      profile,
      discount: profile.discount || null,
      contents: contents.map(c => Object.assign({}, c, { original_price: c.price, discounted_price: c.price, has_discount: false })),
      testimonials
    };
  }catch(e){ return null; }
}

// Init
async function init(){
  try{ P = await j('/api/public/profile'); }catch(e){
    document.getElementById('w-name').textContent = 'TipStream';
    document.getElementById('w-greet').textContent = 'Halaman sementara belum tersedia.';
    return;
  }
  if(!P.qris_ready || P.creator_name === 'Creator'){
    cloudFallback = await loadCloudFallback();
    if(cloudFallback && cloudFallback.profile){
      const fp = cloudFallback.profile;
      if(fp.creator_name) P.creator_name = fp.creator_name;
      if(fp.greeting !== undefined) P.greeting = fp.greeting;
      if(fp.min_amount) P.min_amount = fp.min_amount;
      if(Array.isArray(fp.presets) && fp.presets.length) P.presets = fp.presets;
      if(fp.message && typeof fp.message === 'object') P.message = Object.assign({}, P.message, fp.message);
      if(typeof fp.qris_payload === 'string' && fp.qris_payload.startsWith('000201')) P.qris_ready = true;
    }
  }
  if(P.ui_sound) setUiSnd(P.ui_sound);
  else fetch('/api/public/ui-sound').then(r => r.ok ? r.json() : null).then(u => { if(u) setUiSnd(u); }).catch(() => {});
  document.getElementById('w-name').textContent = P.creator_name;
  document.getElementById('nav-name').textContent = P.creator_name;
  document.getElementById('w-greet').textContent = tx(P.greeting);
  document.title = P.creator_name;
  applyLang();
  if(LANG === 'en') ensureEn();

  const dealId = params.get('deal');
  if(dealId) return loadDeal(dealId);
  const hash = (location.hash || '').replace('#','');
  if(hash === 'content' || params.get('c') || params.get('claim') === '1') return enterHub('content');
  if(hash === 'audio') return enterHub('audio');
  if(hash === 'support') return enterHub('support');
}
init();
(function(){
  const dt = document.querySelector('.dof-top'), db = document.querySelector('.dof-bot');
  if(!dt || !db) return;
  let raf = 0;
  function sync(){
    raf = 0;
    const y = window.scrollY || window.pageYOffset || 0;
    const max = Math.max(0, (document.documentElement.scrollHeight || 0) - window.innerHeight);
    dt.classList.toggle('on', y > 18);
    db.classList.toggle('on', max > 40 && y < max - 24);
  }
  function sched(){ if(!raf) raf = requestAnimationFrame(sync); }
  window.addEventListener('scroll', sched, { passive: true });
  window.addEventListener('resize', sched, { passive: true });
  document.addEventListener('click', () => setTimeout(sched, 80), { passive: true });
  sched();
})();
</script></body></html>`;

export const ALERT_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Tip Alert</title>${FONTS}
<style>
html,body{margin:0;background:transparent;overflow:hidden;height:100%}
body{display:flex;align-items:center;justify-content:center;box-sizing:border-box;padding:32px;font-family:'Plus Jakarta Sans',sans-serif}
#wrap{opacity:0;max-width:86vw}
#idle{display:flex;flex-direction:column;align-items:center;gap:14px}
.i-float{animation:iFloat 2.4s ease-in-out infinite}
.i-pulse{animation:iPulse 1.6s ease-in-out infinite}
.i-shake{animation:iShake 2.2s ease-in-out infinite}
.i-wiggle{animation:iWiggle 1.8s ease-in-out infinite}
.i-bounce{animation:iBounce 1.4s cubic-bezier(.3,0,.4,1) infinite}
.i-swing{animation:iSwing 2.6s ease-in-out infinite;transform-origin:50% 0}
.i-glow #box,.i-glow #aimg{animation:iGlow 1.8s ease-in-out infinite}
@keyframes iFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-12px)}}
@keyframes iPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.05)}}
@keyframes iShake{0%,60%,100%{transform:translateX(0)}65%{transform:translateX(-8px)}70%{transform:translateX(8px)}75%{transform:translateX(-6px)}80%{transform:translateX(6px)}85%{transform:translateX(-3px)}90%{transform:translateX(3px)}}
@keyframes iWiggle{0%,100%{transform:rotate(0)}25%{transform:rotate(-2.5deg)}75%{transform:rotate(2.5deg)}}
@keyframes iBounce{0%,100%{transform:translateY(0)}30%{transform:translateY(-18px)}50%{transform:translateY(0)}65%{transform:translateY(-6px)}80%{transform:translateY(0)}}
@keyframes iSwing{0%,100%{transform:rotate(0)}25%{transform:rotate(3deg)}75%{transform:rotate(-3deg)}}
@keyframes iGlow{0%,100%{filter:drop-shadow(0 12px 30px rgba(0,0,0,.35)) drop-shadow(0 0 0 rgba(255,255,255,0))}50%{filter:drop-shadow(0 12px 30px rgba(0,0,0,.35)) drop-shadow(0 0 18px rgba(255,255,255,.65))}}
#aimg{display:none;object-fit:contain;max-height:60vh;filter:drop-shadow(0 12px 30px rgba(0,0,0,.35))}
#box{max-width:86vw;min-width:320px;padding:28px 36px;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.14)}
.amt{font-family:Outfit,sans-serif;font-weight:800;font-size:56px;letter-spacing:-.02em;line-height:1}
.ttl{font-family:Outfit,sans-serif;font-weight:600;font-size:26px;margin-top:12px;line-height:1.25}
.msg{font-size:20px;margin-top:12px;opacity:.85;line-height:1.4}
.show.pop{animation:popIn .45s cubic-bezier(.2,1.4,.4,1) forwards}
.show.slide{animation:slideIn .45s ease-out forwards}
.show.fade{animation:fadeIn .45s ease-out forwards}
.hide{animation:fadeOut .4s ease-in forwards}
@keyframes popIn{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:scale(1)}}
@keyframes slideIn{from{opacity:0;transform:translateY(60px)}to{opacity:1;transform:none}}
@keyframes fadeIn{from{opacity:0}to{opacity:1}}
@keyframes fadeOut{from{opacity:1}to{opacity:0;transform:scale(.96)}}
</style></head><body><div id="wrap"><div id="idle"><img id="aimg" alt=""><div id="box"></div></div></div>
<script>${COMMON_JS}
const params = new URLSearchParams(location.search);
const key = params.get('k') || params.get('key') || '';
const box = document.getElementById('box'), wrap = document.getElementById('wrap'), aimg = document.getElementById('aimg');
const preload = {};
function soundSrc(c){ return c.sound_source === 'custom' && safeId(c.sound_id) ? '/api/media/' + safeId(c.sound_id) : '/api/sounds/' + encodeURIComponent(c.sound_preset || 'milky') + '.wav'; }
function warm(c){ const iid = safeId(c.image_id); if(iid && !preload[iid]){ const i = new Image(); i.src = '/api/media/' + iid; preload[iid] = i; }
  const s = soundSrc(c); if(!preload[s]){ const a = new Audio(); a.preload = 'auto'; a.src = s; preload[s] = a; } }
let cursor = null, queue = [], busy = false, cfg = null, seen = new Set();
async function poll(){
  try{
    const r = await fetch('/api/overlay/data/alerts?k=' + encodeURIComponent(key) + '&after=' + encodeURIComponent(cursor||'9'));
    if(!r.ok) return;
    const d = await r.json(); cfg = d.config; align(cfg); warm(cfg);
    if(cursor === null){ cursor = d.server_time; return; }
    d.alerts.forEach(a => { if(!seen.has(a.id)){ seen.add(a.id); queue.push(a); } cursor = a.approved_at > cursor ? a.approved_at : cursor; });
    next();
  }catch(e){}
}
function next(){
  if(busy || !queue.length || !cfg) return;
  busy = true; const a = queue.shift(), c = cfg;
  const title = esc(c.template).replace(/\\{name\\}/g, '<b>' + esc(a.name) + '</b>').replace(/\\{amount\\}/g, rp(a.amount)).replace(/\\{message\\}/g, esc(a.message));
  const bg = c.show_bg !== false;
  box.style.background = bg ? 'linear-gradient(135deg, ' + safeHex(c.bg_from,'#0A0A0A') + ', ' + safeHex(c.bg_to,'#3A3A3A') + ')' : 'transparent';
  box.style.border = bg ? '' : 'none'; box.style.boxShadow = bg ? '' : 'none';
  box.style.textShadow = bg ? '' : '0 2px 12px rgba(0,0,0,.75), 0 0 2px rgba(0,0,0,.9)';
  box.style.color = safeHex(c.text_color,'#FFFFFF'); box.style.borderRadius = (Number(c.radius)||24) + 'px';
  box.innerHTML = '<div class="amt" style="color:' + safeHex(c.accent_color,'#FFFFFF') + '">' + rp(a.amount) + '</div><div class="ttl">' + title + '</div>' +
    (c.show_message && a.message && !c.template.includes('{message}') ? '<div class="msg">“' + esc(a.message) + '”</div>' : '');
  const iid = safeId(c.image_id);
  if(iid){ aimg.src = '/api/media/' + iid; aimg.style.width = Math.max(60, Math.min(600, Number(c.image_size)||160)) + 'px'; aimg.style.display = 'block'; } else { aimg.style.display = 'none'; aimg.removeAttribute('src'); }
  const idle = document.getElementById('idle'); idle.className = '';
  const anim = ['pop','slide','fade'].includes(c.animation) ? c.animation : 'pop';
  wrap.className = 'show ' + anim;
  const idleT = setTimeout(() => { if(c.idle_anim && c.idle_anim !== 'none') idle.className = 'i-' + safeId(c.idle_anim); }, 480);
  if(c.sound){ const v = Math.max(0.01, Math.min(1, Number(c.volume)||0.8));
    try{ const au = new Audio(soundSrc(c)); au.volume = v; au.play().catch(() => { tone(523,540,.35,v*.5); tone(784,800,.55,v*.45,.12); }); }catch(e){} }
  setTimeout(() => { clearTimeout(idleT); wrap.className = 'hide'; setTimeout(() => { busy = false; next(); }, 450); }, Math.max(2, Number(c.duration)||6) * 1000);
}
poll();
try{
  const es = new EventSource('/api/stream');
  es.addEventListener('alert', poll);
  es.addEventListener('tips', poll);
  es.addEventListener('settings', poll);
}catch(e){}
setInterval(poll, 8000);
</script></body></html>`;

export const GOAL_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Goal</title>${FONTS}
<style>
html,body{margin:0;background:transparent;overflow:hidden;height:100%}
body{display:flex;align-items:flex-start;justify-content:center;padding:32px;font-family:'Plus Jakarta Sans',sans-serif;box-sizing:border-box}
#g{position:relative;width:min(640px,100%);box-sizing:border-box;padding:20px 24px 16px;border:1px solid rgba(255,255,255,.14);box-shadow:0 12px 40px rgba(0,0,0,.35);animation:fadeIn .45s ease-out}
@keyframes fadeIn{from{opacity:0}}
.row{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
.t{font-family:Outfit,sans-serif;font-weight:800;font-size:24px}
.p{font-family:Outfit,sans-serif;font-weight:600;font-size:20px}
.wrap{position:relative;margin:14px 0 6px}
.track{height:18px;border-radius:99px;background:rgba(255,255,255,.12);overflow:hidden}
.bar{height:100%;border-radius:99px;width:0;transition:width .8s cubic-bezier(.2,.8,.2,1)}
.mk{position:absolute;top:-4px;width:2px;height:26px;border-radius:2px;transform:translateX(-1px);background:rgba(255,255,255,.12);transition:background .3s}
.mk.hit{background:currentColor;box-shadow:0 0 10px currentColor}
.mk i{position:absolute;top:-7px;left:50%;width:10px;height:10px;border-radius:9px;transform:translateX(-50%);background:inherit;border:2px solid rgba(0,0,0,.5)}
.labels{position:relative;height:18px;margin-bottom:6px}
.lb{position:absolute;transform:translateX(-50%);font-size:12px;white-space:nowrap;opacity:.55;font-weight:600}
.lb.hit{opacity:1}
.n{font-size:16px;opacity:.85}
#cel{position:fixed;inset:0;pointer-events:none;display:flex;align-items:center;justify-content:center}
.banner{font-family:Outfit,sans-serif;font-weight:800;padding:14px 26px;border-radius:999px;background:#fff;color:#000;font-size:22px;box-shadow:0 10px 40px rgba(0,0,0,.4);
animation:ban 3.2s cubic-bezier(.2,1.3,.4,1) forwards;text-align:center}
.banner small{display:block;font:600 13px 'Plus Jakarta Sans',sans-serif;letter-spacing:.18em;opacity:.6;margin-bottom:2px}
@keyframes ban{0%{opacity:0;transform:scale(.5)}12%{opacity:1;transform:scale(1)}85%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(.9)}}
.cf{position:fixed;top:50%;left:50%;width:8px;height:14px;border-radius:2px;animation:cf 1.6s ease-out forwards}
@keyframes cf{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--r))}}
#g.glow{animation:glow 1.4s ease-out}
@keyframes glow{0%{box-shadow:0 0 0 0 rgba(255,255,255,.7)}100%{box-shadow:0 0 0 30px rgba(255,255,255,0)}}
</style></head><body><div id="g"><div class="row"><div class="t" id="t"></div><div class="p" id="p"></div></div>
<div class="wrap"><div class="track"><div class="bar" id="bar"></div></div><div id="mks"></div></div>
<div class="labels" id="lbs"></div><div class="n" id="n"></div></div><div id="cel"></div>
<script>${COMMON_JS}
const params = new URLSearchParams(location.search);
const key = params.get('k') || params.get('key') || '';
let prev = null, testAt = null, cfg = null;
function confetti(){
  const cols = ['#FFFFFF','#D4D4D4','#8A8A8A','#F2F2F2','#5C5C5C'];
  for(let i=0;i<70;i++){
    const e = document.createElement('div'); e.className='cf';
    const a = Math.random()*Math.PI*2, d = 180 + Math.random()*320;
    e.style.setProperty('--x', Math.cos(a)*d+'px'); e.style.setProperty('--y', Math.sin(a)*d+'px');
    e.style.setProperty('--r', (Math.random()*720-360)+'deg'); e.style.background = cols[i%cols.length];
    e.style.animationDelay = (Math.random()*.15)+'s';
    document.body.appendChild(e); setTimeout(()=>e.remove(), 1900);
  }
}
const celQ = []; let celBusy = false;
function celebrate(title, label){ celQ.push([title,label]); runCel(); }
function runCel(){
  if(celBusy || !celQ.length) return; celBusy = true;
  const [title,label] = celQ.shift();
  if(cfg && cfg.sound){ tone(659,670,.3,.3); tone(880,890,.35,.28,.12); tone(1175,1190,.6,.22,.26); }
  confetti(); const g = document.getElementById('g'); g.classList.remove('glow'); void g.offsetWidth; g.classList.add('glow');
  document.getElementById('cel').innerHTML = '<div class="banner"><small>' + esc(title) + '</small>' + esc(label) + '</div>';
  setTimeout(()=>{ document.getElementById('cel').innerHTML=''; celBusy=false; runCel(); }, 3300);
}
async function poll(){
  try{
    const r = await fetch('/api/overlay/data/goal?k=' + encodeURIComponent(key));
    if(!r.ok) return;
    const d = await r.json(); const c = d.config; cfg = c; align(c);
    const pct = c.target ? Math.min(100, d.current / c.target * 100) : 0;
    const g = document.getElementById('g');
    g.style.background = 'linear-gradient(135deg, ' + safeHex(c.bg_from,'#0A0A0A') + ', ' + safeHex(c.bg_to,'#2F2F32') + ')';
    g.style.color = safeHex(c.text_color,'#FFFFFF'); g.style.borderRadius = (Number(c.radius)||20) + 'px';
    document.getElementById('t').textContent = c.title;
    document.getElementById('p').textContent = c.show_percent ? Math.floor(pct) + '%' : '';
    const bar = document.getElementById('bar'); bar.style.width = pct + '%';
    bar.style.background = 'linear-gradient(90deg, ' + safeHex(c.bar_from,'#FFFFFF') + ', ' + safeHex(c.bar_to,'#8A8A8A') + ')';
    document.getElementById('n').textContent = rp(d.current) + ' / ' + rp(c.target);
    const ms = (c.milestones||[]).filter(m => m.amount < c.target);
    document.getElementById('mks').innerHTML = ms.map(m => { const l = m.amount/c.target*100;
      return '<div class="mk ' + (d.current>=m.amount?'hit':'') + '" style="left:' + l + '%"><i></i></div>'; }).join('');
    document.getElementById('lbs').innerHTML = ms.map(m => { const l = Math.min(92, Math.max(8, m.amount/c.target*100));
      return '<div class="lb ' + (d.current>=m.amount?'hit':'') + '" style="left:' + l + '%">' + esc(m.label || rp(m.amount)) + '</div>'; }).join('');
    if(c.celebrate && prev !== null){
      ms.forEach(m => { if(prev < m.amount && d.current >= m.amount) celebrate('MILESTONE TERCAPAI', m.label || rp(m.amount)); });
      if(prev < c.target && d.current >= c.target) celebrate('GOAL TERCAPAI', c.title);
    }
    if(testAt !== null && d.test_at && d.test_at !== testAt) celebrate('MILESTONE TERCAPAI', (ms[0] && ms[0].label) || 'Tes perayaan');
    prev = d.current; testAt = d.test_at || '';
  }catch(e){}
}
poll();
try{
  const es = new EventSource('/api/stream');
  es.addEventListener('goal', poll);
  es.addEventListener('tips', poll);
  es.addEventListener('settings', poll);
}catch(e){}
setInterval(poll, 10000);
</script></body></html>`;

export const QR_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>QR Tip</title>${FONTS}
<style>
html,body{margin:0;background:transparent;overflow:hidden;height:100%}
body{display:flex;align-items:flex-end;justify-content:flex-end;padding:32px;font-family:'Plus Jakarta Sans',sans-serif;box-sizing:border-box}
#q{display:inline-flex;flex-direction:column;align-items:center;padding:18px 18px 16px;border:1px solid rgba(255,255,255,.14);
box-shadow:0 12px 40px rgba(0,0,0,.35);opacity:0;animation:fadeIn .45s ease-out forwards}
#q.float{animation:fadeIn .45s ease-out forwards, float 4s ease-in-out .45s infinite}
@keyframes fadeIn{to{opacity:1}}
@keyframes float{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
.t{font-family:Outfit,sans-serif;font-weight:800;font-size:22px;margin-bottom:12px;text-align:center}
.img{border-radius:14px;overflow:hidden;line-height:0}
.img img{display:block;image-rendering:pixelated;border-radius:14px}
.s{font-size:13px;opacity:.75;margin-top:10px;text-align:center;letter-spacing:.04em}
.l{font-size:11px;opacity:.55;margin-top:4px;text-align:center}
</style></head><body><div id="q"><div class="t" id="t"></div><div class="img"><img id="img" alt="QR" style="display:none"></div>
<div class="s" id="s"></div><div class="l" id="l"></div></div>
<script>${COMMON_JS}
const params = new URLSearchParams(location.search);
const key = params.get('k') || params.get('key') || '';
const link = location.origin + '/tip';
let last = '';
async function poll(){
  try{
    const r = await fetch('/api/overlay/data/qr?k=' + encodeURIComponent(key));
    if(!r.ok) return;
    const d = await r.json(); const c = d.config;
    const sig = JSON.stringify(c); if(sig === last) return; last = sig; align(c);
    const q = document.getElementById('q');
    q.className = c.float_anim ? 'float' : '';
    q.style.background = 'linear-gradient(135deg, ' + safeHex(c.bg_from,'#0A0A0A') + ', ' + safeHex(c.bg_to,'#2A2A2A') + ')';
    q.style.color = safeHex(c.text_color,'#FFFFFF'); q.style.borderRadius = (Number(c.radius)||24) + 'px';
    document.getElementById('t').textContent = c.title;
    document.getElementById('s').textContent = c.subtitle;
    document.getElementById('l').textContent = c.show_link ? link.replace(/^https?:\\/\\//,'') : '';
    const img = document.getElementById('img'); const sz = Math.max(100, Math.min(600, Number(c.size)||220));
    img.style.width = img.style.height = sz + 'px';
    img.src = '/api/qr?scale=12&data=' + encodeURIComponent(link) + '&dark=' + encodeURIComponent(safeHex(c.qr_dark,'#000000')) + '&light=' + encodeURIComponent(safeHex(c.qr_light,'#FFFFFF'));
    img.style.display = 'block';
  }catch(e){}
}
poll(); setInterval(poll, 3500);
</script></body></html>`;

export const CONTENT_PAGE = `<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<title>Konten</title>${FONTS}<style>${TIP_CSS}
.grid{display:grid;gap:14px;margin-top:24px}
.item{display:flex;gap:14px;background:linear-gradient(158deg,rgba(255,255,255,.075) 0%,rgba(24,24,26,.72) 100%);border:1px solid rgba(255,255,255,.11);box-shadow:0 1px 0 rgba(255,255,255,.16) inset,0 12px 26px -18px rgba(0,0,0,.72);contain:layout style;border-radius:20px;padding:12px;cursor:pointer;transition:transform .12s,border-color .2s;animation:rise .32s ease-out both;text-align:left;color:inherit;font:inherit;width:100%}
.item:active{transform:scale3d(.98,.98,1)} .item:hover{border-color:rgba(255,255,255,.24)}
.th{width:92px;height:92px;border-radius:14px;background:#111 center/cover no-repeat;flex-shrink:0}
.it{font:800 17px Outfit,sans-serif;line-height:1.2}
.ic{color:#a3a3a3;font-size:13px;margin-top:4px;line-height:1.4}
.ip{font:800 15px Outfit,sans-serif;margin-top:8px}
.hero{width:100%;aspect-ratio:16/10;border-radius:18px;background:#111 center/cover no-repeat;margin-bottom:16px}
.desc{color:#cfcfcf;font-size:14px;line-height:1.6;white-space:pre-wrap;margin-top:10px}
.back{background:none;border:0;color:#a3a3a3;font:600 14px 'Plus Jakarta Sans',sans-serif;cursor:pointer;margin-bottom:12px;padding:8px 0}
.empty{color:#808080;text-align:center;padding:40px 0}
@keyframes langPulse{0%,100%{opacity:.55}50%{opacity:1}}
.lang-sw button.loading{animation:langPulse .9s ease-in-out infinite}
${PUBLIC_MOTION_CSS}
</style></head><body><div class="ambient-bg" aria-hidden="true"></div><div class="dof-top" aria-hidden="true"></div><div class="dof-bot" aria-hidden="true"></div><div class="wrap" style="max-width:520px">
<div class="hdr" style="position:relative">
<div class="lang-sw" data-lang-sw style="position:absolute;top:0;right:0"><button type="button" data-lang="id">ID</button><button type="button" data-lang="en">EN</button></div>
<div class="badge"><span class="dot"></span><span id="c-badge">Konten Eksklusif</span></div>
<h1 id="name">…</h1><p class="greet" id="c-greet">Beli konten, bayar via QRIS, lalu kamu diundang ke Google Drive lewat email.</p>
</div>
<div class="promo" id="promo" data-testid="content-discount-banner"></div>
<div id="main"><div class="state"><div class="ring"></div></div></div>
<div class="foot"><span id="c-foot">PEMBAYARAN VIA QRIS</span><br><a href="/tip" id="c-to-tip" style="color:#808080;display:inline-block;margin-top:10px" data-testid="content-to-tip-link">← Kirim tip</a></div>
</div>
<script>${COMMON_JS}${PUBLIC_MOTION_JS}
const main = document.getElementById('main');
const promoEl = document.getElementById('promo');
let D, cur, tip, timerInt, pollInt;
let LANG = 'id';
try { const sl = localStorage.getItem('ts_lang'); if(sl === 'en' || sl === 'id') LANG = sl; } catch(e){}
const CI18N = {
  id: {
    badge:'Konten Eksklusif', greet:'Beli konten, bayar via QRIS, lalu kamu diundang ke Google Drive lewat email.',
    foot:'PEMBAYARAN VIA QRIS', toTip:'← Kirim tip', titlePrefix:'Konten ',
    empty:'Belum ada konten.', loadErr:'Gagal memuat konten. Muat ulang halaman.',
    discOff:'DISKON ', discSave:'HEMAT ', discFor:'Berlaku untuk: ',
    claimed:'Diklaim ✓', claim:'Klaim Diskon', discActive:'DISKON AKTIF',
    claimInline:'Klaim diskon → ', allContent:'← Semua konten',
    nameLbl:'Nama kamu', namePh:'Nama', emailLbl:'Email Google',
    emailHint:'Email ini yang akan diundang ke Google Drive. Pastikan benar.',
    buyPay:'Beli & Bayar', noPay:'Pembayaran belum tersedia.',
    errName:'Isi nama kamu dulu ya', errEmail:'Email tidak valid',
    creatingQr:'Membuat QRIS…', scan:'scan dengan e-wallet / m-banking apa saja',
    exact:'Bayar <b>tepat</b> sesuai nominal (termasuk kode unik ', exactEnd:') agar mudah diverifikasi.<br>',
    paid:'Saya sudah bayar', cancel:'Batal', valid:'Berlaku ',
    expired:'Waktu QRIS habis. Kalau kamu sudah bayar, tetap tekan "Saya sudah bayar".',
    sending:'Mengirim konfirmasi…', retry:'Coba lagi: Saya sudah bayar',
    waitTitle:'Menunggu verifikasi', waitDesc:'Creator sedang mengecek pembayaran kamu untuk ',
    waitEnd:'. Halaman ini akan berubah otomatis.',
    okTitle:'Pembayaran berhasil', rejTitle:'Pembayaran ditolak',
    okDesc:'Pembayaran berhasil, kamu akan diundang ke Google Drive lewat email ',
    rejDesc:'Pembayaran tidak ditemukan. Hubungi creator jika kamu sudah membayar.',
    seeMore:'Lihat konten lain',
  },
  en: {
    badge:'Exclusive Content', greet:'Buy content, pay via QRIS, and get invited to Google Drive via email.',
    foot:'PAYMENTS VIA QRIS', toTip:'← Send a tip', titlePrefix:'Content · ',
    empty:'No content available yet.', loadErr:'Failed to load content. Please reload.',
    discOff:'OFF ', discSave:'SAVE ', discFor:'Applies to: ',
    claimed:'Claimed ✓', claim:'Claim Discount', discActive:'DISCOUNT ACTIVE',
    claimInline:'Claim discount → ', allContent:'← All content',
    nameLbl:'Your name', namePh:'Name', emailLbl:'Google Email',
    emailHint:'This email will be invited to Google Drive. Double-check it.',
    buyPay:'Buy & Pay', noPay:'Payments are not available yet.',
    errName:'Please enter your name', errEmail:'Invalid email address',
    creatingQr:'Creating QRIS…', scan:'scan with any e-wallet / mobile banking',
    exact:'Pay the <b>exact</b> amount (including unique code ', exactEnd:') for faster verification.<br>',
    paid:'I have paid', cancel:'Cancel', valid:'Valid for ',
    expired:'QRIS expired. If you already paid, still press "I have paid".',
    sending:'Sending confirmation…', retry:'Retry: I have paid',
    waitTitle:'Awaiting verification', waitDesc:'The creator is checking your payment for ',
    waitEnd:'. This page updates automatically.',
    okTitle:'Payment successful', rejTitle:'Payment rejected',
    okDesc:'Payment confirmed! You will be invited to Google Drive at ',
    rejDesc:'Payment not found. Contact the creator if you already paid.',
    seeMore:'Browse other content',
  }
};
const ct = k => (CI18N[LANG] && CI18N[LANG][k]) || CI18N.id[k] || k;
let CEN_MAP = {}, CEN_AT = 0, CEN_INFLIGHT = null;
const ctx = s => {
  if(typeof s !== 'string') return s || '';
  if(LANG !== 'en') return s;
  const k = s.trim();
  return CEN_MAP[k] || s;
};
function setCLangLoading(on){
  document.querySelectorAll('[data-lang-sw] button[data-lang="en"]').forEach(b => b.classList.toggle('loading', Boolean(on)));
}
async function ensureCEn(force){
  if(LANG !== 'en') return;
  if(!force && CEN_AT && (Date.now() - CEN_AT < 15000)) return;
  if(CEN_INFLIGHT) return CEN_INFLIGHT;
  setCLangLoading(true);
  CEN_INFLIGHT = fetch('/api/public/translations?lang=en')
    .then(r => r.ok ? r.json() : null)
    .then(d => {
      if(d && d.map && typeof d.map === 'object'){
        CEN_MAP = Object.assign({}, CEN_MAP, d.map);
        CEN_AT = d.partial ? 0 : Date.now();
        if(LANG === 'en') applyCLang();
      }
    })
    .catch(() => {})
    .finally(() => { CEN_INFLIGHT = null; setCLangLoading(false); });
  return CEN_INFLIGHT;
}
function applyCLang(){
  document.documentElement.lang = LANG;
  document.querySelectorAll('[data-lang-sw] button').forEach(b => b.classList.toggle('on', b.dataset.lang === LANG));
  document.getElementById('c-badge').textContent = ct('badge');
  document.getElementById('c-greet').textContent = ct('greet');
  document.getElementById('c-foot').textContent = ct('foot');
  document.getElementById('c-to-tip').textContent = ct('toTip');
  if(D){
    document.getElementById('name').textContent = ct('titlePrefix') + D.creator_name;
    document.title = ct('titlePrefix') + D.creator_name;
    renderPromo();
    if(!document.getElementById('paid')) cur ? detail(cur) : list();
  }
}
document.querySelectorAll('[data-lang-sw] button').forEach(b => b.onclick = () => {
  LANG = b.dataset.lang === 'en' ? 'en' : 'id';
  try { localStorage.setItem('ts_lang', LANG); } catch(e){}
  click(); applyCLang();
  if(LANG === 'en') ensureCEn();
});
let claimed = false;
try {
  claimed = sessionStorage.getItem('ts_disc_claimed') === '1' || new URLSearchParams(location.search).get('claim') === '1';
  if(claimed) sessionStorage.setItem('ts_disc_claimed', '1');
} catch(e){}
const click = () => playUiClick();
const thumb = c => safeThumbBg(c);
const discLabel = d => d.discount_type === 'percent' ? (ct('discOff') + Number(d.value) + '%') : (ct('discSave') + rp(d.value));
async function j(url, opt){ const r = await fetch(url, opt || {}); const d = await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(typeof d.detail==='string'?d.detail:'Error'); return d; }
function renderPromo(){
  const d = D && D.discount;
  if(!d || !d.enabled){ promoEl.className = 'promo'; promoEl.innerHTML = ''; return; }
  promoEl.className = 'promo show';
  promoEl.innerHTML = '<div class="promo-body">' +
    '<div class="promo-top"><span class="promo-tag">' + esc(discLabel(d)) + '</span><span class="promo-title">' + esc(ctx(d.title)) + '</span></div>' +
    '<div class="promo-desc">' + esc(d.description ? ctx(d.description) + ' · ' : '') + ct('discFor') + '<b>' + esc(ctx(d.target_label)) + '</b></div>' +
    '</div>' +
    '<button type="button" class="promo-btn pm-exp-btn' + (claimed ? ' claimed pm-done' : '') + '" id="claim-btn" data-testid="content-claim-discount-button">' +
    (claimed ? '<svg class="pm-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path class="pm-ic-check" d="M20 6 9 17l-5-5"/></svg>' : '') +
    '<span>' + (claimed ? ct('claimed') : esc(ctx(d.button_label || ct('claim')))) + '</span></button>';
  document.getElementById('claim-btn').onclick = () => {
    if(claimed) return;
    click(); claimed = true;
    try { sessionStorage.setItem('ts_disc_claimed', '1'); } catch(e){}
    renderPromo();
    cur ? detail(cur) : list();
    if(window.pmPushUndo) window.pmPushUndo(
      LANG==='en' ? 'Discount claimed' : 'Diskon diklaim',
      () => {
        claimed = false;
        try { sessionStorage.removeItem('ts_disc_claimed'); } catch(e){}
        renderPromo();
        cur ? detail(cur) : list();
      }
    );
  };
}
async function init(){
  applyCLang();
  if(LANG === 'en') ensureCEn();
  fetch('/api/public/ui-sound').then(r => r.ok ? r.json() : null).then(u => { if(u) setUiSnd(u); }).catch(() => {});
  try{ D = await j('/api/public/contents'); }catch(e){ main.innerHTML='<div class="empty">' + ct('loadErr') + '</div>'; return; }
  if(D.ui_sound) setUiSnd(D.ui_sound);
  document.getElementById('name').textContent = ct('titlePrefix') + D.creator_name; document.title = ct('titlePrefix') + D.creator_name;
  renderPromo();
  const pick = D.contents.find(c => c.id === new URLSearchParams(location.search).get('c'));
  pick ? detail(pick) : list();
}
function list(){
  clearInterval(timerInt); clearInterval(pollInt); cur = null;
  if(!D.contents.length){ main.innerHTML = '<div class="empty" data-testid="content-empty">' + ct('empty') + '</div>'; return; }
  const discTag = D.discount ? (D.discount.discount_type === 'percent' ? '-' + Number(D.discount.value) + '%' : 'PROMO') : '';
  main.innerHTML = '<div class="grid">' + D.contents.map((c,i) => {
    const showDisc = c.has_discount && claimed;
    const priceBlock = showDisc
      ? '<span class="kp-old" style="margin-right:8px">' + rp(c.original_price) + '</span><span class="kp-new">' + rp(c.discounted_price) + '</span> <span class="ktag" style="margin-left:6px">' + esc(discTag) + '</span>'
      : c.has_discount
        ? rp(c.price) + ' <span class="ktag" style="margin-left:6px">' + esc(discTag) + '</span>'
        : rp(c.price);
    return '<button class="item" data-i="' + i + '" style="animation-delay:' + Math.min(i,6)*40 + 'ms;' + (showDisc ? 'border-color:rgba(142,199,150,.45)' : '') + '" data-testid="content-item-' + esc(c.id) + '">' +
      '<div class="th" style="' + thumb(c) + '"></div><div><div class="it">' + esc(ctx(c.title)) + '</div><div class="ic">' + esc(ctx(c.caption)) + '</div><div class="ip">' + priceBlock + '</div></div></button>';
  }).join('') + '</div>';
  main.querySelectorAll('.item').forEach(b => b.onclick = () => { click(); detail(D.contents[+b.dataset.i]); });
}
function detail(c){
  clearInterval(timerInt); clearInterval(pollInt);
  cur = c; window.scrollTo(0,0);
  const hasHero = Boolean(safeThumbUrl(c));
  const showDisc = c.has_discount && claimed;
  const priceHtml = showDisc
    ? '<div style="margin-top:16px"><span class="kp-old" style="font-size:16px;margin-right:10px">' + rp(c.original_price) + '</span><span class="kp-new" style="font-size:32px">' + rp(c.discounted_price) + '</span><span class="ktag" style="margin-left:10px;vertical-align:middle">' + ct('discActive') + '</span></div>'
    : '<div class="total" style="text-align:left">' + rp(c.price) + '</div>' +
      (c.has_discount ? '<button type="button" class="btn ghost" id="claim-inline" style="margin-top:10px">' + ct('claimInline') + rp(c.discounted_price) + '</button>' : '');
  const formHtml = D.qris_ready
    ? '<label style="margin-top:20px">' + ct('nameLbl') + '</label><input id="f-name" maxlength="30" placeholder="' + ct('namePh') + '" data-testid="buy-name-input">' +
      '<label>' + ct('emailLbl') + '</label><input id="f-email" type="email" maxlength="120" placeholder="name@gmail.com" autocapitalize="none" data-testid="buy-email-input">' +
      '<p class="muted" style="text-align:left">' + ct('emailHint') + '</p>' +
      '<button class="btn" id="go" data-testid="buy-submit-button">' + ct('buyPay') + (showDisc ? ' (' + rp(c.discounted_price) + ')' : '') + '</button><div class="err" id="err" data-testid="buy-error"></div>'
    : '<p class="muted">' + ct('noPay') + '</p>';
  main.innerHTML = '<div class="card"><button class="back" id="back" data-testid="content-back-button">' + ct('allContent') + '</button>' +
    (hasHero ? '<div class="hero" style="' + thumb(c) + '"></div>' : '') +
    '<div class="big" data-testid="content-detail-title">' + esc(ctx(c.title)) + '</div><div class="ic">' + esc(ctx(c.caption)) + '</div>' +
    '<div class="desc">' + esc(ctx(c.description)) + '</div>' + priceHtml +
    formHtml + '</div>';
  document.getElementById('back').onclick = list;
  const ci = document.getElementById('claim-inline');
  if(ci) ci.onclick = () => { click(); claimed = true; try { sessionStorage.setItem('ts_disc_claimed', '1'); } catch(e){} renderPromo(); detail(c); };
  const go = document.getElementById('go'); if(go) go.onclick = buy;
}
async function buy(){
  const err = document.getElementById('err'), btn = document.getElementById('go');
  const name = document.getElementById('f-name').value.trim(), email = document.getElementById('f-email').value.trim();
  if(!name) return err.textContent = ct('errName');
  if(!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(email)) return err.textContent = ct('errEmail');
  click(); btn.disabled = true; btn.textContent = ct('creatingQr'); err.textContent = '';
  try{ const d = await j('/api/public/contents/' + encodeURIComponent(cur.id) + '/buy', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({name, email, claim_discount: claimed})}); tip = d.tip; showQr(d); }
  catch(e){ err.textContent = e.message; btn.disabled = false; btn.textContent = ct('buyPay'); }
}
function showQr(d){
  main.innerHTML = '<div class="card"><p class="muted" style="margin:0 0 10px">' + esc(cur.title) + ' · ' + ct('scan') + '</p>' +
    '<div class="qr"><img src="' + esc(d.qr) + '" alt="QRIS" data-testid="buy-qris-image"></div>' +
    '<div class="total" data-testid="buy-total">' + rp(tip.total) + '</div>' +
    '<p class="muted">' + ct('exact') + Number(tip.unique_code) + ct('exactEnd') + esc(d.merchant) + '</p>' +
    '<div class="timer" id="timer"></div>' +
    '<button class="btn" id="paid" data-testid="buy-paid-button">' + ct('paid') + '</button>' +
    '<div class="err" id="paid-err" data-testid="buy-paid-error"></div>' +
    '<button class="btn ghost" id="cancel" data-testid="buy-cancel-button">' + ct('cancel') + '</button></div>';
  const end = new Date(d.expires_at).getTime();
  const tick = () => { const s = Math.max(0, Math.floor((end-Date.now())/1000)); const el = document.getElementById('timer'); if(!el) return;
    el.textContent = s ? ct('valid') + String(Math.floor(s/60)).padStart(2,'0') + ':' + String(s%60).padStart(2,'0') : ct('expired');
    if(!s) clearInterval(timerInt); };
  tick(); timerInt = setInterval(tick, 1000);
  document.getElementById('cancel').onclick = () => detail(cur);
  const paid = document.getElementById('paid'), perr = document.getElementById('paid-err'); let sending = false;
  paid.onclick = async () => {
    if(sending) return; sending = true; click(); paid.disabled = true; paid.textContent = ct('sending'); perr.textContent = '';
    const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 15000);
    try{ const r = await j('/api/public/tips/' + encodeURIComponent(tip.id) + '/paid', {method:'POST', signal: ctrl.signal}); clearTimeout(to); clearInterval(timerInt);
      if(r.status === 'approved' || r.status === 'rejected') return done(r.status === 'approved'); waiting(); }
    catch(e){ clearTimeout(to); perr.textContent = (e.name === 'AbortError' ? (LANG==='en'?'Slow connection. ':'Koneksi lambat. ') : (LANG==='en'?'Connection failed. ':'Gagal terhubung. ')) + (LANG==='en'?'Tap again to retry safely.':'Tekan tombol lagi untuk mencoba ulang — aman diulang.');
      paid.disabled = false; paid.textContent = ct('retry'); perr.scrollIntoView({behavior:'smooth', block:'center'}); }
    finally{ sending = false; }
  };
}
function waiting(){
  main.innerHTML = '<div class="card"><div class="state" data-testid="buy-waiting-state"><div class="ring"></div><div class="big">' + ct('waitTitle') + '</div>' +
    '<p class="muted">' + ct('waitDesc') + '<b>' + esc(cur.title) + '</b>' + ct('waitEnd') + '</p></div></div>';
  pollInt = setInterval(async () => { try{ const s = await j('/api/public/tips/' + encodeURIComponent(tip.id));
    if(s.status === 'approved' || s.status === 'rejected'){ clearInterval(pollInt); done(s.status === 'approved'); } }catch(e){} }, 2500);
}
function done(ok){
  if(ok){ tone(523,540,.35,.3); tone(784,800,.5,.25,.12); }
  main.innerHTML = '<div class="card"><div class="state" data-testid="buy-result-state"><div class="big">' + (ok ? ct('okTitle') : ct('rejTitle')) + '</div>' +
    '<p class="muted">' + (ok ? ct('okDesc') + '<b>' + esc(tip.email) + '</b>.' : ct('rejDesc')) + '</p>' +
    '<button class="btn ghost" id="again" data-testid="buy-back-button">' + ct('seeMore') + '</button></div></div>';
  document.getElementById('again').onclick = list;
}
init();
(function(){
  const dt = document.querySelector('.dof-top'), db = document.querySelector('.dof-bot');
  if(!dt || !db) return;
  let raf = 0;
  function sync(){
    raf = 0;
    const y = window.scrollY || window.pageYOffset || 0;
    const max = Math.max(0, (document.documentElement.scrollHeight || 0) - window.innerHeight);
    dt.classList.toggle('on', y > 18);
    db.classList.toggle('on', max > 40 && y < max - 24);
  }
  function sched(){ if(!raf) raf = requestAnimationFrame(sync); }
  window.addEventListener('scroll', sched, { passive: true });
  window.addEventListener('resize', sched, { passive: true });
  document.addEventListener('click', () => setTimeout(sched, 80), { passive: true });
  sched();
})();
</script></body></html>`;
