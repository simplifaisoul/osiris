import { beforeEach, describe, expect, it } from 'vitest';
import { corrioApiIdFromCamera, parseCorrioIceServers, resetCorrioPlayerForTests } from './corrio-player';

beforeEach(() => {
  resetCorrioPlayerForTests();
});

describe('corrioApiIdFromCamera', () => {
  it('reads the apiId of a COR.Rio WebRTC camera', () => {
    expect(corrioApiIdFromCamera({ stream_type: 'webrtc', stream_url: 'corrio:000044' })).toBe('000044');
    expect(corrioApiIdFromCamera({ stream_type: 'WEBRTC', stream_url: ' corrio:44 ' })).toBe('000044');
  });

  it('refuses anything that is not one of its WebRTC streams', () => {
    expect(corrioApiIdFromCamera({ stream_type: 'hls', stream_url: 'corrio:000044' })).toBeNull();
    expect(corrioApiIdFromCamera({ stream_type: 'webrtc', stream_url: 'corrio:' })).toBeNull();
    expect(corrioApiIdFromCamera({ stream_type: 'webrtc', stream_url: 'corrio:44?action=stop' })).toBeNull();
    expect(corrioApiIdFromCamera(null)).toBeNull();
  });
});

describe('parseCorrioIceServers', () => {
  it('reads the TURN servers COR.Rio advertises in its WHEP Link header', () => {
    const link = '<turn:turn1.example:3478?transport=udp>; rel="ice-server"; username="corrio"; credential="s3cret", '
      + '<turns:turn1.example:5349?transport=tcp>; rel="ice-server"; username="corrio"; credential="s3cret"';
    expect(parseCorrioIceServers(link)).toEqual([
      { urls: 'turn:turn1.example:3478?transport=udp', username: 'corrio', credential: 's3cret' },
      { urls: 'turns:turn1.example:5349?transport=tcp', username: 'corrio', credential: 's3cret' },
    ]);
  });

  it('keeps a STUN server without credentials and ignores other link relations', () => {
    const link = '<https://appcor.cor-rio.work/>; rel="icon", <stun:stun.example:3478>; rel="ice-server"';
    expect(parseCorrioIceServers(link)).toEqual([{ urls: 'stun:stun.example:3478' }]);
  });

  it('is empty when the header is absent or has no ice-server entry', () => {
    expect(parseCorrioIceServers(null)).toEqual([]);
    expect(parseCorrioIceServers('')).toEqual([]);
    expect(parseCorrioIceServers('<https://example.org>; rel="next"')).toEqual([]);
  });
});
