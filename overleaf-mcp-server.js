#!/usr/bin/env node

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProjectsConfig } from './src/config.js';
import { createProjectRegistry } from './src/overleaf-git-client.js';

const moduleDir = path.dirname(fileURLToPath(import.meta.url));

export function createServer(projectsConfig, options = {}) {
  const getProject = createProjectRegistry(projectsConfig, options.clientOptions);
  const server = new Server(
    { name: 'overleaf-mcp-server', version: '1.2.0' },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      {
        name: 'list_projects',
        description: 'List all configured Overleaf projects',
        inputSchema: { type: 'object', properties: {} },
      },
      {
        name: 'list_files',
        description: 'List synchronized text files in an Overleaf project. Optionally filter by extension.',
        inputSchema: {
          type: 'object',
          properties: {
            projectName: { type: 'string', description: 'Project identifier (defaults to "default")' },
            extension: { type: 'string', description: 'Optional extension such as ".tex" or ".bib"' },
          },
        },
      },
      {
        name: 'read_file',
        description: 'Read a project file. Smart mode avoids returning unchanged content; full mode always returns it.',
        inputSchema: {
          type: 'object',
          properties: {
            filePath: { type: 'string', description: 'Project-relative file path' },
            projectName: { type: 'string', description: 'Project identifier (optional)' },
            mode: { type: 'string', enum: ['smart', 'full'], description: 'Read mode (defaults to smart)' },
          },
          required: ['filePath'],
        },
      },
      {
        name: 'get_sections',
        description: 'Get section and subsection headings from a LaTeX file',
        inputSchema: {
          type: 'object',
          properties: {
            filePath: { type: 'string', description: 'Project-relative LaTeX file path' },
            projectName: { type: 'string', description: 'Project identifier (optional)' },
          },
          required: ['filePath'],
        },
      },
      {
        name: 'get_section_content',
        description: 'Get the content of a named LaTeX section',
        inputSchema: {
          type: 'object',
          properties: {
            filePath: { type: 'string', description: 'Project-relative LaTeX file path' },
            sectionTitle: { type: 'string', description: 'Exact section title' },
            projectName: { type: 'string', description: 'Project identifier (optional)' },
          },
          required: ['filePath', 'sectionTitle'],
        },
      },
      {
        name: 'write_file',
        description: 'Write a complete local project file without automatically pushing it',
        inputSchema: {
          type: 'object',
          properties: {
            filePath: { type: 'string', description: 'Project-relative file path' },
            content: { type: 'string', description: 'Complete file content' },
            projectName: { type: 'string', description: 'Project identifier (optional)' },
          },
          required: ['filePath', 'content'],
        },
      },
      {
        name: 'patch_file',
        description: 'Replace one exact, unique text occurrence in a local project file',
        inputSchema: {
          type: 'object',
          properties: {
            filePath: { type: 'string', description: 'Project-relative file path' },
            oldText: { type: 'string', description: 'Unique text to replace' },
            newText: { type: 'string', description: 'Replacement text' },
            projectName: { type: 'string', description: 'Project identifier (optional)' },
          },
          required: ['filePath', 'oldText', 'newText'],
        },
      },
      {
        name: 'push_changes',
        description: 'Commit and push local changes after checking for newer remote changes',
        inputSchema: {
          type: 'object',
          properties: {
            message: { type: 'string', description: 'Commit message' },
            projectName: { type: 'string', description: 'Project identifier (optional)' },
          },
        },
      },
      {
        name: 'status_summary',
        description: 'Show synchronized files, LaTeX sections, and local Git changes',
        inputSchema: {
          type: 'object',
          properties: {
            projectName: { type: 'string', description: 'Project identifier (optional)' },
          },
        },
      },
    ],
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    try {
      const { name, arguments: suppliedArgs } = request.params;
      const args = suppliedArgs || {};
      let text;

      switch (name) {
        case 'list_projects':
          text = JSON.stringify(Object.entries(projectsConfig.projects).map(([id, project]) => ({
            id,
            name: project.name,
            projectId: project.projectId,
          })), null, 2);
          break;
        case 'list_files':
          text = (await getProject(args.projectName).listFiles(args.extension || '')).join('\n');
          break;
        case 'read_file': {
          const client = getProject(args.projectName);
          text = args.mode === 'full'
            ? await client.readFileFull(args.filePath)
            : await client.readFileSmart(args.filePath);
          break;
        }
        case 'get_sections':
          text = JSON.stringify(await getProject(args.projectName).getSections(args.filePath), null, 2);
          break;
        case 'get_section_content':
          text = await getProject(args.projectName).getSectionContent(args.filePath, args.sectionTitle);
          break;
        case 'write_file':
          text = await getProject(args.projectName).writeFile(args.filePath, args.content);
          break;
        case 'patch_file':
          text = await getProject(args.projectName).patchFile(args.filePath, args.oldText, args.newText);
          break;
        case 'push_changes':
          text = await getProject(args.projectName).commitAndPush(args.message || 'Update from Overleaf Git MCP');
          break;
        case 'status_summary': {
          const client = getProject(args.projectName);
          const files = await client.listAllTextFiles();
          const mainFile = files.find((file) => file.endsWith('main.tex')) || files[0];
          const sections = mainFile ? await client.getSections(mainFile) : [];
          const diff = await client.getDiffStat();
          text = JSON.stringify({
            totalFiles: files.length,
            mainFile,
            totalSections: sections.length,
            files: files.slice(0, 10),
            localChanges: diff.staged || 'No local changes',
            untrackedFiles: diff.untracked || 'None',
          }, null, 2);
          break;
        }
        default:
          throw new Error(`Unknown tool: ${name}`);
      }
      return { content: [{ type: 'text', text }] };
    } catch (error) {
      const prefix = error.code ? `${error.code}: ` : '';
      return { content: [{ type: 'text', text: `Error: ${prefix}${error.message}` }], isError: true };
    }
  });

  return server;
}

export async function main() {
  const configPath = process.env.OVERLEAF_MCP_CONFIG || path.join(moduleDir, 'projects.json');
  const projectsConfig = await loadProjectsConfig(configPath);
  const server = createServer(projectsConfig);
  await server.connect(new StdioServerTransport());
  console.error('Overleaf MCP server v1.2.0 running on stdio');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    const prefix = error.code ? `${error.code}: ` : '';
    console.error(`Fatal error: ${prefix}${error.message}`);
    process.exitCode = 1;
  });
}
