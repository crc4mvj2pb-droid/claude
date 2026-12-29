// Envoi du formulaire de contact. Rien ne part avant l'appui sur « Envoyer ».
const form = document.querySelector('form'), state = document.querySelector('[role=status]'), button = form.querySelector('button');
form.addEventListener('submit', async e => {
  e.preventDefault();
  button.disabled = true; state.textContent = 'Envoi…';
  let ok = false;
  try {
    const r = await fetch(location.pathname, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(new FormData(form)).toString(), credentials: 'omit', signal: AbortSignal.timeout(20000) });
    ok = r.ok;
  } catch { /* dit plus bas */ }
  button.disabled = false;
  if (ok) form.reset();
  state.textContent = ok ? 'Message envoyé. Merci.' : 'L’envoi a échoué. Votre texte est toujours là : réessayez dans un instant.';
});
// Inactif jusqu'ici : un clic trop rapide serait perdu sans rien dire.
button.disabled = false;
