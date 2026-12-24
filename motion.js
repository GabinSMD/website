// Animations : chaque schéma « data-scene » se joue une seule fois, quand il arrive à l'écran.
// Sans JavaScript, ou si le visiteur demande moins de mouvement, le schéma s'affiche directement dans son état final.
if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-playing');
      observer.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -25% 0px' });
  document.querySelectorAll('[data-scene]').forEach(function (scene) {
    scene.classList.add('scene');
    observer.observe(scene);
  });
}
