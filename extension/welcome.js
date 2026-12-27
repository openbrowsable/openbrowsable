// Asks for the user's yes, then shows how to add an agent until one is there.
const $ = id => document.getElementById(id);
const tell = async type => (await chrome.runtime.sendMessage({ type })).value;

async function draw() {
  const { agreed, link, agents } = await tell('state');
  $('terms').hidden = agreed;
  $('next').hidden = !agreed;
  $('how').hidden = link.connected;
  $('try').hidden = !link.connected;
  const here = agents.find(a => a.connected);
  $('title').textContent = here ? `${here.name} is connected` : link.connected ? 'Ready for your agent' : 'Now add it to your agent';
  $('lead').textContent = link.connected ? 'This browser is set up. You can close this page.' : 'The first time your agent starts it, this page notices and says so.';
}

$('agree').onclick = async () => { await tell('agree'); await draw(); };
chrome.runtime.onMessage.addListener(m => { if (m.type === 'changed') draw(); });
tell('reconnect');
draw();
