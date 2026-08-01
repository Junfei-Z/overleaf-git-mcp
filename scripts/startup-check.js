import { createServer } from '../overleaf-mcp-server.js';

const server = createServer({
  projects: {
    default: {
      name: 'Startup Check',
      projectId: 'startup-check',
      gitToken: 'not-used',
    },
  },
});

if (!server || typeof server.connect !== 'function') {
  throw new Error('MCP server construction failed.');
}

console.log('MCP server construction succeeded.');
