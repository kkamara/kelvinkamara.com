'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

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
      execute: selector => calls.push(['execute', selector]),
      reset: selector => calls.push(['reset', selector]),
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

test('contact runs Turnstile only on submit, sends its token once, and resets after the request', () => {
  const page = setup();
  const form = page.element('#contact-form');
  assert.equal(page.calls.length, 0);
  form.trigger('submit');
  form.trigger('submit');
  assert.equal(page.element('#submit').disabled, true);
  assert.equal(page.calls.length, 1);
  assert.equal(page.getRequest(), undefined);

  page.context.onContactCaptchaSolved('verified-token');
  assert.equal(page.getRequest().options.data['cf-turnstile-response'], 'verified-token');
  page.getRequest().onFail({ responseJSON: { message: 'Captcha verification failed' } });
  page.getRequest().onAlways();
  assert.equal(page.element('#submit').disabled, false);
  assert.equal(page.element('.captcha-field').hasClass('is-invalid'), true);
  assert.deepEqual(page.calls[1], ['reset', '.captcha-widget']);

  form.trigger('submit');
  page.context.onContactCaptchaError();
  assert.equal(page.element('#submit').disabled, false);
  form.trigger('submit');
  assert.deepEqual(page.calls.slice(-2), [['reset', '.captcha-widget'], ['execute', '.captcha-widget']]);
  page.context.onContactCaptchaSolved('new-token');
  assert.equal(page.getRequest().options.data['cf-turnstile-response'], 'new-token');
});

test('contact can submit without a widget in unconfigured development', () => {
  const page = setup(false);
  page.element('#contact-form').trigger('submit');
  assert.equal(page.getRequest().options.data.name, 'Visitor');
  assert.equal(page.calls.length, 0);
});
