import open from 'open';
import readline from 'readline';
import { LastfmApi } from './api.js';

export interface AuthSession {
  sessionKey: string;
  username: string;
}

export class LastfmAuth {
  private api: LastfmApi;

  constructor(apiKey: string, apiSecret: string) {
    this.api = new LastfmApi(apiKey, apiSecret);
  }

  /**
   * Step 1: Get an authentication token
   */
  async getToken(): Promise<string> {
    return this.api.getAuthToken();
  }

  /**
   * Step 2: Open browser for user authorization
   */
  async authorizeToken(token: string): Promise<void> {
    const authUrl = `http://www.last.fm/api/auth/?api_key=${this.api.apiKey}&token=${token}`;

    console.log('\n🔐 Opening browser for Last.fm authorization...');
    console.log(
      'Please authorize the application and then press Enter to continue.'
    );

    await open(authUrl);

    // Wait for user to press Enter using readline
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    await new Promise<void>((resolve) => {
      rl.question('', () => {
        rl.close();
        resolve();
      });
    });
  }

  /**
   * Step 3: Exchange token for session key
   */
  async getSession(token: string): Promise<AuthSession> {
    const result = await this.api.getSession(token);
    return {
      sessionKey: result.sessionKey,
      username: result.username,
    };
  }

  /**
   * Complete authentication flow
   */
  async authenticate(): Promise<AuthSession> {
    console.log('🎵 Starting Last.fm authentication...');

    // Step 1: Get token
    console.log('📝 Getting authentication token...');
    const token = await this.getToken();

    // Step 2: Authorize token
    await this.authorizeToken(token);

    // Step 3: Get session
    console.log('🔑 Getting session key...');
    const session = await this.getSession(token);

    console.log(
      `✅ Authentication successful! Logged in as: ${session.username}`
    );

    return session;
  }

  /**
   * Load session from file or environment
   */
  static loadSession(): AuthSession | null {
    // Try to load from environment variables
    const sessionKey = process.env['LASTFM_SESSION_KEY'];
    const username = process.env['LASTFM_USERNAME'];

    if (sessionKey && username) {
      return { sessionKey, username };
    }

    // Could also try to load from a config file here
    return null;
  }

  /**
   * Save session to environment (for user to add to .env file)
   */
  static saveSessionInstructions(session: AuthSession): void {
    console.log(
      '\n📋 Add these to your .env file to skip authentication next time:'
    );
    console.log(`LASTFM_SESSION_KEY=${session.sessionKey}`);
    console.log(`LASTFM_USERNAME=${session.username}`);
  }
}
