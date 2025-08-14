#!/usr/bin/env node

import { config } from 'dotenv';
import { Command } from 'commander';
import chalk from 'chalk';
import { ScrobbleDuplicator } from './index.js';

// Load environment variables from .env file
config();

const program = new Command();

program
  .name('scrobble-duplicator')
  .description('Copy Last.fm scrobble data from one user to another')
  .version('1.0.0');

program
  .command('copy')
  .description('Copy scrobbles from source user to target user')
  .requiredOption('-s, --source <username>', 'Source Last.fm username')
  .requiredOption('-t, --target <username>', 'Target Last.fm username')
  .option('-k, --api-key <key>', 'Last.fm API key')
  .option('-d, --dry-run', 'Show what would be copied without actually copying')
  .option('--limit <number>', 'Limit number of scrobbles to copy', '100')
  .action(async (options) => {
    try {
      console.log(chalk.blue('🎵 Scrobble Duplicator'));
      console.log(
        chalk.gray(`Copying from ${options.source} to ${options.target}`)
      );

      if (options.dryRun) {
        console.log(
          chalk.yellow('⚠️  Dry run mode - no actual copying will occur')
        );
      }

      const duplicator = new ScrobbleDuplicator({
        apiKey: options.apiKey || process.env['LASTFM_API_KEY'],
        dryRun: options.dryRun || false,
      });

      await duplicator.copyScrobbles({
        sourceUser: options.source,
        targetUser: options.target,
        limit: parseInt(options.limit, 10),
      });

      console.log(chalk.green('✅ Copy operation completed!'));
    } catch (error) {
      console.error(
        chalk.red('❌ Error:'),
        error instanceof Error ? error.message : error
      );
      process.exit(1);
    }
  });

program
  .command('browse')
  .description('Browse and select scrobbles to copy from source to target user')
  .requiredOption('-s, --source <username>', 'Source Last.fm username')
  .requiredOption('-t, --target <username>', 'Target Last.fm username')
  .option('-k, --api-key <key>', 'Last.fm API key')
  .option('-d, --dry-run', 'Show what would be copied without actually copying')
  .action(async (options) => {
    try {
      console.log(chalk.blue('🎵 Scrobble Duplicator - Browse Mode'));
      console.log(chalk.gray(`Source: ${options.source}`));
      console.log(chalk.gray(`Target: ${options.target}`));

      if (options.dryRun) {
        console.log(
          chalk.yellow('⚠️  Dry run mode - no actual copying will occur')
        );
      }

      const duplicator = new ScrobbleDuplicator({
        apiKey: options.apiKey || process.env['LASTFM_API_KEY'],
        dryRun: options.dryRun || false,
      });

      // Validate both users
      const sourceValid = await duplicator.validateUser(options.source);
      const targetValid = await duplicator.validateUser(options.target);

      if (!sourceValid || !targetValid) {
        throw new Error('User validation failed');
      }

      // Browse and select starting scrobble
      const selectedScrobble = await duplicator.browseAndSelectScrobbles(
        options.source
      );

      if (!selectedScrobble) {
        console.log(chalk.yellow('No scrobble selected. Operation cancelled.'));
        return;
      }

      // Copy from selected scrobble to most recent
      await duplicator.copyFromScrobble(
        options.source,
        options.target,
        selectedScrobble
      );

      console.log(chalk.green('✅ Browse and copy operation completed!'));
    } catch (error) {
      console.error(
        chalk.red('❌ Error:'),
        error instanceof Error ? error.message : error
      );
      process.exit(1);
    }
  });

program
  .command('watch')
  .description(
    'Watch source user and copy new scrobbles to target user in real-time'
  )
  .requiredOption('-s, --source <username>', 'Source Last.fm username')
  .requiredOption('-t, --target <username>', 'Target Last.fm username')
  .option('-k, --api-key <key>', 'Last.fm API key')
  .option('-i, --interval <seconds>', 'Check interval in seconds', '30')
  .action(async (options) => {
    try {
      console.log(chalk.blue('🎵 Scrobble Duplicator - Watch Mode'));
      console.log(chalk.gray(`Source: ${options.source}`));
      console.log(chalk.gray(`Target: ${options.target}`));
      console.log(chalk.gray(`Check interval: ${options.interval} seconds`));

      const duplicator = new ScrobbleDuplicator({
        apiKey: options.apiKey || process.env['LASTFM_API_KEY'],
      });

      // Validate both users
      const sourceValid = await duplicator.validateUser(options.source);
      const targetValid = await duplicator.validateUser(options.target);

      if (!sourceValid || !targetValid) {
        throw new Error('User validation failed');
      }

      // Start watching
      await duplicator.watchAndCopy(
        options.source,
        options.target,
        parseInt(options.interval, 10)
      );
    } catch (error) {
      console.error(
        chalk.red('❌ Error:'),
        error instanceof Error ? error.message : error
      );
      process.exit(1);
    }
  });

program
  .command('validate')
  .description('Validate Last.fm API credentials and user access')
  .requiredOption('-u, --username <username>', 'Last.fm username to validate')
  .option('-k, --api-key <key>', 'Last.fm API key')
  .action(async (options) => {
    try {
      console.log(chalk.blue('🔍 Validating credentials...'));

      const duplicator = new ScrobbleDuplicator({
        apiKey: options.apiKey || process.env['LASTFM_API_KEY'],
      });

      const isValid = await duplicator.validateUser(options.username);

      if (isValid) {
        console.log(
          chalk.green(`✅ User ${options.username} is valid and accessible`)
        );
      } else {
        console.log(
          chalk.red(
            `❌ User ${options.username} is not valid or not accessible`
          )
        );
        process.exit(1);
      }
    } catch (error) {
      console.error(
        chalk.red('❌ Error:'),
        error instanceof Error ? error.message : error
      );
      process.exit(1);
    }
  });

program.parse();
