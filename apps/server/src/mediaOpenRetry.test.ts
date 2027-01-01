import type { Request, Response, RequestHandler } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withMediaOpenRetry } from './mediaOpenRetry.js';

describe('Windows static media opens', () => {
  const locked = Object.assign(new Error('busy'), {code:'EPERM',syscall:'open'});
  const req = {method:'GET', path:'/backgrounds/stage08.webp'} as Request;
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('reuses the same request, including range headers, and stops on success', () => {
    const range = {...req, path:'/audio/stage6.mp3', headers:{range:'bytes=0-99'}} as Request;
    let failures = 2;
    const serve = vi.fn<Parameters<RequestHandler>, void>((incoming, _res, next) => {
      expect(incoming).toBe(range);
      if (failures-- > 0) next(locked);
    });
    const next = vi.fn();
    withMediaOpenRetry(serve)(range, {} as Response, next);
    vi.runAllTimers();
    expect(serve).toHaveBeenCalledTimes(3);
    expect(next).not.toHaveBeenCalled();
  });

  it('reports persistent failures and never falls through to the SPA', () => {
    const serve = vi.fn<Parameters<RequestHandler>, void>((_req,_res,next) => next(locked));
    const next = vi.fn();
    withMediaOpenRetry(serve)(req,{} as Response,next);
    vi.runAllTimers();
    expect(serve).toHaveBeenCalledTimes(4);
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(locked);
  });

  it('does not resume a disconnected preview', () => {
    const serve = vi.fn<Parameters<RequestHandler>, void>((_req,_res,next) => next(locked));
    const res = {destroyed:false};
    withMediaOpenRetry(serve)(req,res as Response,() => {});
    res.destroyed = true;
    vi.runAllTimers();
    expect(serve).toHaveBeenCalledTimes(1);
  });

  it.each([
    [req, {headersSent:true}, locked],
    [req, {}, {code:'ENOENT',syscall:'open'}],
    [req, {}, {code:'EPERM',syscall:'stat'}],
    [{...req,method:'POST'}, {}, locked],
    [{...req,path:'/index.html'}, {}, locked],
  ] as const)('passes unrelated errors through immediately', (request,response,error) => {
    const serve = vi.fn<Parameters<RequestHandler>, void>((_req,_res,next) => next(error));
    const next = vi.fn();
    withMediaOpenRetry(serve)(request as Request,response as Response,next);
    expect(vi.getTimerCount()).toBe(0);
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(error);
  });
});
