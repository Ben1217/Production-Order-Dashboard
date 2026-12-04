import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import PriorityScoreHelp from '../src/components/PriorityScoreHelp.vue';

describe('PriorityScoreHelp.vue', () => {
  it('starts collapsed behind a question users can open from the keyboard', () => {
    const wrapper = mount(PriorityScoreHelp);

    const details = wrapper.get('details');
    expect(details.attributes('open')).toBeUndefined();
    expect(details.get('summary').text()).toBe('What does priority mean?');
  });

  it('explains the score in plain words before the formula', () => {
    const wrapper = mount(PriorityScoreHelp);

    const paragraphs = wrapper.findAll('p').map((paragraph) => paragraph.text());
    expect(paragraphs[0]).toContain('The higher the score, the sooner it should be worked on.');
    expect(paragraphs[0]).toContain('not ranked');
    expect(paragraphs.findIndex((text) => text.startsWith('Score ='))).toBeGreaterThan(0);
  });

  it('lists every priority level with its score range', () => {
    const wrapper = mount(PriorityScoreHelp);

    const levels = wrapper.findAll('[data-testid="priority-band-range"]').map((item) => item.text());
    expect(levels).toEqual(['Critical: 80–100', 'High: 60–79', 'Medium: 35–59', 'Low: 1–34']);
  });

  it('says plainly that the score is rule-based, not machine learning', () => {
    const wrapper = mount(PriorityScoreHelp);

    expect(wrapper.text()).toContain('rule-based');
    expect(wrapper.text()).toContain('not a trained machine-learning model');
  });
});
