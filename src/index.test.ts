import { describe, it, expect, beforeEach } from 'vitest';
import { ScrobbleDuplicator } from './index.js';

describe('ScrobbleDuplicator', () => {
  let duplicator: ScrobbleDuplicator;

  beforeEach(() => {
    duplicator = new ScrobbleDuplicator({
      apiKey: 'test-api-key',
      dryRun: true,
    });
  });

  describe('constructor', () => {
    it('should throw error when no API key is provided', () => {
      expect(() => {
        new ScrobbleDuplicator({});
      }).toThrow('Last.fm API key is required');
    });

    it('should create instance with valid config', () => {
      expect(duplicator).toBeInstanceOf(ScrobbleDuplicator);
    });
  });

  describe('validateUser', () => {
    it('should be defined', () => {
      expect(duplicator.validateUser).toBeDefined();
      expect(typeof duplicator.validateUser).toBe('function');
    });
  });

  describe('getRecentTracks', () => {
    it('should be defined', () => {
      expect(duplicator.getRecentTracks).toBeDefined();
      expect(typeof duplicator.getRecentTracks).toBe('function');
    });
  });

  describe('copyScrobbles', () => {
    it('should be defined', () => {
      expect(duplicator.copyScrobbles).toBeDefined();
      expect(typeof duplicator.copyScrobbles).toBe('function');
    });
  });

  describe('browseAndSelectScrobbles', () => {
    it('should be defined', () => {
      expect(duplicator.browseAndSelectScrobbles).toBeDefined();
      expect(typeof duplicator.browseAndSelectScrobbles).toBe('function');
    });
  });

  describe('copyFromScrobble', () => {
    it('should be defined', () => {
      expect(duplicator.copyFromScrobble).toBeDefined();
      expect(typeof duplicator.copyFromScrobble).toBe('function');
    });
  });

  describe('watchAndCopy', () => {
    it('should be defined', () => {
      expect(duplicator.watchAndCopy).toBeDefined();
      expect(typeof duplicator.watchAndCopy).toBe('function');
    });
  });

  describe('getRecentTracksSimple', () => {
    it('should be defined', () => {
      expect(duplicator.getRecentTracksSimple).toBeDefined();
      expect(typeof duplicator.getRecentTracksSimple).toBe('function');
    });
  });
});
