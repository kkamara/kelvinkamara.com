'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const pug = require('pug');

function setup(hasWidget = true) {
  const elements = new Map();
  let ready;
  let request;
  const calls = [];

  function element(selector) {
    if (!elements.has(selector)) {
      const handlers = {};
      elements.set(selector, {
        length: selector === '.captcha-field' && !hasWidget ? 0 : 1,
        value: '',
        disabled: false,
        classes: new Set(),
        ready(fn) { ready = fn; return this; },
        click() { return this; },
        on(events, handler) { handlers[events] = handler; return this; },
        trigger(event, args = []) { if (handlers[event]) handlers[event]({ preventDefault() {} }, ...args); return this; },
        find(child) { return element(child); },
        val(value) { if (value === undefined) return this.value; this.value = value; return this; },
        prop(name, value) { this[name] = value; return this; },
        addClass(name) { this.classes.add(name); return this; },
        removeClass(name) { this.classes.delete(name); return this; },
        hasClass(name) { return this.classes.has(name); },
        toggle() { return this; },
      });
    }
    return elements.get(selector);
  }

  const document = {};
  function $(selector) { return element(selector); }
  $.ajaxSetup = () => {};
  $.ajax = options => {
    request = {
      options,
      done(fn) { this.onDone = fn; return this; },
      fail(fn) { this.onFail = fn; return this; },
      always(fn) { this.onAlways = fn; return this; },
    };
    return request;
  };
  const window = {
    turnstile: {
      reset: selector => {
        calls.push(['reset', selector]);
        element("input[name='cf-turnstile-response']").val('');
      },
    },
  };
  const context = vm.createContext({ $, document, window, console });
  vm.runInContext(fs.readFileSync('public/js/custom.js', 'utf8'), context);
  context.initDarkModeToggle = () => {};
  context.handleNavCurrentClass = () => {};
  ready();
  element('#name').val('Visitor');
  element('#email').val('visitor@example.test');
  element('#message').val('Hello');
  return { element, context, calls, getRequest: () => request };
}

test('contact displays an automatically executed Turnstile widget', () => {
  const html = pug.renderFile('src/views/layouts/partials/hero.pug', { turnstile_sitekey: 'site-key' });
  assert.match(html, /class="cf-turnstile captcha-widget"/);
  assert.doesNotMatch(html, /data-execution="execute"/);
  assert.doesNotMatch(html, /data-retry="never"/);
});

test('contact requires a solved challenge and sends its token once', () => {
  const page = setup();
  const form = page.element('#contact-form');
  form.trigger('submit');
  assert.equal(page.getRequest(), undefined);
  assert.equal(page.element('.captcha-field').hasClass('is-invalid'), true);

  page.element("input[name='cf-turnstile-response']").val('verified-token');
  page.context.onContactCaptchaSolved();
  assert.equal(page.element('.captcha-field').hasClass('is-invalid'), false);
  form.trigger('submit');
  const request = page.getRequest();
  form.trigger('submit');
  assert.equal(page.getRequest(), request);
  assert.equal(page.element('#submit').disabled, true);
  assert.equal(request.options.data['cf-turnstile-response'], 'verified-token');
  request.onFail({ responseJSON: { message: 'Captcha verification failed' } });
  request.onAlways();
  assert.equal(page.element('#submit').disabled, false);
  assert.equal(page.element('.captcha-field').hasClass('is-invalid'), true);
  assert.deepEqual(page.calls, [['reset', '.captcha-widget']]);

  form.trigger('submit');
  assert.equal(page.getRequest(), request);
  page.element("input[name='cf-turnstile-response']").val('new-token');
  page.context.onContactCaptchaSolved();
  form.trigger('submit');
  assert.equal(page.getRequest().options.data['cf-turnstile-response'], 'new-token');
});

test('contact can submit without a widget in unconfigured development', () => {
  const page = setup(false);
  page.element('#contact-form').trigger('submit');
  assert.equal(page.getRequest().options.data.name, 'Visitor');
  assert.equal(page.calls.length, 0);
});
