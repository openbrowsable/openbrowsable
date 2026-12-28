// Asks for the user's yes, then shows how to add an agent until one is there.
const $ = id => document.getElementById(id);
const tell = async type => (await chrome.runtime.sendMessage({ type })).value;

async function draw() {
  const { agreed, met, agents } = await tell('state');
  $('terms').hidden = agreed;
  $('next').hidden = !agreed;
  // That the helper runs is no sign of an agent: it may be left from another profile or an
  // earlier try. Only one that has been here is.
  const here = agents.find(a => a.connected), known = !!here || met;
  $('how').hidden = known;
  $('title').textContent = here ? `${here.name} is connected` : known ? 'Ready for your agent' : 'Now add it to your agent';
  $('lead').textContent = known ? 'This browser is set up. You can close this page.' : 'Paste this into it. This page says so when it gets here.';
}

$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('prompt').textContent); $('copy').textContent = 'Copied'; }
  catch { getSelection().selectAllChildren($('prompt')); $('copy').textContent = 'Selected'; }
  setTimeout(() => { $('copy').textContent = 'Copy prompt'; }, 1600);
};
$('agree').onclick = async () => { await tell('agree'); await draw(); };
chrome.runtime.onMessage.addListener(m => { if (m.type === 'changed') draw(); });
tell('reconnect');
draw();
