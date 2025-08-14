import crypto from 'crypto';

export interface LastFmApiResponse {
  error?: number;
  message?: string;
}

export interface UserInfoResponse extends LastFmApiResponse {
  user?: {
    name: string;
    realname: string;
    playcount: string;
  };
}

export interface RecentTracksResponse extends LastFmApiResponse {
  recenttracks?: {
    '@attr': {
      page: string;
      total: string;
      user: string;
      perPage: string;
      totalPages: string;
    };
    track: Array<{
      name: string;
      artist: string | { '#text': string };
      album?: string | { '#text': string };
      date?: {
        uts: string;
        '#text': string;
      };
      '@attr'?: {
        nowplaying?: string;
      };
    }>;
  };
}

export interface AuthTokenResponse extends LastFmApiResponse {
  token?: string;
}

export interface AuthSessionResponse extends LastFmApiResponse {
  session?: {
    name: string;
    key: string;
    subscriber: string;
  };
}

export interface ScrobbleResponse extends LastFmApiResponse {
  scrobbles?: {
    '@attr': {
      accepted: string;
      ignored: string;
    };
    scrobble?: Array<{
      track: {
        corrected: string;
        '#text': string;
      };
      artist: {
        corrected: string;
        '#text': string;
      };
      album?: {
        corrected: string;
        '#text': string;
      };
      albumArtist?: {
        corrected: string;
        '#text': string;
      };
      timestamp: string;
      ignoredMessage?: {
        code: string;
        '#text': string;
      };
    }>;
  };
}

export class LastfmApi {
  public readonly apiKey: string;
  public readonly baseUrl = 'https://ws.audioscrobbler.com/2.0/';
  private apiSecret: string | undefined;
  private sessionKey: string | undefined;

  constructor(apiKey: string, apiSecret?: string, sessionKey?: string) {
    this.apiKey = apiKey;
    this.apiSecret = apiSecret;
    this.sessionKey = sessionKey;
  }

  /**
   * Generate MD5 signature for authenticated API calls
   */
  private generateSignature(params: Record<string, string>): string {
    if (!this.apiSecret) {
      throw new Error('API secret is required for authenticated calls');
    }

    // Sort parameters alphabetically
    const sortedKeys = Object.keys(params).sort();

    // Create signature string
    let signatureString = '';
    for (const key of sortedKeys) {
      signatureString += key + params[key];
    }
    signatureString += this.apiSecret;

    // Generate MD5 hash
    return crypto
      .createHash('md5')
      .update(signatureString, 'utf8')
      .digest('hex');
  }

  /**
   * Make an unauthenticated API call
   */
  async call(
    method: string,
    params: Record<string, string> = {}
  ): Promise<any> {
    const url = new URL(this.baseUrl);
    url.searchParams.set('method', method);
    url.searchParams.set('api_key', this.apiKey);
    url.searchParams.set('format', 'json');

    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }

    const response = await fetch(url.toString());

    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status} ${response.statusText}`);
    }

    const data = (await response.json()) as any;

    if (data.error) {
      throw new Error(`Last.fm API error ${data.error}: ${data.message}`);
    }

    return data;
  }

  /**
   * Make an authenticated API call (requires session key and API secret)
   */
  async callAuthenticated(
    method: string,
    params: Record<string, string> = {}
  ): Promise<any> {
    if (!this.sessionKey) {
      throw new Error('Session key is required for authenticated calls');
    }
    if (!this.apiSecret) {
      throw new Error('API secret is required for authenticated calls');
    }

    const allParams: Record<string, string> = {
      method,
      api_key: this.apiKey,
      sk: this.sessionKey,
      ...params,
    };

    const signature = this.generateSignature(allParams);
    allParams['api_sig'] = signature;

    const formData = new URLSearchParams();
    for (const [key, value] of Object.entries(allParams)) {
      formData.append(key, value);
    }
    formData.append('format', 'json');

    const response = await fetch(this.baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status} ${response.statusText}`);
    }

    const data = (await response.json()) as any;

    if (data.error) {
      throw new Error(`Last.fm API error ${data.error}: ${data.message}`);
    }

    return data;
  }

  /**
   * Set session key for authenticated calls
   */
  setSession(sessionKey: string): void {
    this.sessionKey = sessionKey;
  }

  /**
   * Set API secret for authenticated calls
   */
  setApiSecret(apiSecret: string): void {
    this.apiSecret = apiSecret;
  }

  /**
   * Get user information
   */
  async getUserInfo(username: string): Promise<UserInfoResponse> {
    return this.call('user.getinfo', { user: username });
  }

  /**
   * Get recent tracks for a user
   */
  async getRecentTracks(
    username: string,
    limit: number = 100,
    page: number = 1
  ): Promise<RecentTracksResponse> {
    return this.call('user.getrecenttracks', {
      user: username,
      limit: limit.toString(),
      page: page.toString(),
    });
  }

  /**
   * Get authentication token
   */
  async getAuthToken(): Promise<string> {
    if (!this.apiSecret) {
      throw new Error('API secret is required for authentication');
    }

    const params = {
      method: 'auth.getToken',
      api_key: this.apiKey,
    };

    const signature = this.generateSignature(params);
    const url = `${this.baseUrl}?method=auth.getToken&api_key=${this.apiKey}&api_sig=${signature}&format=json`;

    const response = await fetch(url);
    const data = (await response.json()) as AuthTokenResponse;

    if (data.error) {
      throw new Error(`Last.fm API error: ${data.message}`);
    }

    if (!data.token) {
      throw new Error('No token received from Last.fm API');
    }

    return data.token;
  }

  /**
   * Exchange token for session key
   */
  async getSession(
    token: string
  ): Promise<{ sessionKey: string; username: string }> {
    if (!this.apiSecret) {
      throw new Error('API secret is required for authentication');
    }

    const params = {
      method: 'auth.getSession',
      api_key: this.apiKey,
      token: token,
    };

    const signature = this.generateSignature(params);
    const url = `${this.baseUrl}?method=auth.getSession&api_key=${this.apiKey}&token=${token}&api_sig=${signature}&format=json`;

    const response = await fetch(url);
    const data = (await response.json()) as AuthSessionResponse;

    if (data.error) {
      throw new Error(`Last.fm API error: ${data.message}`);
    }

    if (!data.session) {
      throw new Error('No session received from Last.fm API');
    }

    return {
      sessionKey: data.session.key,
      username: data.session.name,
    };
  }

  /**
   * Scrobble tracks to Last.fm
   */
  async scrobble(
    tracks: Array<{
      artist: string;
      track: string;
      timestamp: number;
      album?: string;
    }>
  ): Promise<ScrobbleResponse> {
    if (!this.sessionKey) {
      throw new Error('Session key is required for scrobbling');
    }

    const params: Record<string, string> = {};

    tracks.forEach((track, index) => {
      params[`artist[${index}]`] = track.artist;
      params[`track[${index}]`] = track.track;
      params[`timestamp[${index}]`] = track.timestamp.toString();

      if (track.album) {
        params[`album[${index}]`] = track.album;
      }
    });

    return this.callAuthenticated('track.scrobble', params);
  }
}
