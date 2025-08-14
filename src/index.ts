import ora from 'ora';
import chalk from 'chalk';

export interface ScrobbleDuplicatorConfig {
  apiKey?: string;
  dryRun?: boolean;
}

export interface CopyOptions {
  sourceUser: string;
  targetUser: string;
  limit?: number;
}

export interface Scrobble {
  artist: string;
  track: string;
  album?: string;
  timestamp: number;
}

interface LastFmApiResponse {
  error?: number;
  message?: string;
}

interface UserInfoResponse extends LastFmApiResponse {
  user?: {
    name: string;
    realname: string;
    playcount: string;
  };
}

interface RecentTracksResponse extends LastFmApiResponse {
  recenttracks?: {
    track: Array<{
      name: string;
      artist: string | { '#text': string };
      album?: string | { '#text': string };
      date?: {
        uts: string;
      };
    }>;
  };
}

export class ScrobbleDuplicator {
  private apiKey: string;
  private dryRun: boolean;
  private baseUrl = 'https://ws.audioscrobbler.com/2.0/';

  constructor(config: ScrobbleDuplicatorConfig) {
    if (!config.apiKey) {
      throw new Error(
        'Last.fm API key is required. Provide it via --api-key or LASTFM_API_KEY environment variable.'
      );
    }

    this.apiKey = config.apiKey;
    this.dryRun = config.dryRun || false;
  }

  async validateUser(username: string): Promise<boolean> {
    const spinner = ora(`Validating user ${username}...`).start();

    try {
      const response = await fetch(
        `${this.baseUrl}?method=user.getinfo&user=${username}&api_key=${this.apiKey}&format=json`
      );

      if (!response.ok) {
        spinner.fail(`Failed to validate user ${username}`);
        return false;
      }

      const data = (await response.json()) as UserInfoResponse;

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
    limit: number = 100
  ): Promise<Scrobble[]> {
    const spinner = ora(`Fetching recent tracks for ${username}...`).start();

    try {
      const response = await fetch(
        `${this.baseUrl}?method=user.getrecenttracks&user=${username}&api_key=${this.apiKey}&format=json&limit=${limit}`
      );

      if (!response.ok) {
        throw new Error(`Failed to fetch tracks: ${response.statusText}`);
      }

      const data = (await response.json()) as RecentTracksResponse;

      if (data.error) {
        throw new Error(`API Error: ${data.message}`);
      }

      const tracks = data.recenttracks?.track || [];
      const scrobbles: Scrobble[] = tracks
        .filter((track) => track.date) // Only include scrobbled tracks (not currently playing)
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

      spinner.succeed(`Fetched ${scrobbles.length} scrobbles for ${username}`);
      return scrobbles;
    } catch (error) {
      spinner.fail(
        `Error fetching tracks: ${error instanceof Error ? error.message : error}`
      );
      throw error;
    }
  }

  async copyScrobbles(options: CopyOptions): Promise<void> {
    const { sourceUser, targetUser, limit = 100 } = options;

    console.log(chalk.blue(`\n📋 Copy Plan:`));
    console.log(chalk.gray(`  Source: ${sourceUser}`));
    console.log(chalk.gray(`  Target: ${targetUser}`));
    console.log(chalk.gray(`  Limit: ${limit} scrobbles`));
    console.log(
      chalk.gray(`  Mode: ${this.dryRun ? 'Dry Run' : 'Live Copy'}\n`)
    );

    // Validate both users
    const sourceValid = await this.validateUser(sourceUser);
    const targetValid = await this.validateUser(targetUser);

    if (!sourceValid || !targetValid) {
      throw new Error('User validation failed');
    }

    // Fetch scrobbles from source user
    const scrobbles = await this.getRecentTracks(sourceUser, limit);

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

    // TODO: Implement actual scrobbling to target user
    // This will require Last.fm authentication and scrobbling API
    console.log(
      chalk.yellow('\n⚠️  Actual scrobbling implementation coming soon...')
    );
    console.log(
      chalk.gray('This will require Last.fm authentication for the target user')
    );
  }
}
