// One headless Claude Code session with one way to reach a browser, and nothing else.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../host/cli.mjs', import.meta.url));
const cwd = mkdtempSync(join(tmpdir(), 'obbench-'));

const ARMS = {
  openbrowsable: home => ['--no-chrome', '--allowedTools', 'mcp__openbrowsable', '--mcp-config', JSON.stringify({ mcpServers: { openbrowsable: { command: process.execPath, args: [cli, 'mcp'], env: { OPENBROWSABLE_HOME: home } } } })],
  claude: () => ['--chrome', '--allowedTools', 'mcp__claude-in-chrome'],
  none: () => ['--no-chrome'],
};

export function runAgent({ arm, prompt, model, home, limit = 180_000, budget = 1, keep = 400 }) {
  const args = ['-p', prompt, '--model', model, '--strict-mcp-config', '--setting-sources', '', '--tools', arm === 'none' ? '' : 'ToolSearch', '--no-session-persistence',
    '--max-budget-usd', String(budget), '--output-format', 'stream-json', '--verbose', ...ARMS[arm](home)];
  return new Promise(done => {
    const child = spawn('claude', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    const begin = Date.now();
    const trace = [];
    let result = null, buffer = '', err = '', late = false;
    const timer = setTimeout(() => { late = true; child.kill(); }, limit);
    const read = m => {
      const content = Array.isArray(m.message?.content) ? m.message.content : [];
      for (const c of content) {
        if (c.type === 'tool_use') trace.push({ id: c.id, tool: c.name.replace(/^mcp__[^_]+(?:-[^_]+)*__/, ''), input: JSON.stringify(c.input).slice(0, 400), at: Date.now() - begin });
        if (c.type !== 'tool_result') continue;
        const call = trace.find(x => x.id === c.tool_use_id);
        const text = typeof c.content === 'string' ? c.content : (c.content ?? []).map(x => x.text ?? `<${x.type}>`).join('\n');
        if (call) Object.assign(call, { reply: text.slice(0, keep), error: Boolean(c.is_error) });
      }
      if (m.type === 'result') result = m;
    };
    child.stderr.on('data', d => { err += d; });
    child.stdout.on('data', d => {
      buffer += d;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const l of lines) { try { read(JSON.parse(l)); } catch { /* not JSON */ } }
    });
    child.on('close', () => {
      clearTimeout(timer);
      const u = result?.usage ?? {};
      done({
        late, seconds: (Date.now() - begin) / 1000, turns: result?.num_turns ?? null, calls: trace.length, cost: result?.total_cost_usd ?? null,
        input: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), output: u.output_tokens ?? null,
        stopped: result?.subtype ?? 'killed', answer: result?.result ?? '', problem: result ? '' : err.slice(0, 300), trace,
      });
    });
  });
}

export function summary(r, name) {
  const cost = r.cost == null ? '?' : r.cost.toFixed(3);
  const why = r.ok ? '' : `  ${r.late ? '(time limit) ' : ''}${(r.why ?? r.answer ?? '').slice(0, 200).replace(/\s+/g, ' ')}`;
  return `${r.ok ? 'ok  ' : 'FAIL'} ${r.arm.padEnd(11)} ${name.padEnd(16)} ${r.seconds.toFixed(1)}s ${r.calls} calls $${cost}${why}`;
}
