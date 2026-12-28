// Asks for the user's yes, then shows how to add an agent until one is there.
const $ = id => document.getElementById(id);
const tell = async type => (await chrome.runtime.sendMessage({ type })).value;

async function draw() {
  const { agreed, met, agents, link: { refused } } = await tell('state');
  $('terms').hidden = agreed || refused;
  $('next').hidden = !agreed && !refused;
  for (const id of ['try', 'note']) $(id).hidden = refused;
  $('store').hidden = !refused;
  // That the helper runs is no sign of an agent: it may be left from another profile or an
  // earlier try. Only one that has been here is.
  const here = agents.find(a => a.connected), known = !!here || met;
  $('how').hidden = known || refused;
  $('title').textContent = here ? `${here.name} is connected` : known ? 'Ready for your agent' : 'Now add it to your agent';
  if (refused) {
    $('title').textContent = 'This copy cannot connect';
    $('lead').textContent = 'It was not added from the Chrome Web Store, and the helper on your computer only lets that one in. Remove this copy, then add the one from the store.';
  } else $('lead').textContent = known ? 'This browser is set up. You can close this page.' : 'Paste this into it. This page says so when it gets here.';
}

$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('prompt').textContent); $('copy').textContent = 'Copied'; }
  catch { getSelection().selectAllChildren($('prompt')); $('copy').textContent = 'Selected'; }
  setTimeout(() => { $('copy').textContent = 'Copy prompt'; }, 1600);
};
$('store').onclick = () => open('https://chromewebstore.google.com/detail/afbpklgllckdeklhmldjpckmjjihmeoa');
$('agree').onclick = async () => { await tell('agree'); await draw(); };
chrome.runtime.onMessage.addListener(m => { if (m.type === 'changed') draw(); });
tell('reconnect');
draw();
