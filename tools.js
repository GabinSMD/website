// Liste des outils : repliée sur téléphone, derrière un bouton que seul ce script affiche.
// Sans JavaScript, la liste reste entière. Sur grand écran, style.css cache le bouton et montre tout.
var toggle = document.querySelector('.tools__toggle');
if (toggle) {
  toggle.addEventListener('click', function () {
    var open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Masquer la liste' : 'Voir la liste';
  });
  toggle.hidden = false;
}
