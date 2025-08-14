import ora from 'ora';
import chalk from 'chalk';
import { LastfmApi } from './api.js';
import { LastfmAuth, AuthSession } from './auth.js';

export interface ScrobbleDuplicatorConfig {
  apiKey?: string;
  apiSecret?: string;
  dryRun?: boolean;
}

export interface CopyOptions {
  sourceUser: string;
  limit?: number;
}

export interface Scrobble {
  artist: string;
  track: string;
  album?: string;
  timestamp: number;
}

export class ScrobbleDuplicator {
  private api: LastfmApi;
  private auth?: LastfmAuth;
  private dryRun: boolean;
  private session?: AuthSession;

  constructor(config: ScrobbleDuplicatorConfig) {
    if (!config.apiKey) {
      throw new Error(
        'Last.fm API key is required. Provide it via --api-key or LASTFM_API_KEY environment variable.'
      );
    }

    this.api = new LastfmApi(config.apiKey, config.apiSecret);
    this.dryRun = config.dryRun || false;

    // Initialize auth if API secret is provided
    if (config.apiSecret) {
      this.auth = new LastfmAuth(config.apiKey, config.apiSecret);
    }

    // Try to load existing session
    const loadedSession = LastfmAuth.loadSession();
    if (loadedSession && config.apiSecret) {
      this.session = loadedSession;
      this.api.setSession(this.session.sessionKey);
    }
  }

  /**
   * Ensure user is authenticated and return current user info
   */
  async ensureAuthenticated(): Promise<string> {
    if (this.session) {
      return this.session.username;
    }

    if (!this.auth) {
      throw new Error(
        'Authentication is required but no API secret provided. Please provide LASTFM_API_SECRET environment variable.'
      );
    }

    console.log(chalk.yellow('🔐 Authentication required...'));
    this.session = await this.auth.authenticate();
    this.api.setSession(this.session.sessionKey);

    // Show instructions for saving session
    LastfmAuth.saveSessionInstructions(this.session);

    return this.session.username;
  }

  async validateUser(username: string): Promise<boolean> {
    const spinner = ora(`Validating user ${username}...`).start();

    try {
      const data = await this.api.getUserInfo(username);

      if (data.error) {
        spinner.fail(`User validation failed: ${data.message}`);
        return false;
      }

      spinner.succeed(`User ${username} validated successfully`);
      return true;
    } catch (error) {
      spinner.fail(
        `Error validating user: ${error instanceof Error ? error.message : error}`
      );
      return false;
    }
  }

  async getRecentTracks(
    username: string,
    limit: number = 100,
    page: number = 1
  ): Promise<{
    scrobbles: Scrobble[];
    totalPages: number;
    currentPage: number;
  }> {
    const spinner = ora(
      `Fetching recent tracks for ${username} (page ${page})...`
    ).start();

    try {
      const data = await this.api.getRecentTracks(username, limit, page);

      const tracks = data.recenttracks?.track || [];
      const scrobbles: Scrobble[] = tracks
        .filter((track) => track.date && !track['@attr']?.nowplaying) // Only include scrobbled tracks (not currently playing)
        .map((track) => {
          const albumValue =
            typeof track.album === 'string'
              ? track.album
              : track.album?.['#text'];

          const scrobble: Scrobble = {
            artist:
              typeof track.artist === 'string'
                ? track.artist
                : track.artist['#text'],
            track: track.name,
            timestamp: parseInt(track.date!.uts, 10),
          };

          if (albumValue) {
            scrobble.album = albumValue;
          }

          return scrobble;
        });

      const totalPages = parseInt(
        data.recenttracks?.['@attr']?.totalPages || '1',
        10
      );
      const currentPage = parseInt(
        data.recenttracks?.['@attr']?.page || '1',
        10
      );

      spinner.succeed(
        `Fetched ${scrobbles.length} scrobbles for ${username} (page ${currentPage}/${totalPages})`
      );
      return { scrobbles, totalPages, currentPage };
    } catch (error) {
      spinner.fail(
        `Error fetching tracks: ${error instanceof Error ? error.message : error}`
      );
      throw error;
    }
  }

  async getRecentTracksSimple(
    username: string,
    limit: number = 100
  ): Promise<Scrobble[]> {
    const result = await this.getRecentTracks(username, limit, 1);
    return result.scrobbles;
  }

  async copyScrobbles(options: CopyOptions): Promise<void> {
    const { sourceUser, limit = 100 } = options;

    // Ensure authentication and get target user
    const targetUser = await this.ensureAuthenticated();

    console.log(chalk.blue(`\n📋 Copy Plan:`));
    console.log(chalk.gray(`  Source: ${sourceUser}`));
    console.log(chalk.gray(`  Target: ${targetUser} (authenticated user)`));
    console.log(chalk.gray(`  Limit: ${limit} scrobbles`));
    console.log(
      chalk.gray(`  Mode: ${this.dryRun ? 'Dry Run' : 'Live Copy'}\n`)
    );

    // Validate source user
    const sourceValid = await this.validateUser(sourceUser);

    if (!sourceValid) {
      throw new Error('Source user validation failed');
    }

    // Fetch scrobbles from source user
    const scrobbles = await this.getRecentTracksSimple(sourceUser, limit);

    if (scrobbles.length === 0) {
      console.log(chalk.yellow('⚠️  No scrobbles found to copy'));
      return;
    }

    console.log(
      chalk.blue(`\n📊 Found ${scrobbles.length} scrobbles to copy:`)
    );

    // Show preview of what will be copied
    const preview = scrobbles.slice(0, 5);
    preview.forEach((scrobble, index) => {
      const date = new Date(scrobble.timestamp * 1000).toLocaleString();
      console.log(
        chalk.gray(
          `  ${index + 1}. ${scrobble.artist} - ${scrobble.track} (${date})`
        )
      );
    });

    if (scrobbles.length > 5) {
      console.log(chalk.gray(`  ... and ${scrobbles.length - 5} more`));
    }

    if (this.dryRun) {
      console.log(
        chalk.yellow(
          '\n🔍 Dry run complete - no scrobbles were actually copied'
        )
      );
      return;
    }

    // Scrobble to target user
    console.log(chalk.blue('\n🎵 Starting to scrobble tracks...'));

    // Scrobble in batches of 50 (Last.fm API limit)
    const batchSize = 50;
    let successCount = 0;
    let errorCount = 0;

    for (let i = 0; i < scrobbles.length; i += batchSize) {
      const batch = scrobbles.slice(i, i + batchSize);
      const batchNumber = Math.floor(i / batchSize) + 1;
      const totalBatches = Math.ceil(scrobbles.length / batchSize);

      const batchSpinner = ora(
        `Scrobbling batch ${batchNumber}/${totalBatches} (${batch.length} tracks)...`
      ).start();

      try {
        const tracks = batch.map((scrobble) => {
          const track: {
            artist: string;
            track: string;
            timestamp: number;
            album?: string;
          } = {
            artist: scrobble.artist,
            track: scrobble.track,
            timestamp: scrobble.timestamp,
          };
          if (scrobble.album) {
            track.album = scrobble.album;
          }
          return track;
        });

        const result = await this.api.scrobble(tracks);

        const accepted = parseInt(
          result.scrobbles?.['@attr']?.accepted || '0',
          10
        );
        const ignored = parseInt(
          result.scrobbles?.['@attr']?.ignored || '0',
          10
        );

        successCount += accepted;
        errorCount += ignored;

        batchSpinner.succeed(
          `Batch ${batchNumber}/${totalBatches}: ${accepted} accepted, ${ignored} ignored`
        );

        // Small delay between batches to be respectful to the API
        if (i + batchSize < scrobbles.length) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
      } catch (error) {
        batchSpinner.fail(
          `Batch ${batchNumber}/${totalBatches} failed: ${error instanceof Error ? error.message : error}`
        );
        errorCount += batch.length;
      }
    }

    console.log(chalk.green(`\n✅ Scrobbling complete!`));
    console.log(chalk.gray(`  Successfully scrobbled: ${successCount} tracks`));
    if (errorCount > 0) {
      console.log(chalk.yellow(`  Failed/ignored: ${errorCount} tracks`));
    }
  }

  async browseAndSelectScrobbles(username: string): Promise<Scrobble | null> {
    const maxPages = 20;
    let currentPage = 1;

    while (currentPage <= maxPages) {
      const result = await this.getRecentTracks(username, 50, currentPage);
      const { scrobbles, totalPages } = result;

      if (scrobbles.length === 0) {
        console.log(chalk.yellow('No scrobbles found on this page.'));
        return null;
      }

      console.log(
        chalk.blue(
          `\n📄 Page ${currentPage}/${Math.min(totalPages, maxPages)} - Recent scrobbles for ${username}:`
        )
      );

      // Display scrobbles with numbers
      scrobbles.forEach((scrobble, index) => {
        const date = new Date(scrobble.timestamp * 1000).toLocaleString();
        const album = scrobble.album ? ` (${scrobble.album})` : '';
        console.log(
          chalk.gray(
            `  ${index + 1}. ${scrobble.artist} - ${scrobble.track}${album}`
          )
        );
        console.log(chalk.gray(`     ${date}`));
      });

      // Show navigation options
      const choices = [];

      // Add scrobble selection options
      for (let i = 0; i < scrobbles.length; i++) {
        const scrobble = scrobbles[i];
        if (scrobble) {
          const album = scrobble.album ? ` (${scrobble.album})` : '';
          choices.push({
            name: `Select: ${scrobble.artist} - ${scrobble.track}${album}`,
            value: { type: 'select', scrobble },
          });
        }
      }

      // Add navigation options
      if (currentPage > 1) {
        choices.push({ name: '← Previous page', value: { type: 'prev' } });
      }
      if (currentPage < Math.min(totalPages, maxPages)) {
        choices.push({ name: 'Next page →', value: { type: 'next' } });
      }
      choices.push({ name: '❌ Cancel', value: { type: 'cancel' } });

      const inquirer = await import('inquirer');
      const answer = await inquirer.default.prompt([
        {
          type: 'list',
          name: 'choice',
          message: 'Choose a scrobble to start copying from, or navigate:',
          choices,
          pageSize: 15,
        },
      ]);

      const choice = answer.choice;

      if (choice.type === 'select') {
        return choice.scrobble;
      } else if (choice.type === 'prev') {
        currentPage--;
      } else if (choice.type === 'next') {
        currentPage++;
      } else if (choice.type === 'cancel') {
        return null;
      }
    }

    console.log(chalk.yellow(`Reached maximum of ${maxPages} pages.`));
    return null;
  }

  async copyFromScrobble(
    sourceUser: string,
    startingScrobble: Scrobble
  ): Promise<void> {
    // Ensure authentication and get target user
    const targetUser = await this.ensureAuthenticated();
    console.log(chalk.blue('\n🎯 Starting copy operation...'));
    console.log(chalk.gray(`Source: ${sourceUser}`));
    console.log(chalk.gray(`Target: ${targetUser} (authenticated user)`));
    console.log(
      chalk.gray(`From: ${startingScrobble.artist} - ${startingScrobble.track}`)
    );
    console.log(
      chalk.gray(
        `Date: ${new Date(startingScrobble.timestamp * 1000).toLocaleString()}`
      )
    );

    // Get all scrobbles from the starting point to the most recent
    const allScrobbles: Scrobble[] = [];
    let page = 1;
    let foundStartingPoint = false;

    const spinner = ora('Collecting scrobbles to copy...').start();

    try {
      while (page <= 100) {
        // Safety limit
        const result = await this.getRecentTracks(sourceUser, 200, page);
        const { scrobbles } = result;

        if (scrobbles.length === 0) break;

        for (const scrobble of scrobbles) {
          if (scrobble.timestamp >= startingScrobble.timestamp) {
            allScrobbles.push(scrobble);
          } else {
            foundStartingPoint = true;
            break;
          }
        }

        if (foundStartingPoint) break;
        page++;
      }

      // Sort by timestamp (oldest first for copying)
      allScrobbles.sort((a, b) => a.timestamp - b.timestamp);

      spinner.succeed(`Found ${allScrobbles.length} scrobbles to copy`);

      if (allScrobbles.length === 0) {
        console.log(chalk.yellow('No scrobbles found to copy.'));
        return;
      }

      // Show preview
      console.log(
        chalk.blue(
          `\n📊 Preview of scrobbles to copy (${allScrobbles.length} total):`
        )
      );
      const preview = allScrobbles.slice(0, 5);
      preview.forEach((scrobble, index) => {
        const date = new Date(scrobble.timestamp * 1000).toLocaleString();
        const album = scrobble.album ? ` (${scrobble.album})` : '';
        console.log(
          chalk.gray(
            `  ${index + 1}. ${scrobble.artist} - ${scrobble.track}${album} - ${date}`
          )
        );
      });

      if (allScrobbles.length > 5) {
        console.log(chalk.gray(`  ... and ${allScrobbles.length - 5} more`));
      }

      if (this.dryRun) {
        console.log(
          chalk.yellow(
            '\n🔍 Dry run complete - no scrobbles were actually copied'
          )
        );
        return;
      }

      // Scrobble to target user
      console.log(chalk.blue('\n🎵 Starting to scrobble tracks...'));

      // Scrobble in batches of 50 (Last.fm API limit)
      const batchSize = 50;
      let successCount = 0;
      let errorCount = 0;

      for (let i = 0; i < allScrobbles.length; i += batchSize) {
        const batch = allScrobbles.slice(i, i + batchSize);
        const batchNumber = Math.floor(i / batchSize) + 1;
        const totalBatches = Math.ceil(allScrobbles.length / batchSize);

        const batchSpinner = ora(
          `Scrobbling batch ${batchNumber}/${totalBatches} (${batch.length} tracks)...`
        ).start();

        try {
          const tracks = batch.map((scrobble) => {
            const track: {
              artist: string;
              track: string;
              timestamp: number;
              album?: string;
            } = {
              artist: scrobble.artist,
              track: scrobble.track,
              timestamp: scrobble.timestamp,
            };
            if (scrobble.album) {
              track.album = scrobble.album;
            }
            return track;
          });

          const result = await this.api.scrobble(tracks);

          const accepted = parseInt(
            result.scrobbles?.['@attr']?.accepted || '0',
            10
          );
          const ignored = parseInt(
            result.scrobbles?.['@attr']?.ignored || '0',
            10
          );

          successCount += accepted;
          errorCount += ignored;

          batchSpinner.succeed(
            `Batch ${batchNumber}/${totalBatches}: ${accepted} accepted, ${ignored} ignored`
          );

          // Small delay between batches to be respectful to the API
          if (i + batchSize < allScrobbles.length) {
            await new Promise((resolve) => setTimeout(resolve, 1000));
          }
        } catch (error) {
          batchSpinner.fail(
            `Batch ${batchNumber}/${totalBatches} failed: ${error instanceof Error ? error.message : error}`
          );
          errorCount += batch.length;
        }
      }

      console.log(chalk.green(`\n✅ Scrobbling complete!`));
      console.log(
        chalk.gray(`  Successfully scrobbled: ${successCount} tracks`)
      );
      if (errorCount > 0) {
        console.log(chalk.yellow(`  Failed/ignored: ${errorCount} tracks`));
      }
    } catch (error) {
      spinner.fail(
        `Error collecting scrobbles: ${error instanceof Error ? error.message : error}`
      );
      throw error;
    }
  }

  async watchAndCopy(
    sourceUser: string,
    intervalSeconds: number = 30
  ): Promise<void> {
    // Ensure authentication and get target user
    const targetUser = await this.ensureAuthenticated();

    console.log(chalk.blue('\n👀 Starting watch mode...'));
    console.log(chalk.gray(`Source: ${sourceUser}`));
    console.log(chalk.gray(`Target: ${targetUser} (authenticated user)`));
    console.log(chalk.gray('Press Ctrl+C to stop watching'));

    let lastCheckedTimestamp = Math.floor(Date.now() / 1000); // Current time in Unix timestamp
    let isFirstCheck = true;

    const checkForNewScrobbles = async () => {
      try {
        const result = await this.getRecentTracks(sourceUser, 10, 1); // Check recent 10 tracks
        const { scrobbles } = result;

        const newScrobbles = scrobbles.filter(
          (scrobble) => scrobble.timestamp > lastCheckedTimestamp
        );

        if (newScrobbles.length > 0) {
          if (isFirstCheck) {
            console.log(
              chalk.blue(
                `\n🎵 Found ${newScrobbles.length} recent scrobbles (initial check)`
              )
            );
            isFirstCheck = false;
          } else {
            console.log(
              chalk.green(`\n🆕 Found ${newScrobbles.length} new scrobbles!`)
            );
          }

          // Sort by timestamp (oldest first)
          newScrobbles.sort((a, b) => a.timestamp - b.timestamp);

          // Display new scrobbles
          newScrobbles.forEach((scrobble, index) => {
            const date = new Date(scrobble.timestamp * 1000).toLocaleString();
            const album = scrobble.album ? ` (${scrobble.album})` : '';
            console.log(
              chalk.gray(
                `  ${index + 1}. ${scrobble.artist} - ${scrobble.track}${album} - ${date}`
              )
            );
          });

          // Copy these scrobbles to target user
          if (!this.dryRun) {
            try {
              const tracks = newScrobbles.map((scrobble) => {
                const track: {
                  artist: string;
                  track: string;
                  timestamp: number;
                  album?: string;
                } = {
                  artist: scrobble.artist,
                  track: scrobble.track,
                  timestamp: scrobble.timestamp,
                };
                if (scrobble.album) {
                  track.album = scrobble.album;
                }
                return track;
              });

              const result = await this.api.scrobble(tracks);
              const accepted = parseInt(
                result.scrobbles?.['@attr']?.accepted || '0',
                10
              );
              const ignored = parseInt(
                result.scrobbles?.['@attr']?.ignored || '0',
                10
              );

              console.log(
                chalk.green(
                  `✅ Copied: ${accepted} accepted, ${ignored} ignored`
                )
              );
            } catch (error) {
              console.error(
                chalk.red(
                  `❌ Error copying scrobbles: ${error instanceof Error ? error.message : error}`
                )
              );
            }
          } else {
            console.log(
              chalk.yellow('🔍 Dry run - scrobbles not actually copied')
            );
          }

          // Update last checked timestamp to the most recent scrobble
          lastCheckedTimestamp = Math.max(
            ...newScrobbles.map((s) => s.timestamp)
          );
        } else if (!isFirstCheck) {
          const now = new Date().toLocaleTimeString();
          console.log(chalk.gray(`${now} - No new scrobbles`));
        }

        if (isFirstCheck) {
          isFirstCheck = false;
          if (scrobbles.length > 0 && scrobbles[0]) {
            lastCheckedTimestamp = scrobbles[0].timestamp; // Most recent scrobble
          }
        }
      } catch (error) {
        console.error(
          chalk.red(
            `Error checking for new scrobbles: ${error instanceof Error ? error.message : error}`
          )
        );
      }
    };

    // Initial check
    await checkForNewScrobbles();

    // Set up interval
    console.log(
      chalk.blue(
        `\n⏰ Watching for new scrobbles every ${intervalSeconds} seconds...`
      )
    );

    const intervalId = setInterval(
      checkForNewScrobbles,
      intervalSeconds * 1000
    );

    // Handle graceful shutdown
    process.on('SIGINT', () => {
      console.log(chalk.blue('\n\n👋 Stopping watch mode...'));
      clearInterval(intervalId);
      process.exit(0);
    });

    // Keep the process running
    return new Promise(() => {}); // This will run indefinitely until interrupted
  }
}
