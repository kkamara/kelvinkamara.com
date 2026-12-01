'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const config = require('../src/config');
const email = require('../src/services/email');

const originalSend = email.sendContactEmail;
let sent;
email.sendContactEmail = async () => { sent++; return true; };
const { contact } = require('../src/controllers/contactControllers');
email.sendContactEmail = originalSend;

async function submit(token) {
  const body = { name: 'Visitor', email: 'visitor@example.test', message: 'Hello' };
  if (token !== undefined) body['cf-turnstile-response'] = token;
  const req = { body, bodyString: key => body[key] };
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
  };
  let error;
  await contact(req, res, err => { error = err; });
  return { res, error };
}

test('contact submissions call Siteverify and fail closed', async () => {
  const originalConfig = { ...config };
  const originalPost = axios.post;
  const originalError = console.error;
  const originalWarn = console.warn;
  const calls = [];
  let result = { success: true };
  sent = 0;
  console.error = () => {};
  console.warn = () => {};
  axios.post = async (...args) => {
    calls.push(args);
    if (result instanceof Error) throw result;
    return { data: result };
  };

  try {
    config.nodeEnv = 'production';
    config.turnstileSitekey = 'site-key';
    config.turnstileSecret = 'secret-key';

    let response = await submit('valid-token');
    assert.equal(response.error, undefined);
    assert.equal(response.res.body.message, 'Success');
    assert.equal(sent, 1);
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    assert.deepEqual(calls[0][1], { secret: 'secret-key', response: 'valid-token' });

    result = { success: false, 'error-codes': ['timeout-or-duplicate'] };
    response = await submit('invalid-token');
    assert.equal(response.res.statusCode, 400);
    assert.match(response.error.message, /Captcha verification failed/);
    assert.equal(sent, 1);

    result = new Error('network failure');
    response = await submit('another-token');
    assert.equal(response.res.statusCode, 500);
    assert.equal(sent, 1);

    const previousCalls = calls.length;
    for (const token of [undefined, '', { token: 'bad' }, 'a'.repeat(2049)]) {
      response = await submit(token);
      assert.equal(response.res.statusCode, 400);
    }
    assert.equal(calls.length, previousCalls);
    assert.equal(sent, 1);

    for (const [sitekey, secret] of [['site-key', ''], ['', 'secret-key'], ['', '']]) {
      config.turnstileSitekey = sitekey;
      config.turnstileSecret = secret;
      response = await submit('token');
      assert.equal(response.res.statusCode, 500);
    }
    assert.equal(sent, 1);
    assert.equal(calls.length, previousCalls);

    config.nodeEnv = 'development';
    config.turnstileSitekey = 'site-key';
    response = await submit('token');
    assert.equal(response.res.statusCode, 500);
    config.turnstileSitekey = '';
    response = await submit();
    assert.equal(response.res.body.message, 'Success');
    assert.equal(sent, 2);
  } finally {
    Object.assign(config, originalConfig);
    axios.post = originalPost;
    console.error = originalError;
    console.warn = originalWarn;
  }
});
