import { afterEach, describe, expect, it } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import LoginForm from '../src/components/LoginForm.vue';

describe('LoginForm.vue', () => {
  let wrapper;

  function mountForm(props = {}) {
    wrapper = mount(LoginForm, { props, attachTo: document.body });
    return wrapper;
  }

  function field(name) {
    return wrapper.get(`[name="${name}"]`);
  }

  function errorFor(name) {
    const errorId = field(name).attributes('aria-describedby');
    return errorId ? wrapper.find(`[id="${errorId}"]`) : null;
  }

  async function submit() {
    await wrapper.get('form').trigger('submit');
    await flushPromises();
  }

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
  });

  it('labels both fields and tells password managers what they are', () => {
    mountForm();

    expect(wrapper.get('label[for="login-username"]').text()).toBe('Username');
    expect(wrapper.get('label[for="login-password"]').text()).toBe('Password');
    expect(field('username').attributes('autocomplete')).toBe('username');
    expect(field('password').attributes('autocomplete')).toBe('current-password');
    expect(field('password').attributes('type')).toBe('password');
  });

  it('puts the cursor in the username field when it opens', () => {
    mountForm();

    expect(document.activeElement).toBe(field('username').element);
  });

  it('submits the trimmed username and the password as typed', async () => {
    mountForm();
    await field('username').setValue('  planner ');
    await field('password').setValue(' secret pass ');

    await submit();

    expect(wrapper.emitted('submit')).toEqual([[{ username: 'planner', password: ' secret pass ' }]]);
  });

  it('explains empty fields beside them instead of submitting', async () => {
    mountForm();

    await submit();

    expect(wrapper.emitted('submit')).toBeUndefined();
    expect(field('username').attributes('aria-invalid')).toBe('true');
    expect(errorFor('username').text()).toBe('Enter your username.');
    expect(errorFor('password').text()).toBe('Enter your password.');
    expect(document.activeElement).toBe(field('username').element);
  });

  it('moves to the password field when only the password is missing', async () => {
    mountForm();
    await field('username').setValue('planner');

    await submit();

    expect(errorFor('username')).toBeNull();
    expect(field('username').attributes('aria-invalid')).toBeUndefined();
    expect(document.activeElement).toBe(field('password').element);
  });

  it('clears a field error once the field is filled in', async () => {
    mountForm();
    await submit();

    await field('username').setValue('planner');

    expect(errorFor('username')).toBeNull();
  });

  it('announces a sign-in failure and selects the password to retype', async () => {
    mountForm();
    await field('username').setValue('planner');
    await field('password').setValue('wrong-pass');

    await wrapper.setProps({ error: 'Incorrect username or password.' });
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toBe('Incorrect username or password.');
    expect(document.activeElement).toBe(field('password').element);
  });

  it('shows why the user was signed out as a status message', () => {
    mountForm({ notice: 'Your session has expired. Please sign in again.' });

    expect(wrapper.get('[role="status"]').text()).toBe('Your session has expired. Please sign in again.');
  });

  it('hides the notice while a sign-in error is shown', () => {
    mountForm({ notice: 'You have signed out.', error: 'Incorrect username or password.' });

    expect(wrapper.find('[role="status"]').exists()).toBe(false);
  });

  it('shows progress and blocks a second submit while signing in', async () => {
    mountForm({ submitting: true });
    await field('username').setValue('planner');
    await field('password').setValue('secret-pass');

    const button = wrapper.get('button[type="submit"]');
    expect(button.text()).toBe('Signing in...');
    expect(button.attributes('disabled')).toBeDefined();

    await submit();
    expect(wrapper.emitted('submit')).toBeUndefined();
  });

  it('can show the password while typing it', async () => {
    mountForm();

    await wrapper.get('input[type="checkbox"]').setValue(true);

    expect(field('password').attributes('type')).toBe('text');
  });
});
