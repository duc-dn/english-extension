import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { companionRequest, setCompanionTransport } from './chatgptCompanion';

describe('chatgptCompanion transport', () => {
  const sendMessage = vi.fn();
  const storageGet = vi.fn();
  const storageSet = vi.fn();

  beforeEach(() => {
    setCompanionTransport(null);
    sendMessage.mockReset();
    storageGet.mockReset();
    storageSet.mockReset();
    (globalThis as any).chrome = {
      runtime: { sendMessage },
      storage: {
        local: {
          get: storageGet,
          set: storageSet,
        },
      },
    };
  });

  afterEach(() => {
    setCompanionTransport(null);
  });

  it('uses the registered direct transport instead of chrome.runtime.sendMessage in the background service worker', async () => {
    storageGet.mockResolvedValue({ chatgpt_pairing_code: 'a'.repeat(32) });
    sendMessage.mockRejectedValue(new Error('Could not establish connection. Receiving end does not exist.'));

    const start = vi.fn();
    const request = vi.fn().mockResolvedValue({ text: 'Polished text' });
    setCompanionTransport({ start, request });

    const result = await companionRequest<{ text: string }>('/antigravity/response', {
      model: 'gemini-3.8-flash',
      messages: [{ role: 'user', content: 'hello' }],
    });

    expect(result).toEqual({ text: 'Polished text' });
    expect(request).toHaveBeenCalledWith({
      path: '/antigravity/response',
      body: {
        model: 'gemini-3.8-flash',
        messages: [{ role: 'user', content: 'hello' }],
      },
      token: 'a'.repeat(32),
    });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('uses direct transport start() when pairing token is missing in storage', async () => {
    storageGet.mockResolvedValue({});
    storageSet.mockResolvedValue(undefined);
    sendMessage.mockRejectedValue(new Error('Could not establish connection. Receiving end does not exist.'));

    const token = 'b'.repeat(32);
    const start = vi.fn().mockResolvedValue({ pairingToken: token });
    const request = vi.fn().mockResolvedValue({ status: 'connected' });
    setCompanionTransport({ start, request });

    const result = await companionRequest<{ status: string }>('/antigravity/status');

    expect(result).toEqual({ status: 'connected' });
    expect(start).toHaveBeenCalledTimes(1);
    expect(storageSet).toHaveBeenCalledWith({ chatgpt_pairing_code: token });
    expect(request).toHaveBeenCalledWith({
      path: '/antigravity/status',
      body: undefined,
      token,
    });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('falls back to chrome.runtime.sendMessage when no direct transport is registered', async () => {
    storageGet.mockResolvedValue({ chatgpt_pairing_code: 'c'.repeat(32) });
    sendMessage.mockResolvedValue({ text: 'Via runtime message' });

    const result = await companionRequest<{ text: string }>('/antigravity/response', {
      model: 'gemini-3.8-flash',
      messages: [{ role: 'user', content: 'hello' }],
    });

    expect(result).toEqual({ text: 'Via runtime message' });
    expect(sendMessage).toHaveBeenCalledWith({
      action: 'CHATGPT_COMPANION_REQUEST',
      path: '/antigravity/response',
      body: {
        model: 'gemini-3.8-flash',
        messages: [{ role: 'user', content: 'hello' }],
      },
      token: 'c'.repeat(32),
    });
  });
});
