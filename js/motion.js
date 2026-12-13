(function (root) {
  'use strict';

  var shockTween = null;

  function prefersReducedMotion() {
    return typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function hasGsap() {
    return typeof root.gsap !== 'undefined' && !prefersReducedMotion();
  }

  function animateEntrance() {
    if (!hasGsap()) return;
    root.gsap.fromTo(
      '.answer-banner, .kpi-card',
      { y: 10, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.42, stagger: 0.04, ease: 'power2.out', clearProps: 'transform,opacity' }
    );
  }

  function animateTabSwitch(panelEl) {
    if (!hasGsap() || !panelEl) return;
    root.gsap.fromTo(
      panelEl,
      { y: 8, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.25, ease: 'power2.out', clearProps: 'transform,opacity' }
    );
  }

  function animateChartBars(containerEl) {
    if (!hasGsap() || !containerEl) return;
    var wfBars = containerEl.querySelectorAll('.wf-bar');
    if (wfBars.length) {
      root.gsap.fromTo(
        wfBars,
        { scaleY: 0, transformOrigin: '50% 100%' },
        { scaleY: 1, duration: 0.45, stagger: 0.045, ease: 'power2.out', clearProps: 'transform' }
      );
    }
    var fnBars = containerEl.querySelectorAll('.fn-bar');
    if (fnBars.length) {
      root.gsap.fromTo(
        fnBars,
        { scaleX: 0, transformOrigin: '0% 50%' },
        { scaleX: 1, duration: 0.42, stagger: 0.05, ease: 'power2.out', clearProps: 'transform' }
      );
    }
  }

  function stopShockPulse() {
    if (shockTween) {
      shockTween.kill();
      shockTween = null;
    }
  }

  function pulseShockedNodes(containerEl) {
    stopShockPulse();
    if (!hasGsap() || !containerEl) return;
    var origins = containerEl.querySelectorAll('.dag-node-origin rect');
    if (!origins.length) return;
    shockTween = root.gsap.to(origins, {
      opacity: 0.68,
      duration: 0.85,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut'
    });
  }

  function animateDrawerOpen(drawerEl) {
    if (!hasGsap() || !drawerEl) return;
    var isRtl = document.documentElement.dir === 'rtl';
    root.gsap.fromTo(
      drawerEl,
      { x: isRtl ? -36 : 36, opacity: 0.4 },
      { x: 0, opacity: 1, duration: 0.26, ease: 'power3.out', clearProps: 'transform,opacity' }
    );
  }

  root.VROMotion = {
    prefersReducedMotion: prefersReducedMotion,
    animateEntrance: animateEntrance,
    animateTabSwitch: animateTabSwitch,
    animateChartBars: animateChartBars,
    pulseShockedNodes: pulseShockedNodes,
    stopShockPulse: stopShockPulse,
    animateDrawerOpen: animateDrawerOpen
  };
}(typeof self !== 'undefined' ? self : this));
