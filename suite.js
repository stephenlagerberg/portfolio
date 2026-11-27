(function () {
  'use strict';

  const STORAGE_KEY = 'ma_suite_state_v1';
  const CONSULT_BOOKING_URL = 'https://buy.stripe.com/cNi7sN2RLa9Y1MV1Ehc7u05';
  const LICENSE_API_URL = 'https://mental-altitude-licenses.stephenlagerberg.workers.dev';
  // Replace with your live Stripe Publishable Key (pk_live_...) — see STRIPE_INTEGRATION_TODO.md
  const STRIPE_PUBLISHABLE_KEY = 'pk_live_REPLACE_WITH_YOUR_PUBLISHABLE_KEY';

  const STRIPE_EMBEDDED_APPEARANCE = {
    theme: 'stripe',
    labels: 'auto',
    inputs: 'spaced',
    variables: {
      borderRadius: '4px',
      colorBackground: '#ffffff',
      colorDanger: '#df1b41',
      colorPrimary: '#0570de',
      colorSuccess: '#00c853',
      colorText: '#30313d',
      fontFamily: 'default',
      fontSizeBase: '16px',
      spacingUnit: '4px'
    }
  };

  let activeEmbeddedForm = null;

  const STRIPE_PAYMENT_LINKS = {
    pro: {
      monthly: 'https://buy.stripe.com/3cI5kFgIBci64Z7dmZc7u01',
      annual: 'https://buy.stripe.com/3cI14pbohgym0IR96Jc7u02'
    },
    command: {
      monthly: 'https://buy.stripe.com/aFacN74ZT3LAcrzer3c7u03',
      annual: 'https://buy.stripe.com/14AfZj2RL95U4Z73Mpc7u04'
    }
  };

  const TIER_LEVEL = { free: 0, pro: 1, command: 2 };

  const APPS = [
    { id: 'decision', name: 'Decision Altitude', tier: 'free', badge: null },
    { id: 'radar', name: 'Cognitive Radar', tier: 'free', badge: null },
    { id: 'workday', name: 'Workday Optimizer', tier: 'pro', badge: 'PRO' },
    { id: 'shift', name: 'Shift & Rest Optimizer', tier: 'pro', badge: 'PRO' },
    { id: 'tempo', name: 'Operational Tempo', tier: 'command', badge: 'CMD' }
  ];

  const DEFAULT_STATE = {
    tier: 'free',
    licenseKey: '',
    billing: 'annual',
    activeApp: 'decision',
    decision: {
      reversibility: 'two',
      load: 4,
      criteria: [
        { id: 'c1', name: 'Strategic Value', weight: 9 },
        { id: 'c2', name: 'Execution Speed', weight: 7 },
        { id: 'c3', name: 'Risk Resilience', weight: 8 }
      ],
      options: [
        { id: 'o1', name: 'Phased Pilot Rollout', scores: { c1: 8, c2: 8, c3: 9 } },
        { id: 'o2', name: 'Full Enterprise Launch', scores: { c1: 9, c2: 5, c3: 5 } }
      ]
    },
    radar: {
      cognitiveLoad: 4,
      attentionBandwidth: 8,
      decisionFatigue: 3,
      stressResilience: 8,
      recoveryIndex: 7
    },
    workday: {
      peak: 8.5,
      meetings: 2,
      complexity: 'analytical'
    },
    shift: {
      start: 22,
      duration: 10,
      consecutive: 3,
      sleep: 6
    },
    tempo: {
      size: 8,
      tasks: 18,
      interruptions: 6,
      buffer: 10
    }
  };

  function deepMerge(target, source) {
    if (!source || typeof source !== 'object') return target;
    const out = Array.isArray(target) ? target.slice() : Object.assign({}, target);
    Object.keys(source).forEach((key) => {
      if (
        source[key] &&
        typeof source[key] === 'object' &&
        !Array.isArray(source[key]) &&
        target[key] &&
        typeof target[key] === 'object' &&
        !Array.isArray(target[key])
      ) {
        out[key] = deepMerge(target[key], source[key]);
      } else if (source[key] !== undefined) {
        out[key] = source[key];
      }
    });
    return out;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return JSON.parse(JSON.stringify(DEFAULT_STATE));
      return deepMerge(JSON.parse(JSON.stringify(DEFAULT_STATE)), JSON.parse(raw));
    } catch (e) {
      return JSON.parse(JSON.stringify(DEFAULT_STATE));
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      // Ignore storage quota errors
    }
  }

  const state = loadState();

  // Support optional URL parameter ?app=radar|workday|shift|tempo|decision
  try {
    const params = new URLSearchParams(window.location.search);
    const reqApp = params.get('app');
    if (reqApp && APPS.some((a) => a.id === reqApp)) {
      state.activeApp = reqApp;
    }
  } catch (e) {
    // Ignore URL parse errors
  }

  function hasAccess(requiredTier) {
    return (TIER_LEVEL[state.tier] || 0) >= (TIER_LEVEL[requiredTier] || 0);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatMinutes(totalMins) {
    const wrapped = ((Math.round(totalMins) % 1440) + 1440) % 1440;
    const h = Math.floor(wrapped / 60);
    const m = wrapped % 60;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  }

  function formatHour24(h) {
    const wrapped = ((Math.round(h) % 24) + 24) % 24;
    return String(wrapped).padStart(2, '0') + ':00';
  }

  function showToast(message, variant) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    const styles = {
      success: 'border-emerald-400/50 bg-slate-900/95 text-emerald-200',
      info: 'border-sky-400/50 bg-slate-900/95 text-sky-200',
      warn: 'border-amber-400/50 bg-slate-900/95 text-amber-200',
      error: 'border-rose-400/50 bg-slate-900/95 text-rose-200'
    };
    const dotColors = {
      success: 'bg-emerald-400',
      info: 'bg-sky-400',
      warn: 'bg-amber-400',
      error: 'bg-rose-400'
    };
    const v = styles[variant] ? variant : 'info';
    toast.className =
      'pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-xl border shadow-2xl text-xs font-semibold backdrop-blur-md transition-all duration-300 ' +
      styles[v];
    toast.innerHTML =
      '<span class="w-2 h-2 rounded-full shrink-0 ' +
      dotColors[v] +
      '"></span><span>' +
      escapeHtml(message) +
      '</span>';
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      setTimeout(() => toast.remove(), 300);
    }, 3400);
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    if (id === 'modal-checkout') {
      unmountEmbeddedCheckoutForm();
    }
    el.classList.add('hidden');
    const anyOpen = document.querySelector('.ma-suite-modal:not(.hidden)');
    if (!anyOpen) document.body.style.overflow = '';
  }

  // ---------------- Tier & Navigation UI ----------------
  function renderTierChrome() {
    const label = document.getElementById('plan-badge-label');
    const dot = document.getElementById('plan-badge-dot');
    const modalTier = document.getElementById('modal-current-tier');

    if (state.tier === 'command') {
      if (label) label.textContent = 'Command';
      if (dot) dot.className = 'w-2 h-2 rounded-full bg-teal-400';
      if (modalTier) modalTier.textContent = 'Command Center (All 5 Apps)';
    } else if (state.tier === 'pro') {
      if (label) label.textContent = 'Altitude Pro';
      if (dot) dot.className = 'w-2 h-2 rounded-full bg-sky-400';
      if (modalTier) modalTier.textContent = 'Altitude Pro (4 Individual Apps)';
    } else {
      if (label) label.textContent = 'Free';
      if (dot) dot.className = 'w-2 h-2 rounded-full bg-emerald-400';
      if (modalTier) modalTier.textContent = 'Flight Plan (2 Free Apps)';
    }

    // Update sidebar switcher
    const list = document.getElementById('app-switcher-list');
    if (list) {
      list.innerHTML = APPS.map((app) => {
        const isActive = state.activeApp === app.id;
        const unlocked = hasAccess(app.tier);
        const btnCls = isActive
          ? 'bg-sky-500/15 border-sky-400/50 text-white shadow-sm'
          : 'bg-slate-900/50 border-transparent hover:bg-slate-800/70 text-slate-300';
        const nameCls = isActive ? 'text-white' : 'text-slate-200';

        let badgeHtml = '';
        if (app.badge && !unlocked) {
          const badgeTone =
            app.badge === 'CMD'
              ? 'bg-amber-500/15 text-amber-300 border-amber-400/30'
              : 'bg-sky-500/15 text-sky-300 border-sky-400/30';
          badgeHtml =
            '<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase border ' +
            badgeTone +
            '">' +
            '<svg class="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5">' +
            '<path stroke-linecap="round" stroke-linejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"></path>' +
            '</svg>' +
            app.badge +
            '</span>';
        } else if (app.badge && unlocked) {
          const badgeTone =
            app.badge === 'CMD'
              ? 'bg-teal-500/15 text-teal-300 border-teal-400/30'
              : 'bg-sky-500/15 text-sky-300 border-sky-400/30';
          badgeHtml =
            '<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase border ' +
            badgeTone +
            '">' +
            app.badge +
            '</span>';
        }

        return (
          '<button type="button" data-app-tab="' +
          app.id +
          '" class="flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-left transition-all shrink-0 lg:w-full border ' +
          btnCls +
          '">' +
          '<div class="min-w-0"><div class="text-xs font-bold truncate ' +
          nameCls +
          '">' +
          escapeHtml(app.name) +
          '</div></div>' +
          badgeHtml +
          '</button>'
        );
      }).join('');
    }

    // Show active panel
    APPS.forEach((app) => {
      const panel = document.getElementById('panel-' + app.id);
      if (panel) {
        panel.classList.toggle('hidden', app.id !== state.activeApp);
      }
    });

    // Show active license key in modal if activated
    const activeLicEl = document.getElementById('active-license-display');
    if (activeLicEl) {
      if (state.licenseKey && state.tier !== 'free') {
        activeLicEl.textContent = 'Active License Key: ' + state.licenseKey;
        activeLicEl.classList.remove('hidden');
      } else {
        activeLicEl.textContent = '';
        activeLicEl.classList.add('hidden');
      }
    }

    // Lock overlay for gated apps
    const activeMeta = APPS.find((a) => a.id === state.activeApp) || APPS[0];
    const overlay = document.getElementById('tier-lock-overlay');
    if (overlay) {
      const locked = !hasAccess(activeMeta.tier);
      overlay.classList.toggle('hidden', !locked);
      if (locked) {
        const tierName = activeMeta.tier === 'command' ? 'Command Center' : 'Altitude Pro';
        const reqBadge = document.getElementById('lock-tier-badge');
        const reqTitle = document.getElementById('lock-app-title');
        const reqDesc = document.getElementById('lock-app-desc');
        if (reqBadge) reqBadge.textContent = 'Requires ' + tierName;
        if (reqTitle) reqTitle.textContent = 'Unlock ' + activeMeta.name;
        if (reqDesc) {
          reqDesc.textContent =
            activeMeta.name +
            ' is included in the ' +
            tierName +
            ' tier. Subscribe via Stripe Checkout to unlock immediate access, or enter your existing license key.';
        }
      }
    }
  }

  function setTier(newTier, silent) {
    state.tier = newTier;
    saveState();
    renderTierChrome();
    if (!silent) {
      const names = {
        free: 'Flight Plan (Free)',
        pro: 'Altitude Pro',
        command: 'Command Center (All 5 Apps)'
      };
      showToast('Active plan updated to ' + (names[newTier] || newTier) + '.', 'success');
    }
  }

  // ---------------- App 1: Decision Altitude ----------------
  function computeDecision() {
    const d = state.decision;
    const totalWeight = d.criteria.reduce((sum, c) => sum + Number(c.weight), 0) || 1;
    const criteriaWithPct = d.criteria.map((c) => ({
      ...c,
      pct: Math.round((Number(c.weight) / totalWeight) * 100)
    }));

    const scoredOptions = d.options.map((opt) => {
      const weightedSum = d.criteria.reduce((sum, c) => {
        const s = Number(opt.scores[c.id] || 1);
        return sum + s * Number(c.weight);
      }, 0);
      const score = (weightedSum / totalWeight) * 10;
      return { ...opt, score };
    });

    const sorted = scoredOptions.slice().sort((a, b) => b.score - a.score);
    const winner = sorted[0];
    const runnerUp = sorted[1];
    const margin = winner.score - runnerUp.score;

    return { criteriaWithPct, scoredOptions, winner, runnerUp, margin };
  }

  function renderDecisionStructure() {
    const d = state.decision;
    const critContainer = document.getElementById('da-criteria-container');
    if (critContainer) {
      critContainer.innerHTML = d.criteria
        .map(
          (c) =>
            '<div class="space-y-1.5">' +
            '<div class="flex items-center justify-between gap-2">' +
            '<input type="text" data-da-crit-name="' +
            c.id +
            '" value="' +
            escapeHtml(c.name) +
            '" class="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-xs font-semibold text-white w-44 outline-none focus:border-teal-400">' +
            '<span data-da-crit-pct="' +
            c.id +
            '" class="text-xs font-bold text-teal-300">0%</span>' +
            '</div>' +
            '<div class="flex items-center gap-2">' +
            '<input type="range" min="1" max="10" value="' +
            c.weight +
            '" data-da-crit-weight="' +
            c.id +
            '" class="flex-1 slider-teal">' +
            '<span data-da-crit-wval="' +
            c.id +
            '" class="text-[11px] font-bold text-slate-300 w-9 text-right">' +
            c.weight +
            '/10</span>' +
            '</div>' +
            '</div>'
        )
        .join('');
    }

    const optContainer = document.getElementById('da-options-container');
    if (optContainer) {
      optContainer.innerHTML = d.options
        .map(
          (opt, idx) =>
            '<div class="glass-subcard rounded-xl p-4 space-y-3">' +
            '<div class="flex items-center justify-between gap-3">' +
            '<div class="flex items-center gap-2 flex-1">' +
            '<span class="px-2 py-0.5 rounded bg-slate-900 text-[10px] font-bold text-slate-400">OPT ' +
            (idx + 1) +
            '</span>' +
            '<input type="text" data-da-opt-name="' +
            opt.id +
            '" value="' +
            escapeHtml(opt.name) +
            '" class="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-xs font-bold text-white outline-none focus:border-sky-400">' +
            '</div>' +
            '<span data-da-opt-total="' +
            opt.id +
            '" class="px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-400/30 text-xs font-extrabold text-sky-300">0.0 pts</span>' +
            '</div>' +
            '<div class="grid grid-cols-1 sm:grid-cols-3 gap-3">' +
            d.criteria
              .map((c) => {
                const key = opt.id + '_' + c.id;
                const val = opt.scores[c.id];
                return (
                  '<div class="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5">' +
                  '<div class="flex items-center justify-between text-[11px] mb-1">' +
                  '<span data-da-opt-clabel="' +
                  c.id +
                  '" class="text-slate-300 truncate">' +
                  escapeHtml(c.name) +
                  '</span>' +
                  '<span data-da-opt-sval="' +
                  key +
                  '" class="font-bold text-sky-300">' +
                  val +
                  '/10</span>' +
                  '</div>' +
                  '<input type="range" min="1" max="10" value="' +
                  val +
                  '" data-da-opt-score="' +
                  key +
                  '" class="w-full">' +
                  '</div>'
                );
              })
              .join('') +
            '</div>' +
            '</div>'
        )
        .join('');
    }
  }

  function updateDecisionUI() {
    const d = state.decision;
    const { criteriaWithPct, scoredOptions, winner, margin } = computeDecision();

    // Reversibility toggle
    const btnTwo = document.getElementById('da-rev-two');
    const btnOne = document.getElementById('da-rev-one');
    if (btnTwo && btnOne) {
      if (d.reversibility === 'two') {
        btnTwo.className = 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500 text-slate-950 whitespace-nowrap';
        btnOne.className = 'px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-400 hover:text-white whitespace-nowrap';
      } else {
        btnTwo.className = 'px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-400 hover:text-white whitespace-nowrap';
        btnOne.className = 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-400 text-slate-950 whitespace-nowrap';
      }
    }

    // Cognitive load
    const loadInput = document.getElementById('da-load');
    const loadVal = document.getElementById('da-load-val');
    if (loadInput) loadInput.value = d.load;
    if (loadVal) {
      loadVal.textContent = d.load + ' / 10';
      loadVal.className =
        d.load >= 7
          ? 'px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-500/15 text-rose-300 border border-rose-400/35'
          : d.load >= 5
          ? 'px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-500/15 text-amber-300 border border-amber-400/35'
          : 'px-2.5 py-1 rounded-lg text-xs font-bold bg-sky-500/15 text-sky-300 border border-sky-400/30';
    }

    // Guardrail alert
    const guardrail = document.getElementById('da-guardrail');
    if (guardrail) {
      if (d.reversibility === 'one' && d.load >= 7) {
        guardrail.className =
          'rounded-xl border border-rose-400/40 bg-rose-500/10 p-3.5 text-xs text-rose-200 leading-relaxed';
        guardrail.innerHTML =
          '<strong class="uppercase tracking-wider text-rose-300">Decision Guardrail Active:</strong> Irreversible One-Way Door decision paired with elevated cognitive load (' +
          d.load +
          '/10). Defer final commitment 24 hours, conduct a structured pre-mortem, and require independent peer verification.';
      } else if (d.reversibility === 'one') {
        guardrail.className =
          'rounded-xl border border-amber-400/35 bg-amber-500/10 p-3.5 text-xs text-amber-200 leading-relaxed';
        guardrail.innerHTML =
          '<strong class="uppercase tracking-wider text-amber-300">One-Way Door Protocol:</strong> This decision is difficult to reverse. Validate downside assumptions and second-order operational impacts before execution.';
      } else if (d.load >= 7) {
        guardrail.className =
          'rounded-xl border border-amber-400/35 bg-amber-500/10 p-3.5 text-xs text-amber-200 leading-relaxed';
        guardrail.innerHTML =
          '<strong class="uppercase tracking-wider text-amber-300">Elevated Cognitive Load (' +
          d.load +
          '/10):</strong> Keep execution bounded to a reversible pilot and document explicit rollback triggers.';
      } else {
        guardrail.className = 'hidden';
        guardrail.innerHTML = '';
      }
    }

    // Update weights & labels
    criteriaWithPct.forEach((c) => {
      const pctEl = document.querySelector('[data-da-crit-pct="' + c.id + '"]');
      const wvalEl = document.querySelector('[data-da-crit-wval="' + c.id + '"]');
      if (pctEl) pctEl.textContent = c.pct + '%';
      if (wvalEl) wvalEl.textContent = c.weight + '/10';
      document.querySelectorAll('[data-da-opt-clabel="' + c.id + '"]').forEach((lbl) => {
        lbl.textContent = c.name || 'Criterion';
      });
    });

    // Update option scores
    scoredOptions.forEach((opt) => {
      const totalEl = document.querySelector('[data-da-opt-total="' + opt.id + '"]');
      if (totalEl) totalEl.textContent = opt.score.toFixed(1) + ' pts';
      d.criteria.forEach((c) => {
        const key = opt.id + '_' + c.id;
        const svalEl = document.querySelector('[data-da-opt-sval="' + key + '"]');
        if (svalEl) svalEl.textContent = opt.scores[c.id] + '/10';
      });
    });

    // Recommendation card
    const recEl = document.getElementById('da-recommendation');
    if (recEl) {
      const revText =
        d.reversibility === 'two' ? 'Two-Way Door (Reversible)' : 'One-Way Door (Irreversible)';
      const isTie = Math.abs(margin) < 0.05;
      recEl.innerHTML =
        '<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">' +
        '<div>' +
        '<div class="text-[11px] font-bold uppercase tracking-wider text-emerald-400">' +
        (isTie ? 'Statistical Tie — Review Risk Resilience' : 'Recommended Option') +
        '</div>' +
        '<div class="text-xl font-extrabold text-white mt-0.5">' +
        escapeHtml(winner.name || 'Option 1') +
        '</div>' +
        '<div class="text-xs text-slate-300 mt-1">Reversibility: ' +
        revText +
        ' | Cognitive Load: ' +
        d.load +
        '/10</div>' +
        '</div>' +
        '<div class="flex items-center gap-3">' +
        '<div class="rounded-xl bg-slate-950/75 border border-slate-700 px-4 py-2.5 text-center">' +
        '<div class="text-[10px] uppercase text-slate-400 font-semibold">Score</div>' +
        '<div class="text-xl font-extrabold text-emerald-400">' +
        winner.score.toFixed(1) +
        '</div>' +
        '</div>' +
        '<div class="rounded-xl bg-slate-950/75 border border-slate-700 px-4 py-2.5 text-center">' +
        '<div class="text-[10px] uppercase text-slate-400 font-semibold">Lead Margin</div>' +
        '<div class="text-xl font-extrabold text-sky-300">+' +
        margin.toFixed(1) +
        '</div>' +
        '</div>' +
        '</div>' +
        '</div>';
    }
  }

  // ---------------- App 2: Cognitive Radar ----------------
  const RADAR_AXES = [
    {
      key: 'cognitiveLoad',
      label: 'Cognitive Load',
      hint: '1 = Clear, 10 = Overloaded',
      inverse: true,
      sliderCls: 'slider-amber',
      valCls: 'text-amber-300'
    },
    {
      key: 'attentionBandwidth',
      label: 'Attention Bandwidth',
      hint: '1 = Fragmented, 10 = Sharp',
      inverse: false,
      sliderCls: 'slider-teal',
      valCls: 'text-teal-300'
    },
    {
      key: 'decisionFatigue',
      label: 'Decision Fatigue',
      hint: '1 = Fresh, 10 = Depleted',
      inverse: true,
      sliderCls: 'slider-amber',
      valCls: 'text-amber-300'
    },
    {
      key: 'stressResilience',
      label: 'Stress Resilience',
      hint: '1 = Strained, 10 = Grounded',
      inverse: false,
      sliderCls: 'slider-teal',
      valCls: 'text-teal-300'
    },
    {
      key: 'recoveryIndex',
      label: 'Recovery Index',
      hint: '1 = Poor Sleep, 10 = Restored',
      inverse: false,
      sliderCls: 'slider-teal',
      valCls: 'text-teal-300'
    }
  ];

  function renderRadarStructure() {
    const container = document.getElementById('cr-sliders-container');
    if (!container) return;
    container.innerHTML = RADAR_AXES.map((ax) => {
      const val = state.radar[ax.key];
      return (
        '<div class="glass-subcard rounded-xl p-3.5">' +
        '<div class="flex items-center justify-between mb-1">' +
        '<div>' +
        '<span class="text-xs font-bold text-white">' +
        ax.label +
        '</span>' +
        '<span class="text-[10px] text-slate-400 ml-2">' +
        ax.hint +
        '</span>' +
        '</div>' +
        '<span data-cr-val="' +
        ax.key +
        '" class="text-xs font-extrabold ' +
        ax.valCls +
        '">' +
        val +
        ' / 10</span>' +
        '</div>' +
        '<input type="range" min="1" max="10" value="' +
        val +
        '" data-cr-slider="' +
        ax.key +
        '" class="w-full ' +
        ax.sliderCls +
        '">' +
        '</div>'
      );
    }).join('');
  }

  function computeRadar() {
    const normalized = RADAR_AXES.map((ax) => {
      const raw = Number(state.radar[ax.key]);
      return ax.inverse ? 11 - raw : raw;
    });
    const score = Math.round((normalized.reduce((a, b) => a + b, 0) / 50) * 100);
    return { normalized, score };
  }

  function updateRadarUI() {
    const { normalized, score } = computeRadar();

    RADAR_AXES.forEach((ax) => {
      const valEl = document.querySelector('[data-cr-val="' + ax.key + '"]');
      if (valEl) valEl.textContent = state.radar[ax.key] + ' / 10';
    });

    const headerEl = document.getElementById('cr-readiness-header');
    if (headerEl) {
      headerEl.textContent = score + ' / 100';
      headerEl.className =
        'text-lg font-extrabold ' +
        (score >= 75 ? 'text-emerald-400' : score >= 55 ? 'text-amber-300' : 'text-rose-400');
    }

    // Render SVG 5-axis radar chart
    const svg = document.getElementById('cr-radar-svg');
    if (svg) {
      const cx = 220;
      const cy = 156;
      const maxR = 88;
      const angles = RADAR_AXES.map((_, i) => -Math.PI / 2 + (i * 2 * Math.PI) / 5);

      const ringPolys = [0.25, 0.5, 0.75, 1].map((frac) => {
        const pts = angles
          .map((a) => (cx + maxR * frac * Math.cos(a)).toFixed(1) + ',' + (cy + maxR * frac * Math.sin(a)).toFixed(1))
          .join(' ');
        return (
          '<polygon points="' +
          pts +
          '" fill="none" stroke="rgba(148,163,184,0.22)" stroke-width="1"></polygon>'
        );
      });

      const spokesAndLabels = angles
        .map((a, i) => {
          const x2 = (cx + maxR * Math.cos(a)).toFixed(1);
          const y2 = (cy + maxR * Math.sin(a)).toFixed(1);
          const labelR = i === 0 ? maxR + 18 : maxR + 16;
          const lx = cx + labelR * Math.cos(a);
          const ly = cy + labelR * Math.sin(a);
          let anchor = 'middle';
          let dy = 0;
          if (i === 0) {
            anchor = 'middle';
            dy = -2;
          } else if (i === 1 || i === 2) {
            anchor = 'start';
            dy = i === 1 ? 3 : 8;
          } else {
            anchor = 'end';
            dy = i === 4 ? 3 : 8;
          }
          return (
            '<line x1="' +
            cx +
            '" y1="' +
            cy +
            '" x2="' +
            x2 +
            '" y2="' +
            y2 +
            '" stroke="rgba(148,163,184,0.22)" stroke-width="1"></line>' +
            '<text x="' +
            lx.toFixed(1) +
            '" y="' +
            (ly + dy).toFixed(1) +
            '" text-anchor="' +
            anchor +
            '" fill="#CBD5E1" font-size="10.5" font-weight="600">' +
            RADAR_AXES[i].label +
            '</text>'
          );
        })
        .join('');

      const dataPoints = normalized.map((n, i) => {
        const frac = n / 10;
        const a = angles[i];
        return {
          x: (cx + maxR * frac * Math.cos(a)).toFixed(1),
          y: (cy + maxR * frac * Math.sin(a)).toFixed(1)
        };
      });

      const polyStr = dataPoints.map((p) => p.x + ',' + p.y).join(' ');
      const circles = dataPoints
        .map(
          (p) =>
            '<circle cx="' +
            p.x +
            '" cy="' +
            p.y +
            '" r="4.5" fill="#2DD4BF" stroke="#0B1120" stroke-width="1.5"></circle>'
        )
        .join('');

      svg.innerHTML =
        ringPolys.join('') +
        spokesAndLabels +
        '<polygon points="' +
        polyStr +
        '" fill="rgba(56,189,248,0.24)" stroke="#38BDF8" stroke-width="2.5" stroke-linejoin="round"></polygon>' +
        circles;
    }

    const adviceCard = document.getElementById('cr-advice-card');
    if (adviceCard) {
      let borderCls = 'border-emerald-400';
      let title = 'Optimal Executive Altitude';
      let body =
        'Your five-axis readiness score is ' +
        score +
        '/100. Cognitive reserves are strong. Prioritize complex strategic decisions and deep analytical work during your next peak focus window.';
      if (score < 55) {
        borderCls = 'border-rose-400';
        title = 'Cognitive Depletion Warning';
        body =
          'Your five-axis readiness score is ' +
          score +
          '/100. Executive bandwidth is constrained. Defer irreversible One-Way Door decisions, offload non-critical tasks, and execute an immediate 20-minute recovery reset.';
      } else if (score < 75) {
        borderCls = 'border-amber-400';
        title = 'Moderate Operational Strain';
        body =
          'Your five-axis readiness score is ' +
          score +
          '/100. Reserves are serviceable but trending down. Batch routine communications, protect a single 90-minute focus block, and verify high-stakes outputs with a peer.';
      }
      adviceCard.className = 'glass-subcard rounded-xl p-4 border-l-4 ' + borderCls;
      adviceCard.innerHTML =
        '<div class="text-xs font-bold uppercase tracking-wider text-white">' +
        title +
        '</div>' +
        '<p class="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">' +
        body +
        '</p>';
    }
  }

  // ---------------- App 3: Workday Optimizer ----------------
  const COMPLEXITY_LABELS = {
    routine: 'Routine Operational Execution',
    analytical: 'Analytical Problem Solving',
    strategic: 'High-Stakes Strategic Architecture'
  };

  function buildWorkdayTimeline() {
    const w = state.workday;
    let cursor = Math.round(Number(w.peak) * 60);
    const blocks = [];

    function pushBlock(title, desc, durationMins, tone) {
      const startStr = formatMinutes(cursor);
      const endStr = formatMinutes(cursor + durationMins);
      cursor += durationMins;
      blocks.push({ title, desc, range: startStr + ' to ' + endStr, tone });
    }

    const compLabel = COMPLEXITY_LABELS[w.complexity] || COMPLEXITY_LABELS.analytical;
    const sprint1Desc =
      w.complexity === 'strategic'
        ? 'Protected deep work for irreversible architecture decisions. Zero reactive messaging.'
        : w.complexity === 'routine'
        ? 'High-throughput batch execution of operational checklists while mental clarity is highest.'
        : 'Zero notifications. Single-task execution at peak neurochemical alertness.';

    pushBlock('Deep Focus Sprint 1: ' + compLabel, sprint1Desc, 90, 'sky');
    pushBlock(
      'Ultradian Recovery Reset (20 Minutes)',
      'Step away from screens, hydrate, and allow working memory consolidation.',
      20,
      'emerald'
    );
    pushBlock(
      'Deep Focus Sprint 2: Secondary High-Value Output',
      'Complete deliverables that depend on high cognitive precision.',
      90,
      'sky'
    );
    pushBlock(
      'Midday Recharge and Nutrition Buffer',
      'Protect glucose stability and prevent afternoon attention drift.',
      45,
      'emerald'
    );

    const meetingHours = Number(w.meetings);
    if (meetingHours > 0) {
      pushBlock(
        'Batched Synchronous Meetings (' + meetingHours.toFixed(1) + ' Hours)',
        'Cluster stakeholder calls together to avoid fragmenting morning deep work.',
        Math.round(meetingHours * 60),
        'amber'
      );
    }

    pushBlock(
      'Low-Load Administration and Next-Day Pre-Flight',
      'Process asynchronous email, log key decisions, and set tomorrow top three priorities.',
      60,
      'teal'
    );

    return blocks;
  }

  function updateWorkdayUI() {
    const w = state.workday;
    const peakEl = document.getElementById('wo-peak');
    const meetEl = document.getElementById('wo-meetings');
    const meetVal = document.getElementById('wo-meetings-val');
    const compEl = document.getElementById('wo-complexity');
    const timelineEl = document.getElementById('wo-timeline');

    if (peakEl) peakEl.value = String(w.peak);
    if (meetEl) meetEl.value = String(w.meetings);
    if (meetVal) meetVal.textContent = Number(w.meetings).toFixed(1) + ' hrs';
    if (compEl) compEl.value = w.complexity;

    const toneMap = {
      sky: 'border-l-sky-400 bg-sky-500/10',
      emerald: 'border-l-emerald-400 bg-emerald-500/10',
      amber: 'border-l-amber-400 bg-amber-500/10',
      teal: 'border-l-teal-400 bg-teal-500/10'
    };

    const blocks = buildWorkdayTimeline();
    if (timelineEl) {
      timelineEl.innerHTML = blocks
        .map(
          (b) =>
            '<div class="rounded-xl border border-slate-400/15 border-l-4 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ' +
            toneMap[b.tone] +
            '">' +
            '<div>' +
            '<div class="text-xs sm:text-sm font-bold text-white">' +
            escapeHtml(b.title) +
            '</div>' +
            '<div class="text-[11px] text-slate-300 mt-0.5">' +
            escapeHtml(b.desc) +
            '</div>' +
            '</div>' +
            '<div class="px-3 py-1 rounded-lg bg-slate-950/70 border border-slate-700 text-xs font-mono font-bold text-slate-200 shrink-0 self-start sm:self-center">' +
            escapeHtml(b.range) +
            '</div>' +
            '</div>'
        )
        .join('');
    }
  }

  // ---------------- App 4: Shift & Rest Optimizer ----------------
  function computeShift() {
    const s = state.shift;
    const start = Number(s.start);
    const duration = Number(s.duration);
    const consecutive = Number(s.consecutive);
    const sleep = Number(s.sleep);

    let nadir = 0;
    for (let i = 0; i < duration; i++) {
      const hour = (start + i) % 24;
      if (hour >= 2 && hour < 6) nadir++;
    }

    const rawRisk =
      nadir * 8 +
      Math.max(0, duration - 8) * 5 +
      (consecutive - 1) * 6 +
      Math.max(0, 8 - sleep) * 8.5;
    const risk = Math.min(100, Math.max(8, Math.round(rawRisk)));

    const shiftEnd = (start + duration) % 24;
    const caffeineCutoff = (shiftEnd - 5 + 24) % 24;

    const protocols = [];
    protocols.push(
      'Caffeine Cutoff Window: Cease caffeine intake by ' +
        formatHour24(caffeineCutoff) +
        ' to preserve post-shift sleep architecture.'
    );
    if (nadir > 0) {
      protocols.push(
        'Circadian Nadir Mitigation: This shift crosses ' +
          nadir +
          ' ' +
          (nadir === 1 ? 'hour' : 'hours') +
          ' of the biological low (02:00 to 06:00). Mandate dual-verification on safety-critical tasks.'
      );
    } else {
      protocols.push(
        'Circadian Alignment Advantage: Shift avoids the 02:00 to 06:00 biological nadir. Maintain light exposure early in duty and hydrate every 90 minutes.'
      );
    }
    if (sleep < 6.5) {
      protocols.push(
        'Acute Sleep Debt Alert: Prior sleep is below 6.5 hours. Schedule a 20-minute pre-duty prophylactic nap and enforce a minimum 10-hour protected rest window after duty.'
      );
    } else if (consecutive >= 4) {
      protocols.push(
        'Cumulative Duty Load: ' +
          consecutive +
          ' consecutive shifts elevate vigilance drift. Rotate high-load positions every 90 minutes and protect a full recovery block.'
      );
    } else {
      protocols.push(
        'Post-Duty Wind-Down: Anchor a cool, dark sleep window within 90 minutes of duty release to protect REM consolidation.'
      );
    }

    let riskLabel = 'Low Fatigue Risk';
    let pillCls = 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50';
    let barCls = 'bg-emerald-400';
    if (risk >= 80) {
      riskLabel = 'Critical Fatigue Risk';
      pillCls = 'bg-rose-500/20 text-rose-300 border-rose-400/50';
      barCls = 'bg-rose-400';
    } else if (risk >= 60) {
      riskLabel = 'High Fatigue Risk';
      pillCls = 'bg-amber-500/20 text-amber-300 border-amber-400/50';
      barCls = 'bg-amber-400';
    } else if (risk >= 35) {
      riskLabel = 'Moderate Fatigue Risk';
      pillCls = 'bg-sky-500/20 text-sky-300 border-sky-400/50';
      barCls = 'bg-sky-400';
    }

    return { nadir, risk, riskLabel, pillCls, barCls, protocols, caffeineCutoff };
  }

  function updateShiftUI() {
    const s = state.shift;
    const res = computeShift();

    const setVal = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    const setInput = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = String(val);
    };

    setInput('sr-start', s.start);
    setInput('sr-duration', s.duration);
    setInput('sr-consecutive', s.consecutive);
    setInput('sr-sleep', s.sleep);

    setVal('sr-start-val', formatHour24(s.start));
    setVal('sr-duration-val', s.duration + ' hours');
    setVal('sr-consecutive-val', s.consecutive + (Number(s.consecutive) === 1 ? ' shift' : ' shifts'));
    setVal('sr-sleep-val', Number(s.sleep).toFixed(1) + ' hours');

    const pill = document.getElementById('sr-risk-pill');
    if (pill) {
      pill.className =
        'px-3.5 py-1.5 rounded-full text-xs font-bold border self-start sm:self-center ' + res.pillCls;
      pill.textContent = res.riskLabel + ' (' + res.risk + '/100)';
    }

    const out = document.getElementById('sr-output');
    if (out) {
      out.innerHTML =
        '<div class="lg:col-span-5 glass-subcard rounded-2xl p-5 flex flex-col justify-between">' +
        '<div>' +
        '<div class="text-xs font-bold uppercase tracking-wider text-slate-400">Fatigue Risk Index</div>' +
        '<div class="text-4xl font-extrabold text-white mt-2">' +
        res.risk +
        '<span class="text-base text-slate-400 font-semibold"> / 100</span></div>' +
        '<div class="w-full h-3 rounded-full bg-slate-900 border border-slate-700 overflow-hidden mt-3">' +
        '<div class="h-full ' +
        res.barCls +
        ' transition-all duration-300" style="width:' +
        res.risk +
        '%"></div>' +
        '</div>' +
        '</div>' +
        '<div class="mt-4 pt-3 border-t border-slate-400/15 text-xs text-slate-300">Circadian Nadir Overlap: <strong class="text-white">' +
        res.nadir +
        ' ' +
        (res.nadir === 1 ? 'hour' : 'hours') +
        '</strong></div>' +
        '</div>' +
        '<div class="lg:col-span-7 glass-subcard rounded-2xl p-5 space-y-2.5">' +
        '<div class="text-xs font-bold uppercase tracking-wider text-teal-300">Science-Backed Recovery Protocols</div>' +
        '<ul class="space-y-2 text-xs sm:text-sm text-slate-200 leading-relaxed">' +
        res.protocols
          .map(
            (p) =>
              '<li class="flex items-start gap-2">' +
              '<span class="w-1.5 h-1.5 rounded-full bg-sky-400 mt-2 shrink-0"></span>' +
              '<span>' +
              escapeHtml(p) +
              '</span>' +
              '</li>'
          )
          .join('') +
        '</ul>' +
        '</div>';
    }
  }

  // ---------------- App 5: Operational Tempo Optimizer ----------------
  function computeTempo() {
    const t = state.tempo;
    const size = Number(t.size);
    const tasks = Number(t.tasks);
    const interruptions = Number(t.interruptions);
    const buffer = Number(t.buffer);

    const density = tasks / size;
    const wipCap = Math.max(2, Math.round(size * 1.8 * (1 - buffer / 100)));
    const drift = Math.min(
      100,
      Math.max(5, Math.round(density * 24 + interruptions * 5 - buffer * 0.6))
    );

    let pillText = 'Sustainable Operational Tempo';
    let pillCls = 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50';
    let borderCls = 'border-emerald-400';
    let guidance =
      'Nominal Tempo Envelope: Task density (' +
      density.toFixed(1) +
      ' per operator) and resilience buffer (' +
      buffer +
      '%) support high procedural reliability. Maintain WIP cap at ' +
      wipCap +
      ' tasks and run standard shift handoffs.';

    if (drift >= 70) {
      pillText = 'Critical Saturation Warning';
      pillCls = 'bg-rose-500/20 text-rose-300 border-rose-400/50';
      borderCls = 'border-rose-400';
      guidance =
        'Immediate Operational Drift Alert: Task density (' +
        density.toFixed(1) +
        ' per operator) combined with high interruption load threatens procedural compliance. Freeze non-essential intake, cap active tasks at ' +
        wipCap +
        ', and institute a dedicated triage lead.';
    } else if (drift >= 45) {
      pillText = 'Elevated Drift Risk';
      pillCls = 'bg-amber-500/20 text-amber-300 border-amber-400/50';
      borderCls = 'border-amber-400';
      guidance =
        'Caution — Tempo Compression: Task load (' +
        density.toFixed(1) +
        ' per operator) is approaching saturation. Shield operators from unscheduled interruptions, enforce a WIP cap of ' +
        wipCap +
        ' tasks, and review staffing buffer before adding new work.';
    }

    return { density, wipCap, drift, pillText, pillCls, borderCls, guidance };
  }

  function updateTempoUI() {
    const t = state.tempo;
    const res = computeTempo();

    const setVal = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    const setInput = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = String(val);
    };

    setInput('ot-size', t.size);
    setInput('ot-tasks', t.tasks);
    setInput('ot-interruptions', t.interruptions);
    setInput('ot-buffer', t.buffer);

    setVal('ot-size-val', t.size + ' operators');
    setVal('ot-tasks-val', t.tasks + ' tasks');
    setVal('ot-interruptions-val', t.interruptions + ' / 10');
    setVal('ot-buffer-val', t.buffer + '%');

    const pill = document.getElementById('ot-drift-pill');
    if (pill) {
      pill.className =
        'px-3.5 py-1.5 rounded-full text-xs font-bold border self-start sm:self-center ' + res.pillCls;
      pill.textContent = res.pillText;
    }

    const out = document.getElementById('ot-output');
    if (out) {
      out.innerHTML =
        '<div class="grid grid-cols-1 sm:grid-cols-3 gap-4">' +
        '<div class="glass-subcard rounded-xl p-4">' +
        '<div class="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Operational Drift Index</div>' +
        '<div class="text-2xl font-extrabold text-white mt-1">' +
        res.drift +
        ' / 100</div>' +
        '</div>' +
        '<div class="glass-subcard rounded-xl p-4">' +
        '<div class="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Tasks Per Operator</div>' +
        '<div class="text-2xl font-extrabold text-sky-300 mt-1">' +
        res.density.toFixed(1) +
        '</div>' +
        '</div>' +
        '<div class="glass-subcard rounded-xl p-4">' +
        '<div class="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Recommended WIP Cap</div>' +
        '<div class="text-2xl font-extrabold text-teal-300 mt-1">' +
        res.wipCap +
        ' tasks</div>' +
        '</div>' +
        '</div>' +
        '<div class="glass-subcard rounded-xl p-4 border-l-4 ' +
        res.borderCls +
        '">' +
        '<div class="text-xs font-bold uppercase tracking-wider text-white">Recommended Tempo Adjustment</div>' +
        '<p class="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">' +
        escapeHtml(res.guidance) +
        '</p>' +
        '</div>';
    }
  }

  // ---------------- Pricing Billing Toggle ----------------
  function updateBillingUI() {
    const btnM = document.getElementById('billing-monthly');
    const btnA = document.getElementById('billing-annual');
    const pPro = document.getElementById('price-pro');
    const nPro = document.getElementById('billing-note-pro');
    const pCmd = document.getElementById('price-command');
    const nCmd = document.getElementById('billing-note-command');

    if (state.billing === 'annual') {
      if (btnA)
        btnA.className =
          'px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-sky-500 text-slate-950 flex items-center gap-2 transition-all';
      if (btnM)
        btnM.className =
          'px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-400 hover:text-white transition-all';
      if (pPro) pPro.textContent = '$23';
      if (nPro) nPro.textContent = 'Billed annually at $276 per year (20% savings).';
      if (pCmd) pCmd.textContent = '$159';
      if (nCmd) nCmd.textContent = 'Billed annually at $1,908 per year (20% savings).';
    } else {
      if (btnM)
        btnM.className =
          'px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-sky-500 text-slate-950 transition-all';
      if (btnA)
        btnA.className =
          'px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-400 hover:text-white flex items-center gap-2 transition-all';
      if (pPro) pPro.textContent = '$29';
      if (nPro) nPro.textContent = 'Billed monthly. Cancel or adjust anytime.';
      if (pCmd) pCmd.textContent = '$199';
      if (nCmd) nCmd.textContent = 'Billed monthly. Up to 15 team seats included.';
    }
  }

  // ---------------- Executive Brief Export ----------------
  function generateExecutiveBrief() {
    const header =
      'MENTAL ALTITUDE SUITE — EXECUTIVE BRIEF\n' +
      'Mental Altitude Consulting LLC | mentalaltitudeconsulting.com\n' +
      'Generated: ' +
      new Date().toLocaleString() +
      '\n' +
      '------------------------------------------------------------\n';

    if (state.activeApp === 'decision') {
      const { criteriaWithPct, scoredOptions, winner, margin } = computeDecision();
      return (
        header +
        'MODULE: Decision Altitude\n' +
        'Reversibility: ' +
        (state.decision.reversibility === 'two' ? 'Two-Way Door (Reversible)' : 'One-Way Door (Irreversible)') +
        '\nCognitive Load: ' +
        state.decision.load +
        '/10\n\nWeighted Criteria:\n' +
        criteriaWithPct.map((c) => '- ' + c.name + ': ' + c.pct + '% (' + c.weight + '/10)').join('\n') +
        '\n\nOptions Evaluated:\n' +
        scoredOptions.map((o) => '- ' + o.name + ': ' + o.score.toFixed(1) + ' pts').join('\n') +
        '\n\nRECOMMENDATION: ' +
        winner.name +
        ' (' +
        winner.score.toFixed(1) +
        ' pts, +' +
        margin.toFixed(1) +
        ' lead margin)\n'
      );
    }

    if (state.activeApp === 'radar') {
      const { score } = computeRadar();
      return (
        header +
        'MODULE: Cognitive Radar\n' +
        'Mental Altitude Readiness: ' +
        score +
        '/100\n\nFive-Axis Telemetry:\n' +
        RADAR_AXES.map((ax) => '- ' + ax.label + ': ' + state.radar[ax.key] + '/10').join('\n') +
        '\n'
      );
    }

    if (state.activeApp === 'workday') {
      const blocks = buildWorkdayTimeline();
      return (
        header +
        'MODULE: Workday Optimizer\n' +
        'Peak Start: ' +
        formatMinutes(Number(state.workday.peak) * 60) +
        ' | Meetings: ' +
        Number(state.workday.meetings).toFixed(1) +
        ' hrs | Complexity: ' +
        (COMPLEXITY_LABELS[state.workday.complexity] || state.workday.complexity) +
        '\n\nOptimal Ultradian Schedule:\n' +
        blocks.map((b) => '- [' + b.range + '] ' + b.title).join('\n') +
        '\n'
      );
    }

    if (state.activeApp === 'shift') {
      const res = computeShift();
      return (
        header +
        'MODULE: Shift & Rest Optimizer\n' +
        'Shift Start: ' +
        formatHour24(state.shift.start) +
        ' | Duration: ' +
        state.shift.duration +
        ' hrs | Consecutive: ' +
        state.shift.consecutive +
        ' | Prior Sleep: ' +
        Number(state.shift.sleep).toFixed(1) +
        ' hrs\n' +
        'Fatigue Risk Index: ' +
        res.risk +
        '/100 (' +
        res.riskLabel +
        ')\n' +
        'Circadian Nadir Overlap: ' +
        res.nadir +
        ' hours\n\nRecovery Protocols:\n' +
        res.protocols.map((p) => '- ' + p).join('\n') +
        '\n'
      );
    }

    const res = computeTempo();
    return (
      header +
      'MODULE: Operational Tempo Optimizer\n' +
      'Team Size: ' +
      state.tempo.size +
      ' operators | Critical Tasks: ' +
      state.tempo.tasks +
      ' | Interruptions: ' +
      state.tempo.interruptions +
      '/10 | Buffer: ' +
      state.tempo.buffer +
      '%\n' +
      'Operational Drift Index: ' +
      res.drift +
      '/100 (' +
      res.pillText +
      ')\n' +
      'Tasks Per Operator: ' +
      res.density.toFixed(1) +
      ' | Recommended WIP Cap: ' +
      res.wipCap +
      ' tasks\n\nGuidance:\n' +
      res.guidance +
      '\n'
    );
  }

  function copyBrief() {
    const text = generateExecutiveBrief();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => showToast('Executive brief copied to clipboard.', 'success'))
        .catch(() => fallbackCopy(text));
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast('Executive brief copied to clipboard.', 'success');
    } catch (e) {
      showToast('Unable to access clipboard in this browser.', 'warn');
    }
    ta.remove();
  }

  // ---------------- Stripe Checkout (Embedded Form + Payment Link Fallback) ----------------
  function unmountEmbeddedCheckoutForm() {
    if (activeEmbeddedForm && typeof activeEmbeddedForm.unmount === 'function') {
      try {
        activeEmbeddedForm.unmount();
      } catch (e) {
        // Ignore unmount errors
      }
    }
    activeEmbeddedForm = null;
    const mountEl = document.getElementById('checkout-form');
    if (mountEl) mountEl.innerHTML = '';
  }

  async function mountEmbeddedCheckoutForm(catalogKey) {
    const wrapper = document.getElementById('checkout-form-wrapper');
    const statusEl = document.getElementById('checkout-form-status');
    const fallbackEl = document.getElementById('checkout-fallback-actions');

    unmountEmbeddedCheckoutForm();

    const hasPublishableKey =
      typeof STRIPE_PUBLISHABLE_KEY === 'string' &&
      STRIPE_PUBLISHABLE_KEY.startsWith('pk_') &&
      !STRIPE_PUBLISHABLE_KEY.includes('REPLACE_WITH_YOUR_PUBLISHABLE_KEY');

    if (!hasPublishableKey || typeof window.Stripe !== 'function') {
      if (wrapper) wrapper.classList.add('hidden');
      if (statusEl) statusEl.classList.add('hidden');
      if (fallbackEl) fallbackEl.classList.remove('hidden');
      return;
    }

    if (wrapper) wrapper.classList.remove('hidden');
    if (statusEl) {
      statusEl.textContent = 'Loading secure Stripe payment form...';
      statusEl.classList.remove('hidden');
    }
    if (fallbackEl) fallbackEl.classList.add('hidden');

    try {
      const stripe = window.Stripe(STRIPE_PUBLISHABLE_KEY);
      const clientSecretPromise = fetch(LICENSE_API_URL + '/api/create-checkout-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planKey: catalogKey })
      })
        .then((response) => response.json())
        .then((json) => {
          if (!json || !json.client_secret) {
            throw new Error((json && json.error) || 'Missing client_secret from checkout endpoint.');
          }
          return json.client_secret;
        });

      const checkout = stripe.initCheckoutFormSdk({
        clientSecret: clientSecretPromise,
        appearance: STRIPE_EMBEDDED_APPEARANCE
      });

      const form = checkout.createForm({ layout: 'expanded' });
      activeEmbeddedForm = form;
      form.mount('#checkout-form');

      const loadActionsResult = await checkout.loadActions();
      if (statusEl) statusEl.classList.add('hidden');

      if (loadActionsResult.type === 'success') {
        form.on('confirm', async (event) => {
          try {
            await loadActionsResult.actions.confirm({ formConfirmEvent: event });
          } catch (error) {
            console.error('Payment confirmation error:', error);
            showToast('Payment confirmation failed. Please check your details and try again.', 'error');
          }
        });
      }
    } catch (err) {
      console.error('Embedded checkout initialization error:', err);
      unmountEmbeddedCheckoutForm();
      if (wrapper) wrapper.classList.add('hidden');
      if (statusEl) {
        statusEl.textContent = 'Embedded checkout unavailable — use the secure Stripe Checkout button below.';
        statusEl.classList.remove('hidden');
      }
      if (fallbackEl) fallbackEl.classList.remove('hidden');
    }
  }

  function openCheckoutModal(planKey) {
    const isCmd = planKey === 'command';
    const titleEl = document.getElementById('checkout-plan-name');
    const priceEl = document.getElementById('checkout-plan-price');
    const noteEl = document.getElementById('checkout-plan-note');
    const stripeLinkBtn = document.getElementById('btn-checkout-stripe');

    const cycle = state.billing === 'monthly' ? 'monthly' : 'annual';
    const annual = cycle === 'annual';
    const tierKey = isCmd ? 'command' : 'pro';
    const checkoutUrl = STRIPE_PAYMENT_LINKS[tierKey][cycle];
    const catalogKey = tierKey + '_' + cycle;

    if (titleEl) titleEl.textContent = isCmd ? 'Command Center' : 'Altitude Pro';
    if (priceEl) {
      priceEl.textContent = isCmd ? (annual ? '$159/mo' : '$199/mo') : annual ? '$23/mo' : '$29/mo';
    }
    if (noteEl) {
      noteEl.textContent = isCmd
        ? annual
          ? 'Annual billing ($1,908/yr) — All 5 apps + up to 15 team seats.'
          : 'Monthly billing ($199/mo) — All 5 apps + up to 15 team seats.'
        : annual
        ? 'Annual billing ($276/yr) — All 4 individual applications.'
        : 'Monthly billing ($29/mo) — All 4 individual applications.';
    }
    if (stripeLinkBtn) stripeLinkBtn.href = checkoutUrl;
    closeModal('modal-license');
    openModal('modal-checkout');
    mountEmbeddedCheckoutForm(catalogKey);
  }

  async function validateLicenseKeyRemote(key, silent) {
    const cleanKey = String(key || '').trim().toUpperCase();
    if (!cleanKey) {
      if (!silent) showToast('Please enter a license key.', 'warn');
      return false;
    }
    try {
      const res = await fetch(LICENSE_API_URL + '/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: cleanKey })
      });
      const data = await res.json();
      if (data && data.valid && (data.tier === 'pro' || data.tier === 'command')) {
        state.licenseKey = data.licenseKey || cleanKey;
        setTier(data.tier, silent);
        return true;
      }
      if (silent && state.licenseKey === cleanKey) {
        state.licenseKey = '';
        setTier('free', true);
      } else if (!silent) {
        showToast(
          (data && data.error) || 'Invalid or inactive license key. Contact drlagerberg@mentalaltitudeconsulting.com.',
          'error'
        );
      }
      return false;
    } catch (err) {
      if (!silent) {
        showToast(
          'License verification service is offline. Contact drlagerberg@mentalaltitudeconsulting.com for assistance.',
          'warn'
        );
      }
      return false;
    }
  }

  async function claimCheckoutSessionIfPresent() {
    let sessionId = '';
    try {
      const params = new URLSearchParams(window.location.search);
      sessionId = (params.get('checkout_session_id') || '').trim();
    } catch (e) {
      return;
    }
    if (!sessionId || !sessionId.startsWith('cs_')) return;

    showToast('Verifying your Stripe subscription...', 'info');
    try {
      const res = await fetch(
        LICENSE_API_URL + '/claim?session_id=' + encodeURIComponent(sessionId)
      );
      const data = await res.json();
      if (data && data.valid && data.licenseKey) {
        state.licenseKey = data.licenseKey;
        setTier(data.tier || 'pro', true);
        showToast('Subscription active! Your license key: ' + data.licenseKey, 'success');
        openModal('modal-license');
        try {
          const cleanUrl = new URL(window.location.href);
          cleanUrl.searchParams.delete('checkout_session_id');
          window.history.replaceState({}, '', cleanUrl.toString());
        } catch (e) {
          // Ignore history error
        }
      } else {
        showToast(
          (data && data.error) || 'Could not confirm checkout session. Email drlagerberg@mentalaltitudeconsulting.com.',
          'warn'
        );
      }
    } catch (err) {
      showToast(
        'Thank you for subscribing! If your key does not unlock automatically, email drlagerberg@mentalaltitudeconsulting.com.',
        'info'
      );
    }
  }

  // ---------------- Event Wiring ----------------
  function bindEvents() {
    // Sidebar app switching
    const switcher = document.getElementById('app-switcher-list');
    if (switcher) {
      switcher.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-app-tab]');
        if (!btn) return;
        state.activeApp = btn.getAttribute('data-app-tab');
        saveState();
        renderTierChrome();
      });
    }

    // Top plan badge & inline license button
    const btnPlanBadge = document.getElementById('btn-plan-badge');
    const btnManageInline = document.getElementById('btn-manage-license-inline');
    if (btnPlanBadge) btnPlanBadge.addEventListener('click', () => openModal('modal-license'));
    if (btnManageInline) btnManageInline.addEventListener('click', () => openModal('modal-license'));

    // Copy executive brief
    const btnExport = document.getElementById('btn-export-active');
    if (btnExport) btnExport.addEventListener('click', copyBrief);

    // Lock overlay buttons
    const btnLockUpgrade = document.getElementById('btn-lock-upgrade');
    const btnLockLicense = document.getElementById('btn-lock-license');
    if (btnLockUpgrade) {
      btnLockUpgrade.addEventListener('click', () => {
        const activeMeta = APPS.find((a) => a.id === state.activeApp);
        const targetPlan = activeMeta && activeMeta.tier === 'command' ? 'command' : 'pro';
        openCheckoutModal(targetPlan);
      });
    }
    if (btnLockLicense) {
      btnLockLicense.addEventListener('click', () => openModal('modal-license'));
    }

    // Decision Altitude events
    const btnRevTwo = document.getElementById('da-rev-two');
    const btnRevOne = document.getElementById('da-rev-one');
    if (btnRevTwo) {
      btnRevTwo.addEventListener('click', () => {
        state.decision.reversibility = 'two';
        saveState();
        updateDecisionUI();
      });
    }
    if (btnRevOne) {
      btnRevOne.addEventListener('click', () => {
        state.decision.reversibility = 'one';
        saveState();
        updateDecisionUI();
      });
    }

    const daLoad = document.getElementById('da-load');
    if (daLoad) {
      daLoad.addEventListener('input', (e) => {
        state.decision.load = Number(e.target.value);
        saveState();
        updateDecisionUI();
      });
    }

    const panelDecision = document.getElementById('panel-decision');
    if (panelDecision) {
      panelDecision.addEventListener('input', (e) => {
        const t = e.target;
        if (t.hasAttribute('data-da-crit-name')) {
          const cid = t.getAttribute('data-da-crit-name');
          const crit = state.decision.criteria.find((c) => c.id === cid);
          if (crit) {
            crit.name = t.value;
            saveState();
            updateDecisionUI();
          }
        } else if (t.hasAttribute('data-da-crit-weight')) {
          const cid = t.getAttribute('data-da-crit-weight');
          const crit = state.decision.criteria.find((c) => c.id === cid);
          if (crit) {
            crit.weight = Number(t.value);
            saveState();
            updateDecisionUI();
          }
        } else if (t.hasAttribute('data-da-opt-name')) {
          const oid = t.getAttribute('data-da-opt-name');
          const opt = state.decision.options.find((o) => o.id === oid);
          if (opt) {
            opt.name = t.value;
            saveState();
            updateDecisionUI();
          }
        } else if (t.hasAttribute('data-da-opt-score')) {
          const parts = t.getAttribute('data-da-opt-score').split('_');
          const opt = state.decision.options.find((o) => o.id === parts[0]);
          if (opt) {
            opt.scores[parts[1]] = Number(t.value);
            saveState();
            updateDecisionUI();
          }
        }
      });
    }

    // Cognitive Radar events
    const crSliders = document.getElementById('cr-sliders-container');
    if (crSliders) {
      crSliders.addEventListener('input', (e) => {
        const key = e.target.getAttribute('data-cr-slider');
        if (!key) return;
        state.radar[key] = Number(e.target.value);
        saveState();
        updateRadarUI();
      });
    }

    // Workday Optimizer events
    const woPeak = document.getElementById('wo-peak');
    const woMeet = document.getElementById('wo-meetings');
    const woComp = document.getElementById('wo-complexity');
    if (woPeak) {
      woPeak.addEventListener('change', (e) => {
        state.workday.peak = Number(e.target.value);
        saveState();
        updateWorkdayUI();
      });
    }
    if (woMeet) {
      woMeet.addEventListener('input', (e) => {
        state.workday.meetings = Number(e.target.value);
        saveState();
        updateWorkdayUI();
      });
    }
    if (woComp) {
      woComp.addEventListener('change', (e) => {
        state.workday.complexity = e.target.value;
        saveState();
        updateWorkdayUI();
      });
    }

    // Shift & Rest Optimizer events
    [
      ['sr-start', 'start'],
      ['sr-duration', 'duration'],
      ['sr-consecutive', 'consecutive'],
      ['sr-sleep', 'sleep']
    ].forEach(([elId, field]) => {
      const el = document.getElementById(elId);
      if (el) {
        el.addEventListener('input', (e) => {
          state.shift[field] = Number(e.target.value);
          saveState();
          updateShiftUI();
        });
      }
    });

    // Operational Tempo Optimizer events
    [
      ['ot-size', 'size'],
      ['ot-tasks', 'tasks'],
      ['ot-interruptions', 'interruptions'],
      ['ot-buffer', 'buffer']
    ].forEach(([elId, field]) => {
      const el = document.getElementById(elId);
      if (el) {
        el.addEventListener('input', (e) => {
          state.tempo[field] = Number(e.target.value);
          saveState();
          updateTempoUI();
        });
      }
    });

    // Billing toggle
    const btnMonthly = document.getElementById('billing-monthly');
    const btnAnnual = document.getElementById('billing-annual');
    if (btnMonthly) {
      btnMonthly.addEventListener('click', () => {
        state.billing = 'monthly';
        saveState();
        updateBillingUI();
      });
    }
    if (btnAnnual) {
      btnAnnual.addEventListener('click', () => {
        state.billing = 'annual';
        saveState();
        updateBillingUI();
      });
    }

    // Pricing plan buttons
    document.querySelectorAll('[data-select-plan]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const plan = btn.getAttribute('data-select-plan');
        if (plan === 'free') {
          setTier('free');
          const ws = document.getElementById('workspace');
          if (ws) ws.scrollIntoView({ behavior: 'smooth' });
        } else {
          openCheckoutModal(plan);
        }
      });
    });

    // License Modal actions
    const btnResetFree = document.getElementById('btn-reset-free');
    if (btnResetFree) {
      btnResetFree.addEventListener('click', () => {
        state.licenseKey = '';
        setTier('free');
        closeModal('modal-license');
      });
    }

    const formLicense = document.getElementById('form-license-key');
    if (formLicense) {
      formLicense.addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = document.getElementById('input-license-key');
        const submitBtn = document.getElementById('btn-activate-license');
        const key = (input ? input.value : '').trim().toUpperCase();
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = 'Checking...';
        }
        const ok = await validateLicenseKeyRemote(key, false);
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Activate';
        }
        if (ok) {
          if (input) input.value = '';
          closeModal('modal-license');
        }
      });
    }

    const btnLicPro = document.getElementById('btn-license-to-pro');
    const btnLicCmd = document.getElementById('btn-license-to-command');
    if (btnLicPro) btnLicPro.addEventListener('click', () => openCheckoutModal('pro'));
    if (btnLicCmd) btnLicCmd.addEventListener('click', () => openCheckoutModal('command'));

    const btnCheckoutConsult = document.getElementById('btn-checkout-consult');
    if (btnCheckoutConsult) {
      btnCheckoutConsult.addEventListener('click', () => {
        closeModal('modal-checkout');
        openModal('modal-consult');
      });
    }

    // Consultation Modal
    const btnOpenConsult = document.getElementById('btn-open-consult');
    if (btnOpenConsult) {
      btnOpenConsult.addEventListener('click', () => openModal('modal-consult'));
    }

    const formConsult = document.getElementById('form-consult');
    if (formConsult) {
      formConsult.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = (document.getElementById('consult-name') || {}).value || '';
        const org = (document.getElementById('consult-org') || {}).value || '';
        const focus = (document.getElementById('consult-focus') || {}).value || '';
        closeModal('modal-consult');
        formConsult.reset();
        showToast(
          'Opening secure Stripe checkout ($350) for ' + (name.trim() || 'your session') + ' — calendar opens immediately after payment.',
          'success'
        );
        window.open(CONSULT_BOOKING_URL, '_blank', 'noopener,noreferrer');
      });
    }

    // Close modals via button, backdrop click, or Escape
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
    });

    document.querySelectorAll('.ma-suite-modal').forEach((modal) => {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) closeModal(modal.id);
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.ma-suite-modal:not(.hidden)').forEach((m) => closeModal(m.id));
      }
    });
  }

  function init() {
    // If localStorage had an old unverified demo tier without a real license key, reset to free
    if (state.tier !== 'free' && !state.licenseKey) {
      state.tier = 'free';
      saveState();
    }
    renderDecisionStructure();
    renderRadarStructure();
    updateDecisionUI();
    updateRadarUI();
    updateWorkdayUI();
    updateShiftUI();
    updateTempoUI();
    updateBillingUI();
    renderTierChrome();
    bindEvents();
    claimCheckoutSessionIfPresent();
    if (state.licenseKey && state.tier !== 'free') {
      validateLicenseKeyRemote(state.licenseKey, true);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
