import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../overleaf-mcp-server.js';

test('server starts over MCP and preserves the v1.1 tool surface', async (context) => {
  const server = createServer({
    projects: { default: { name: 'Fixture', projectId: 'fixture', gitToken: 'unused' } },
  });
  const client = new Client({ name: 'contract-test', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  context.after(async () => {
    await client.close();
    await server.close();
  });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name), [
    'list_projects',
    'list_files',
    'read_file',
    'get_sections',
    'get_section_content',
    'write_file',
    'patch_file',
    'push_changes',
    'status_summary',
  ]);
  const result = await client.callTool({ name: 'list_projects', arguments: {} });
  assert.match(result.content[0].text, /"id": "default"/);
});
