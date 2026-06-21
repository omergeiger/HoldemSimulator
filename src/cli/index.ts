#!/usr/bin/env node
/**
 * index.ts - CLI entry point.
 *
 * Parses command-line arguments and routes to the appropriate CLI mode.
 *
 * Usage:
 *   node dist/cli.js [interactive|sim|equity] [options]
 *   node dist/cli.js --help
 */

import { parseArgs } from './args.js';
import { formatUsage } from './display.js';

async function main() {
  const argv = process.argv.slice(2);

  // Help flag
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(formatUsage() + '\n');
    process.exit(0);
  }

  const config = parseArgs(argv);

  if (!('subcommand' in config)) {
    // ParseError
    process.stderr.write(config.message + '\n');
    process.stderr.write('\nRun with --help for usage.\n');
    process.exit(1);
  }

  switch (config.subcommand) {
    case 'interactive': {
      const { runInteractiveSession } = await import('./interactive.js');
      await runInteractiveSession(config);
      break;
    }

    case 'sim': {
      const { runSimCommand } = await import('./sim.js');
      const result = runSimCommand(config);
      if (!result.ok) {
        process.stderr.write('Error: ' + result.message + '\n');
        process.exit(1);
      }
      break;
    }

    case 'equity': {
      const { runEquityCommand } = await import('./equity_cmd.js');
      const result = runEquityCommand(config);
      if (!result.ok) {
        process.stderr.write('Error: ' + result.message + '\n');
        process.exit(1);
      }
      process.stdout.write(result.formatted + '\n');
      break;
    }
  }
}

main().catch(err => {
  process.stderr.write('Fatal error: ' + String(err) + '\n');
  process.exit(1);
});
