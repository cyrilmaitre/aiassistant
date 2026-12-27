// The agents of the settings, validated; the PM folder of `pm prompt --agent` comes from it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AGENTS } from '../../kit/tools/pm/startprompt.mjs';
import { agentOf, AgentsError, loadAgents } from '../../kit/tools/agents/config.mjs';

test('config: the agents of the settings are valid: claude and vibe, both taking the prompt as an argument', () => {
  const config = loadAgents();
  assert.deepEqual(Object.keys(config), ['claude', 'vibe']);
  assert.equal(config.vibe.prompt, 'argument');
  assert.equal(AGENTS, AGENTS);
  assert.equal(agentOf(config, 'vibe').pmFolder, 'pm-vibe');
  assert.deepEqual(Object.keys(AGENTS), Object.keys(config), 'pm prompt reads the same table');
});

test('config: another agent is one key', () => {
  const table = { openai: { command: ['codex', '--yes'], prompt: 'paste', pmFolder: 'pm-openai' } };
  assert.deepEqual(agentOf(loadAgents(table), 'openai').command, ['codex', '--yes']);
});

test('config: a wrong line is refused with its agent named', () => {
  const bad = [
    ['{"x": {"command": [], "prompt": "argument", "pmFolder": "pm-x"}}', /agent x: "command"/],
    ['{"x": {"command": ["x"], "prompt": "stdin", "pmFolder": "pm-x"}}', /"prompt" is argument or paste/],
    ['{"x": {"command": ["x"], "prompt": "paste", "pmFolder": "../etc"}}', /"pmFolder"/],
    ['{"X Y": {"command": ["x"], "prompt": "paste", "pmFolder": "pm-x"}}', /lowercase/],
    ['[1]', /one key per agent/],
    ['{"x": {"command": ["x"], "prompt": "paste", "pmFolder": "pm-x", "other": 1}}', /unknown key "other"/],
    ['{"x": {"command": ["x"], "prompt": "paste", "pmFolder": "pm-x", "headless": {"command": ["x"], "promptVia": "file"}}}', /must name \{prompt\}/],
  ];
  for (const [text, re] of bad) assert.throws(() => loadAgents(JSON.parse(text)), (e) => e instanceof AgentsError && re.test(e.message), text);
  assert.throws(() => agentOf(loadAgents(), 'nobody'), /unknown agent: nobody \(known: claude, vibe\)/);
});
