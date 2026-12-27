/**
 * Humanon Global Animate-On-Scroll (AOS), Staggered Reveals & KPI Count-Up
 * Works across Landing, Auth, Student, and Admin pages regardless of Windows OS MinAnimate state.
 */
(function () {
  function animateCounter(el) {
    if (el.dataset.counted === "1") return;
    const raw = (el.textContent || "").trim();
    const match = raw.match(/^(\d+(?:\.\d+)?)(%|m|h| days?| day)?$/i);
    if (!match) return;

    const target = Number(match[1]);
    const suffix = match[2] || "";
    if (!Number.isFinite(target) || target === 0) return;

    el.dataset.counted = "1";
    const isFloat = match[1].includes(".");
    const duration = 650;
    const start = performance.now();

    function step(now) {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const val = target * eased;
      el.textContent = `${isFloat ? val.toFixed(1) : Math.round(val)}${suffix}`;
      if (progress < 1) requestAnimationFrame(step);
      else el.textContent = raw;
    }
    requestAnimationFrame(step);
  }

  function animateProgressBars(container) {
    container.querySelectorAll(".neu-progress-fill").forEach((bar) => {
      const targetWidth = bar.style.width;
      if (!targetWidth || bar.dataset.barAnimated === "1") return;
      bar.dataset.barAnimated = "1";
      bar.style.width = "0%";
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          bar.style.width = targetWidth;
        });
      });
    });
  }

  function initMotion() {
    const main = document.querySelector("main") || document.body;
    if (!main) return;

    const raw = Array.from(
      main.querySelectorAll(
        "[data-reveal], .neu-card, footer.neu-card, main > section > div:first-child"
      )
    );

    const seen = new Set();
    const candidates = raw.filter((el) => {
      if (seen.has(el)) return false;
      if (el.closest(".fixed, dialog, [hidden], .hidden")) return false;
      if (el.classList.contains("neu-float")) return false;
      if (el.parentElement && el.parentElement.closest(".neu-card")) return false;
      seen.add(el);
      return true;
    });

    const parentCounters = new Map();
    candidates.forEach((el) => {
      const parent = el.parentElement;
      const idx = parentCounters.get(parent) || 0;
      parentCounters.set(parent, idx + 1);

      const delayMs = el.dataset.revealDelay
        ? Number(el.dataset.revealDelay)
        : Math.min(idx * 95, 380);
      el.style.setProperty("--reveal-delay", `${delayMs}ms`);

      const dir = el.dataset.reveal;
      if (dir === "left") el.classList.add("neu-reveal-left");
      else if (dir === "right") el.classList.add("neu-reveal-right");
      else el.classList.add("neu-reveal");

      if (el.classList.contains("neu-card")) {
        el.classList.add("neu-card-lift");
      }
    });

    const triggerReveal = (el) => {
      el.classList.add("is-visible");
      animateProgressBars(el);
      el.querySelectorAll("p.text-2xl, p.text-3xl, p.text-xl").forEach(animateCounter);
    };

    if (!("IntersectionObserver" in window)) {
      candidates.forEach(triggerReveal);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          triggerReveal(entry.target);
          observer.unobserve(entry.target);
        });
      },
      {
        threshold: 0.1,
        rootMargin: "0px 0px -36px 0px",
      }
    );

    candidates.forEach((el) => observer.observe(el));

    // Reveal items already in viewport immediately so their keyframe plays cleanly on page load
    const vh = window.innerHeight || 900;
    candidates.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.top < vh * 0.94 && rect.bottom > 0) {
        triggerReveal(el);
        observer.unobserve(el);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initMotion);
  } else {
    initMotion();
  }
})();
